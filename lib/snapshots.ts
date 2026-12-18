/**
 * Stats history (V1-PLAN-2026-12 §6) as pure functions. No I/O: the cron
 * handler and the connect backfill feed these Graph results and DB rows and
 * write what they return. Times are UTC throughout.
 *
 * - Backfill on connect: every daily account metric Meta still returns
 *   (~90 days, in ≤30-day windows), rows marked `source = backfill`; past
 *   months then close from those rows (partial when they have gaps).
 * - Hourly cron: the ~50 creators with the oldest `last_snapshot_at` more
 *   than 20h old; each refetches the last 3 days (Meta is up to 48h late).
 * - Token refresh: once the token is ≥24h old and within 20 days of expiry.
 * - Month close: on/after the 3rd of the next month. Partial for the first
 *   month or any missing day. Never fill gaps with estimates.
 */

import { engagementRate, median } from "./engagement";
import { utcDayFromGraphEndTime } from "./reach-series";
import type { Media } from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// ── Constants (plan defaults) ────────────────────────────────────────────

export const BACKFILL_DAYS = 90;
/** Graph account insights accept at most 30 days per `since`/`until` request. */
export const GRAPH_MAX_WINDOW_DAYS = 30;
export const POLL_BATCH_SIZE = 50;
export const POLL_STALE_HOURS = 20;
/** Yesterday still has no reach: poll again once the last snapshot is this old (see `pollRetry`). */
export const POLL_RETRY_HOURS = 3;
export const POLL_REFETCH_DAYS = 3;
export const TOKEN_MIN_AGE_HOURS = 24;
export const TOKEN_REFRESH_WITHIN_DAYS = 20;
export const MONTH_CLOSE_DAY = 3;
export const MEDIA_INSIGHTS_FRESH_DAYS = 30;
export const DEMOGRAPHICS_EVERY_DAYS = 7;

/** Daily account metrics we store (`account_daily` columns). */
export const DAILY_METRICS = [
  "followers",
  "reach",
  "views",
  "accounts_engaged",
  "total_interactions",
  "likes",
  "comments",
  "saves",
  "shares",
  "profile_links_taps",
] as const;
export type DailyMetric = (typeof DAILY_METRICS)[number];

export type AccountDaily = {
  user_id: string;
  /** `YYYY-MM-DD` (UTC). */
  day: string;
  source: "backfill" | "poll";
  fetched_at: string;
} & Record<DailyMetric, number | null>;

export type AccountMonthly = {
  user_id: string;
  /** First day of the month, `YYYY-MM-01`. */
  month: string;
  followers_start: number | null;
  followers_end: number | null;
  reach_total: number | null;
  views_total: number | null;
  posts: number;
  median_reach_reel: number | null;
  median_reach_feed: number | null;
  median_reach_carousel: number | null;
  /** Needs story capture (v1.1); null until then. */
  median_story_views: number | null;
  engagement_rate: number | null;
  audience: unknown | null;
  days_with_data: number;
  partial: boolean;
  closed_at: string;
};

// ── Dates ────────────────────────────────────────────────────────────────

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function monthKey(date: Date): string {
  return `${date.toISOString().slice(0, 7)}-01`;
}

