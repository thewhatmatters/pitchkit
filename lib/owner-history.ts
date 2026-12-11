/**
 * Owner History view + Instagram token banner, from what account_daily and
 * account_monthly hold. Only stored numbers: missing days are null (chart
 * gaps), partial months are labelled, every block states its date range.
 */

import type { TokenStatus } from "./history-store";
import { resolveHistoryStore } from "./history-store";
import type { HiddenKitAccess } from "./hidden-kit-kv";
import { daysInMonth, tokenDecision, type AccountDaily, type AccountMonthly } from "./snapshots";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Followers chart window. */
export const HISTORY_FOLLOWERS_DAYS = 365;

export type FollowersPoint = { day: string; followers: number | null };

export type HistoryMonthRow = {
  month: string;
  label: string;
  /** Inclusive date range, `YYYY-MM-DD`. */
  from: string;
  to: string;
  partial: boolean;
  daysWithData: number;
  daysInMonth: number;
  followersStart: number | null;
  followersEnd: number | null;
  reachTotal: number | null;
  viewsTotal: number | null;
  posts: number;
  medianReachReel: number | null;
  medianReachFeed: number | null;
  medianReachCarousel: number | null;
  engagementRate: number | null;
};

export type OwnerHistory = {
  followers: FollowersPoint[];
  /** Inclusive range of stored daily rows, null when none. */
  dailyRange: { from: string; to: string } | null;
  /** Newest first. */
  months: HistoryMonthRow[];
  historyStartedAt: string | null;
};

export const EMPTY_OWNER_HISTORY: OwnerHistory = {
  followers: [],
  dailyRange: null,
  months: [],
  historyStartedAt: null,
};

function addDay(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function monthLabel(month: string): string {
  return new Date(`${month}T00:00:00.000Z`).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDayRange(from: string, to: string): string {
  const fmt = (day: string) =>
    new Date(`${day}T00:00:00.000Z`).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  return `${fmt(from)} – ${fmt(to)}`;
}

/** Calendar-filled followers series: days without a stored value are null, never estimated. */
export function followersSeries(daily: readonly AccountDaily[]): FollowersPoint[] {
  const withFollowers = daily.filter((row) => row.followers != null).sort((a, b) => a.day.localeCompare(b.day));
  if (withFollowers.length === 0) return [];
  const byDay = new Map(withFollowers.map((row) => [row.day, row.followers]));
  const out: FollowersPoint[] = [];
  const last = withFollowers[withFollowers.length - 1]!.day;
  for (let day = withFollowers[0]!.day; day <= last; day = addDay(day, 1)) {
    out.push({ day, followers: byDay.get(day) ?? null });
  }
  return out;
}

export function historyMonthRow(row: AccountMonthly): HistoryMonthRow {
  const days = daysInMonth(row.month);
  return {
    month: row.month,
    label: monthLabel(row.month),
    from: row.month,
    to: addDay(row.month, days - 1),
    partial: row.partial,
    daysWithData: row.days_with_data,
    daysInMonth: days,
    followersStart: row.followers_start,
    followersEnd: row.followers_end,
    reachTotal: row.reach_total,
    viewsTotal: row.views_total,
    posts: row.posts,
    medianReachReel: row.median_reach_reel,
    medianReachFeed: row.median_reach_feed,
    medianReachCarousel: row.median_reach_carousel,
    engagementRate: row.engagement_rate,
  };
}

export function buildOwnerHistory(input: {
  daily: readonly AccountDaily[];
  monthly: readonly AccountMonthly[];
  historyStartedAt: string | null;
}): OwnerHistory {
  const days = input.daily.map((row) => row.day).sort();
  return {
    followers: followersSeries(input.daily),
    dailyRange: days.length > 0 ? { from: days[0]!, to: days[days.length - 1]! } : null,
    months: [...input.monthly].sort((a, b) => b.month.localeCompare(a.month)).map(historyMonthRow),
    historyStartedAt: input.historyStartedAt,
  };
}

// ── Token banner ─────────────────────────────────────────────────────────

export type TokenBanner = {
  status: "expiring" | "dead";
  title: string;
  body: string;
};

/**
 * Stored `users.token_status` when SQL has it; otherwise derived from the
 * token expiry on the snapshot (KV creators) with the same rule as the cron.
 */
export function ownerTokenStatus(input: {
  stored: TokenStatus | null;
  tokenExpiresAt: string | null;
  now: Date;
}): TokenStatus {
  if (input.stored) return input.stored;
  const decision = tokenDecision({ now: input.now, expiresAt: input.tokenExpiresAt, refreshedAt: null });
  return decision.status;
}

export function tokenBanner(status: TokenStatus): TokenBanner | null {
  if (status === "dead") {
    return {
      status,
      title: "Reconnect Instagram",
      body: "Your Instagram connection stopped working, so your stats aren’t updating. Days without data stay empty in your history.",
    };
  }
  if (status === "expiring") {
    return {
      status,
      title: "Your Instagram connection expires soon",
      body: "Reconnect Instagram to keep your stats and history updating.",
    };
  }
  return null;
}

/** Server loader. No SQL → empty history (the view shows its empty state). */
export async function loadOwnerHistory(
  userId: string,
  now: Date,
  access: HiddenKitAccess = "page",
): Promise<{ history: OwnerHistory; storedTokenStatus: TokenStatus | null }> {
  try {
    const store = await resolveHistoryStore(access);
    if (!store) return { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null };
    const state = await store.ownerState(userId);
    const today = now.toISOString().slice(0, 10);
    const from = addDay(today, -HISTORY_FOLLOWERS_DAYS);
    const [daily, monthly] = await Promise.all([
      store.dailyRows(userId, from, addDay(today, 1)),
      store.monthlyRows(userId),
    ]);
    return {
      history: buildOwnerHistory({ daily, monthly, historyStartedAt: state?.history_started_at ?? null }),
      storedTokenStatus: state?.token_status ?? null,
    };
  } catch {
    // Tables missing (pre-db/009) or SQL down: History shows its empty state.
    return { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null };
  }
}