function parseDay(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export function daysInMonth(month: string): number {
  const d = parseDay(month);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

function addMonths(month: string, n: number): string {
  const d = parseDay(month);
  return monthKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

// ── Windows ──────────────────────────────────────────────────────────────

export type TimeWindow = { since: Date; until: Date };

/** Split [since, until) into ≤`maxDays` windows, oldest first. */
export function splitWindows(since: Date, until: Date, maxDays = GRAPH_MAX_WINDOW_DAYS): TimeWindow[] {
  const out: TimeWindow[] = [];
  let cursor = since.getTime();
  const end = until.getTime();
  while (cursor < end) {
    const next = Math.min(cursor + maxDays * DAY_MS, end);
    out.push({ since: new Date(cursor), until: new Date(next) });
    cursor = next;
  }
  return out;
}

/** First connect: the last 90 full UTC days up to today's start, in Graph-sized windows. */
export function backfillWindows(now: Date, days = BACKFILL_DAYS): TimeWindow[] {
  const until = startOfUtcDay(now);
  return splitWindows(new Date(until.getTime() - days * DAY_MS), until);
}

/** Hourly poll: refetch the last 3 UTC days through now (Meta can be 48h late). */
export function pollWindow(now: Date, days = POLL_REFETCH_DAYS): TimeWindow {
  const today = startOfUtcDay(now);
  return { since: new Date(today.getTime() - (days - 1) * DAY_MS), until: now };
}

// ── Graph → daily rows ───────────────────────────────────────────────────

/** Graph `insights` item: `{ name, values: [{ value, end_time }] }` (period=day). */
export type GraphDailySeries = {
  name: string;
  values: { value: unknown; end_time: string }[];
};

/** Graph names → our column names. */
const GRAPH_METRIC_ALIASES: Record<string, DailyMetric> = {
  follower_count: "followers",
  followers: "followers",
  reach: "reach",
  views: "views",
  accounts_engaged: "accounts_engaged",
  total_interactions: "total_interactions",
  likes: "likes",
  comments: "comments",
  saves: "saves",
  saved: "saves",
  shares: "shares",
  profile_links_taps: "profile_links_taps",
};

/**
 * Graph `end_time` is the end of the measured day (next midnight Pacific,
 * i.e. 07:00/08:00Z). We key the row by the UTC date 24h before `end_time`,
 * which is the measured day. Values that are not a
 * finite number stay null — never zero-filled.
 */
export function dailyRowsFromGraph(input: {
  userId: string;
  series: GraphDailySeries[];
  source: AccountDaily["source"];
  fetchedAt: string;
}): AccountDaily[] {
  const byDay = new Map<string, AccountDaily>();
  for (const series of input.series) {
    const column = GRAPH_METRIC_ALIASES[series.name];
    if (!column) continue;
    for (const point of series.values ?? []) {
      const end = new Date(point.end_time);
      if (Number.isNaN(end.getTime())) continue;
      // The value covers the day that ends at `end_time` (one rule with reach_series: utcDayFromGraphEndTime).
      const day = utcDayFromGraphEndTime(point.end_time);
      const row = byDay.get(day) ?? emptyDaily(input.userId, day, input.source, input.fetchedAt);
      const value = typeof point.value === "number" ? point.value : Number(point.value);
      row[column] = typeof point.value !== "object" && Number.isFinite(value) ? value : null;
      byDay.set(day, row);
    }
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

function emptyDaily(
  userId: string,
  day: string,
  source: AccountDaily["source"],
  fetchedAt: string,
): AccountDaily {
  const row = { user_id: userId, day, source, fetched_at: fetchedAt } as AccountDaily;
  for (const metric of DAILY_METRICS) row[metric] = null;
  return row;
}

/**
 * Upsert rule for refetched days: a newer fetch replaces a value, but a null
 * from a late or failed fetch never wipes a value we already have. A
 * backfill row that the poll refetches becomes `poll`.
 */
export function mergeDaily(previous: AccountDaily | undefined, next: AccountDaily): AccountDaily {
  if (!previous) return next;
  const merged = { ...next };
  for (const metric of DAILY_METRICS) {
    if (merged[metric] == null) merged[metric] = previous[metric];
  }
  return merged;
}

// ── Cron selection ───────────────────────────────────────────────────────

export type PollCandidate = {
  id: string;
  last_snapshot_at: string | null;
  disconnected_at: string | null;
  token_status: "ok" | "expiring" | "dead";
  has_token: boolean;
};

/**
 * The hourly run: connected creators with a live token whose last snapshot
 * is missing or more than 20h old, oldest first (never-polled first), at most 50.
 */
export function selectPollBatch<T extends PollCandidate>(
  candidates: readonly T[],
  now: Date,
  options: { limit?: number; staleHours?: number } = {},
): T[] {
  const limit = options.limit ?? POLL_BATCH_SIZE;
  const cutoff = now.getTime() - (options.staleHours ?? POLL_STALE_HOURS) * HOUR_MS;
  const at = (row: T) => (row.last_snapshot_at ? Date.parse(row.last_snapshot_at) : -Infinity);
  return candidates
    .filter(
      (row) =>
        row.disconnected_at == null &&
        row.token_status !== "dead" &&
        row.has_token &&
        at(row) < cutoff,
    )
    .sort((a, b) => at(a) - at(b) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** SQL twin of `selectPollBatch` for the cron handler (parameterized: $1 cutoff, $2 limit). */
export const SELECT_POLL_BATCH_SQL = `
SELECT u.id, u.last_snapshot_at, u.disconnected_at, u.token_status
FROM users u
JOIN connections c ON c.user_id = u.id AND c.platform = 'instagram'
WHERE u.disconnected_at IS NULL
  AND u.token_status <> 'dead'
  AND c.token_encrypted IS NOT NULL
  AND (u.last_snapshot_at IS NULL OR u.last_snapshot_at < $1::timestamptz)
ORDER BY u.last_snapshot_at ASC NULLS FIRST, u.id
LIMIT $2
`.trim();

// ── Token refresh ────────────────────────────────────────────────────────

export type TokenDecision =
  | { action: "none"; status: "ok" | "expiring" }
  | { action: "refresh"; status: "ok" | "expiring" }
  | { action: "dead"; status: "dead" };

/**
 * Long-lived tokens last 60 days; refreshable once ≥24h old; must refresh
 * before expiry. Refresh when ≥24h old and within 20 days of expiring.
 * Expired → dead (polling stops, creator sees Reconnect; gaps stay gaps).
 * Unknown expiry → leave it (the next Graph error marks it dead).
 */
export function tokenDecision(input: {
  now: Date;
  expiresAt: string | null;
  /** When the current token was issued or last refreshed. */
  refreshedAt: string | null;
}): TokenDecision {
  const { now } = input;
  if (!input.expiresAt) return { action: "none", status: "ok" };
  const expires = Date.parse(input.expiresAt);
  if (Number.isNaN(expires)) return { action: "none", status: "ok" };
  if (expires <= now.getTime()) return { action: "dead", status: "dead" };
  const within = expires - now.getTime() <= TOKEN_REFRESH_WITHIN_DAYS * DAY_MS;
  if (!within) return { action: "none", status: "ok" };
  const issued = input.refreshedAt ? Date.parse(input.refreshedAt) : NaN;
  const oldEnough = Number.isNaN(issued) || now.getTime() - issued >= TOKEN_MIN_AGE_HOURS * HOUR_MS;
  return oldEnough ? { action: "refresh", status: "expiring" } : { action: "none", status: "expiring" };
}

// ── Per-run chores ───────────────────────────────────────────────────────

/** Refresh insights while a post is under 30 days old; then mark final. */
export function mediaInsightsDue(row: Pick<Media, "posted_at"> & { insights_final_at?: string | null }, now: Date): boolean {
  if (row.insights_final_at) return false;
  return now.getTime() - Date.parse(row.posted_at) < MEDIA_INSIGHTS_FRESH_DAYS * DAY_MS;
}

export function insightsFinalAt(postedAt: string, now: Date): string | null {
  const age = now.getTime() - Date.parse(postedAt);
  return age >= MEDIA_INSIGHTS_FRESH_DAYS * DAY_MS ? now.toISOString() : null;
}

/** Demographics once a week, plus the last UTC day of the month. */
export function demographicsDue(lastSavedAt: string | null, now: Date): boolean {
  const today = utcDay(now);
  const lastDay =
    parseDay(today).getUTCDate() === daysInMonth(monthKey(now));
  if (!lastSavedAt) return true;
  if (lastDay && utcDay(new Date(lastSavedAt)) !== today) return true;
  return now.getTime() - Date.parse(lastSavedAt) >= DEMOGRAPHICS_EVERY_DAYS * DAY_MS;
}

// ── Month close ──────────────────────────────────────────────────────────

/**
 * Months that can close now: every month from the creator's first history
 * month through last month, once today is on/after the 3rd (48h delay).
 * Already-closed months are skipped unless `lateDataMonths` marks them.
 */
export function monthsToClose(input: {
  now: Date;
  historyStartedAt: string | null;
  closed: readonly string[];
  /** Closed months that received daily rows after `closed_at`. */
  lateDataMonths?: readonly string[];
}): string[] {
  if (!input.historyStartedAt) return [];
  const current = monthKey(input.now);
  const lastClosable =
    input.now.getUTCDate() >= MONTH_CLOSE_DAY ? addMonths(current, -1) : addMonths(current, -2);
  const closed = new Set(input.closed);
  const late = new Set(input.lateDataMonths ?? []);
  const out: string[] = [];
  for (let m = monthKey(new Date(input.historyStartedAt)); m <= lastClosable; m = addMonths(m, 1)) {
    if (!closed.has(m) || late.has(m)) out.push(m);
  }
  return out;
}

export type MonthMedia = Pick<
  Media,
  "posted_at" | "media_type" | "product_type" | "like_count" | "comments_count" | "reach" | "saves" | "shares"
>;

export function postFormat(row: Pick<Media, "media_type" | "product_type">): "reel" | "feed" | "carousel" {
  if (row.media_type === "CAROUSEL") return "carousel";
  if (row.media_type === "VIDEO" || row.product_type === "REELS") return "reel";
  return "feed";
}

function medianReach(rows: MonthMedia[], format: ReturnType<typeof postFormat>): number | null {
  const values = rows
    .filter((row) => postFormat(row) === format && row.reach != null && row.reach > 0)
    .map((row) => row.reach as number);
  const m = median(values);
  return m == null ? null : Math.round(m);
}

function sumOrNull(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v != null);
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0);
}

/**
 * One `account_monthly` row from that month's stored data. Totals sum only
 * days we have; a month is `partial` when it is the first history month, or
 * any day is missing. Missing days are never estimated.
 */
export function closeMonth(input: {
  userId: string;
  month: string;
  daily: readonly AccountDaily[];
  media: readonly MonthMedia[];
  audience?: unknown | null;
  historyStartedAt: string | null;
  now: Date;
}): AccountMonthly {
  const { month } = input;
  const next = addMonths(month, 1);
  const days = input.daily
    .filter((row) => row.day >= month && row.day < next && row.user_id === input.userId)
    .sort((a, b) => a.day.localeCompare(b.day));
  const withData = days.filter((row) => DAILY_METRICS.some((metric) => row[metric] != null));
  const followers = days.map((row) => row.followers).filter((v): v is number => v != null);
  const posts = input.media.filter((row) => {
    const day = row.posted_at.slice(0, 10);
    return day >= month && day < next;
  });
  const firstMonth =
    input.historyStartedAt != null && monthKey(new Date(input.historyStartedAt)) === month;
  return {
    user_id: input.userId,
    month,
    followers_start: followers[0] ?? null,
    followers_end: followers.length > 0 ? followers[followers.length - 1]! : null,
    reach_total: sumOrNull(days.map((row) => row.reach)),
    views_total: sumOrNull(days.map((row) => row.views)),
    posts: posts.length,
    median_reach_reel: medianReach(posts, "reel"),
    median_reach_feed: medianReach(posts, "feed"),
    median_reach_carousel: medianReach(posts, "carousel"),
    median_story_views: null,
    engagement_rate: engagementRate(posts),
    audience: input.audience ?? null,
    days_with_data: withData.length,
    partial: firstMonth || withData.length < daysInMonth(month),
    closed_at: input.now.toISOString(),
  };
}

/** After a backfill: close every complete past month we now have rows for. */
export function backfillMonthsToClose(now: Date, daily: readonly AccountDaily[]): string[] {
  if (daily.length === 0) return [];
  const first = daily.reduce((min, row) => (row.day < min ? row.day : min), daily[0]!.day);
  return monthsToClose({ now, historyStartedAt: `${first}T00:00:00.000Z`, closed: [] });
}
