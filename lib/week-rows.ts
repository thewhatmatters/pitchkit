/**
 * Shell C Insights: the week table and the per-range numbers, as pure
 * functions over stored rows (account_daily + media). UTC days throughout.
 * Weeks are rolling 7-day windows ending on the window end, newest first. Never
 * fill a gap: a total needs every day of its window, else it is null and the UI
 * shows a dash.
 *
 * Today (Instagram's current day: the Pacific date, because a Graph value covers the day that ends
 * at `end_time`, midnight Pacific, and every series is keyed by that day: `snapshotToday`) is
 * pending until a stored value for it exists. A pending
 * today is not a missing day: it is left out of every window, total, delta and
 * chart series, and the UI says "Gathering data" for it instead of a gap.
 */

import { guardedPercent } from "./percent";
import { utcDayOfMonth, utcMonthDay } from "./date-format";
import { engagementRate } from "./engagement";
import { addDay } from "./owner-history";
import type { ReachPoint } from "./reach-series";
import { INSIGHTS_RANGES, RANGE_DAYS, type InsightsRange } from "./insights-range";
import type { AccountDaily } from "./snapshots";
import type { Media } from "./schema";

export type DailyPoint = { day: string; reach: number | null; followers: number | null };

export type WeekRow = {
  from: string;
  to: string;
  label: string;
  reach: number | null;
  posts: number;
  newFollowers: number | null;
  engagementRate: number | null;
  /** Last day the reach covers when the week ends in pending days (and has a value); else null. */
  through: string | null;
  /** Real gap days in the week (never pending days). */
  missingDays: number;
  /** No value yet and only pending days: the cell says "Gathering data". */
  pendingOnly: boolean;
  /** The whole week is before the first stored day (kept for its posts): no reach, and never a gap. */
  beforeHistory: boolean;
};

export type RangeSummary = {
  days: number;
  reach: number | null;
  /** Reach of the same-length window just before, when complete. */
  previousReach: number | null;
  /** Whole percent change vs the window before; null unless both windows are complete. */
  reachChangePercent: number | null;
  /** Sum of daily new followers (Instagram `follower_count`) over the window; null unless every day has one. */
  newFollowers: number | null;
  posts: number;
  /**
   * Real gap days (past the reporting delay, no reach) inside a window that is otherwise long enough
   * (stored days reach back to its start). Null when there aren't enough days yet. 0 when none.
   * Pending days are never counted here.
   */
  missingDays: number | null;
  /**
   * What `reach` covers when it is a partial total (pending days and/or gaps), else null: the reach is
   * then the sum of the days we have, and every place that shows it names these dates.
   */
  partial: { start: string; end: string; missingDays: number; gapDays: string[] } | null;
  /**
   * Set only when a partial total is compared like with like (`COMPARE_REPORTED_DAYS`, off): the
   * previous period's days 1..k matched to this period's k reported days. `previousReach` and
   * `reachChangePercent` then hold that comparison.
   */
  alignedPrevious?: AlignedPrevious | null;
  /** More than half the window is gap days: no total at all (`reach` null). */
  mostMissing: boolean;
};

export type InsightsHistory = {
  weeks: WeekRow[];
  summaries: Record<InsightsRange, RangeSummary>;
  /** Daily reach for the reach chart (oldest first). */
  reachDaily: ReachPoint[];
  /** Daily NEW followers in the chart's point shape (`reach` holds the day's new followers), for the metric picker. */
  followersDaily?: ReachPoint[];
  /** Today (Instagram's day, `snapshotToday`) and whether its numbers are still coming in, per chart metric. */
  today: TodayState;
};

export type TodayState = {
  /** `YYYY-MM-DD`, Instagram's day (`snapshotToday`). */
  day: string;
  /** No stored reach for today yet: the week table's Today row says "Gathering data", never a gap. */
  reachPending: boolean;
  followersPending: boolean;
  /** Every pending day (inside `INSTAGRAM_PENDING_DAYS`, no value yet), oldest first, per chart metric. */
  reachPendingDays: string[];
  followersPendingDays: string[];
  /** Posts published today (UTC), for the week table's Today row. */
  posts: number;
};

/** Instagram's account day ends at midnight Pacific (Graph `end_time` 07:00/08:00Z). */
export const INSTAGRAM_DAY_TIME_ZONE = "America/Los_Angeles";

/**
 * "Today": the day Instagram is still counting, by the same rule every series is keyed by
 * (`utcDayFromGraphEndTime`: the day that ends at `end_time`, midnight Pacific). That is the Pacific
 * date of `now`, not its UTC date: from 00:00 to 07:00/08:00 UTC the UTC date is already tomorrow
 * while Instagram's day is still running, and that running day must read "Gathering data", never a
 * "No data" gap (regression on #116, 2026-12-14).
 */
export function snapshotToday(now: Date): string {
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: INSTAGRAM_DAY_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    // No time zone data: Pacific standard time (the later of the two offsets), never a day early.
    return new Date(now.getTime() - 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

/**
 * Instagram's reporting delay, in days ending at Graph `end_time` (midnight Pacific): today and the
 * day that just closed. Meta documents account insights as up to 48 hours late, and a refresh run just
 * after midnight Pacific gets no reach for the day that just closed (live on Randy's account,
 * 2026-12-15 08:48Z: Dec 14 empty until the next poll). A day in this window with no numbers is
 * pending ("Gathering data"): never hatched, never "No data", never counted as missing. A day older
 * than the window with no numbers is a real gap. The one place the window is defined.
 */
export const INSTAGRAM_PENDING_DAYS = 2;

/** The oldest day still inside Instagram's reporting delay (`today` is `snapshotToday`). */
export function firstPendingDay(today: string): string {
  return addDay(today, -(INSTAGRAM_PENDING_DAYS - 1));
}

/** A day inside the reporting delay (today or the day that just closed), whatever its value. */
export function inPendingWindow(day: string, today: string): boolean {
  return day >= firstPendingDay(today) && day <= today;
}

/**
 * A day that can be drawn or counted: a day with a value (never a future one), or a day past the
 * reporting delay (a missing value there is a real gap). A pending day without a value is neither.
 */
export function settledDay(day: string, value: number | null | undefined, today: string): boolean {
  if (day > today) return false;
  return value != null || day < firstPendingDay(today);
}

/** Drops pending days without a value (and any future day): the series ends on the latest settled day. */
export function withoutPendingToday<T extends { day: string; reach: number | null }>(points: readonly T[], today: string): T[] {
  return points.filter((p) => settledDay(p.day, p.reach, today));
}

/**
 * What a window's total covers: the first and last day with a value, the pending days (inside the
 * reporting delay, no value yet) and the real gaps (older days with no value).
 */
export type Coverage = {
  /** Sum of the days with a value; null when no day has one. */
  total: number | null;
  start: string | null;
  end: string | null;
  pendingDays: string[];
  gapDays: string[];
};

export function windowCoverage(
  value: (day: string) => number | null | undefined,
  from: string,
  to: string,
  today: string,
): Coverage {
  let total: number | null = null;
  let start: string | null = null;
  let end: string | null = null;
  const pendingDays: string[] = [];
  const gapDays: string[] = [];
  for (let day = from; day <= to; day = addDay(day, 1)) {
    const v = value(day);
    if (v != null) {
      total = (total ?? 0) + v;
      start ??= day;
      end = day;
    } else if (inPendingWindow(day, today)) pendingDays.push(day);
    else gapDays.push(day);
  }
  return { total, start, end, pendingDays, gapDays };
}

/** True when the coverage is every day of its window. */
export function coverageComplete(c: Coverage): boolean {
  return c.total != null && c.pendingDays.length === 0 && c.gapDays.length === 0;
}

type WeekMedia = Pick<Media, "posted_at" | "like_count" | "comments_count" | "reach" | "saves" | "shares">;

export function dailyPoints(daily: readonly Pick<AccountDaily, "day" | "reach" | "followers">[]): DailyPoint[] {
  return [...daily]
    .map((row) => ({ day: row.day, reach: row.reach, followers: row.followers }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** `Aug 28 to Sep 3`, `Aug 21 to 27`. */
export function weekLabel(from: string, to: string): string {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const start = utcMonthDay(from);
  const end = sameMonth ? utcDayOfMonth(to) : utcMonthDay(to);
  return `${start} to ${end}`;
}

function byDay(points: readonly DailyPoint[]): Map<string, DailyPoint> {
  return new Map(points.map((p) => [p.day, p]));
}

/**
 * Daily reach by day: the stored row's value, else the Graph series' value for that day (the
 * Insights-load refresh brings yesterday in before the next cron poll stores it). Both are
 * Instagram's `reach` with `period=day`, keyed by the same rule (`utcDayFromGraphEndTime`).
 */
function mergedReach(daily: readonly DailyPoint[], series: readonly ReachPoint[] | null | undefined): Map<string, number | null> {
  const map = new Map<string, number | null>();
  for (const p of series ?? []) if (p.reach != null || !map.has(p.day)) map.set(p.day, p.reach);
  for (const p of daily) if (p.reach != null || !map.has(p.day)) map.set(p.day, p.reach);
  return map;
}

/** Days in [from, to], both included. */
function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

function firstKey(map: Map<string, unknown>): string | null {
  let first: string | null = null;
  for (const day of map.keys()) if (first == null || day < first) first = day;
  return first;
}

/** Sum of daily reach over [from, to]; null unless every day has a value. */
export function windowReach(map: Map<string, DailyPoint>, from: string, to: string): number | null {
  let total = 0;
  for (let day = from; day <= to; day = addDay(day, 1)) {
    const reach = map.get(day)?.reach;
    if (reach == null) return null;
    total += reach;
  }
  return total;
}

/**
 * New followers over [from, to]: the sum of the stored daily values; pending days (no value yet) are
 * left out, a real gap makes it null. `account_daily.followers` holds Instagram's `follower_count`
 * insight, which is the number of NEW followers each day (follows only, no unfollows), not a running
 * total: never subtract two days of it.
 */
export function windowNewFollowers(map: Map<string, DailyPoint>, from: string, to: string, today?: string): number | null {
  const c = windowCoverage((day) => map.get(day)?.followers, from, to, today ?? addDay(to, 1 + INSTAGRAM_PENDING_DAYS));
  return c.gapDays.length > 0 ? null : c.total;
}

function postsIn<T extends WeekMedia>(media: readonly T[], from: string, to: string): T[] {
  return media.filter((m) => {
    const day = m.posted_at.slice(0, 10);
    return day >= from && day <= to;
  });
}

/**
 * Rolling weeks ending `end`, newest first, `floor(days / 7)` of them (at least one). A week's reach is
 * the sum of the days we have: pending days move its end ("through Dec 13"), gaps are counted.
 */
export function buildWeekRows(input: {
  daily: readonly DailyPoint[];
  media: readonly WeekMedia[];
  reachSeries?: readonly ReachPoint[] | null;
  /** The day the newest week ends on (`windowEnd`). */
  today: string;
  /** Instagram's today (`snapshotToday`), for the pending window. Defaults to `today`. */
  instagramToday?: string;
  days: number;
}): WeekRow[] {
  const map = byDay(input.daily);
  const reach = mergedReach(input.daily, input.reachSeries);
  const igToday = input.instagramToday ?? input.today;
  const first = firstKey(reach);
  const count = Math.max(1, Math.floor(input.days / 7));
  const rows: WeekRow[] = [];
  for (let i = 0; i < count; i++) {
    const to = addDay(input.today, -7 * i);
    const from = addDay(to, -6);
    const posts = postsIn(input.media, from, to);
    // Stop at the first week that is wholly before any stored day and has no posts.
    if ((first == null || to < first) && posts.length === 0) break;
    // Days before the first stored day are outside the week's total (not gaps); the label starts there.
    // A week wholly before the first stored day (kept for its posts) keeps its own label, has no
    // reach and no gaps: days before the history are never missing.
    const beforeHistory = first == null || first > to;
    const coveredFrom = first != null && first > from && first <= to ? first : from;
    const c = beforeHistory
      ? { total: null, start: null, end: null, pendingDays: [], gapDays: [] }
      : windowCoverage((day) => reach.get(day), coveredFrom, to, igToday);
    rows.push({
      from,
      to,
      label: weekLabel(coveredFrom, to),
      reach: c.total,
      posts: posts.length,
      newFollowers: windowNewFollowers(map, from, to, igToday),
      engagementRate: engagementRate(posts),
      through: c.total != null && c.pendingDays.length > 0 ? c.end : null,
      missingDays: c.gapDays.length,
      pendingOnly: c.total == null && c.gapDays.length === 0 && c.pendingDays.length > 0,
      beforeHistory,
    });
  }
  return rows;
}

/**
 * Like-with-like comparison for a total that is partial only because of pending days (Instagram has
 * not sent them yet): the k fully reported days against the first k days of the previous period,
 * naming the dates compared. On since Product Designer's Compare answers (2026-12-18), replacing "a
 * partial total never compares" (2026-12-15); tests cover both settings.
 */
export const COMPARE_REPORTED_DAYS = true;

export type AlignedPrevious = {
  /** Days compared on each side (this period's fully reported days). */
  days: number;
  /** The previous period's matching days: day 1 of the previous period against day 1 of this one. */
  from: string;
  to: string;
  previousReach: number;
};

/**
 * Day 1 against day 1: this period runs `from`..`to` (`to` = last fully reported day, k days); the
 * previous period of the full range length starts `rangeDays` before `from`, and its first k days are
 * the comparison. Null when this side has a gap or a pending day inside `from`..`to`, or the previous
 * side is missing any of its k days (a gap, a pending day, or days before the history).
 */
export function alignedPreviousReach(
  value: (day: string) => number | null | undefined,
  from: string,
  to: string,
  rangeDays: number,
  instagramToday: string,
): AlignedPrevious | null {
  if (to < from) return null;
  const k = dayCount(from, to);
  if (!coverageComplete(windowCoverage(value, from, to, instagramToday))) return null;
  const prevFrom = addDay(from, -rangeDays);
  const prevTo = addDay(prevFrom, k - 1);
  const prev = windowCoverage(value, prevFrom, prevTo, instagramToday);
  if (!coverageComplete(prev)) return null;
  return { days: k, from: prevFrom, to: prevTo, previousReach: prev.total! };
}

/**
 * Numbers for one range ending `today` (the window end). Reach per day is the stored row, else the
 * Graph series (Insights load): a KV-only kit still shows 7 and 30 days. One missing day never wipes
 * the total: the total is the days we have, with `partial` naming what it covers. Only when gaps are
 * more than half the range is there no total (`mostMissing`). A partial total has no comparison.
 */
export function rangeSummary(input: {
  daily: readonly DailyPoint[];
  media: readonly WeekMedia[];
  reachSeries?: readonly ReachPoint[] | null;
  today: string;
  /** Instagram's today (`snapshotToday`), for the pending window. Defaults to `today`. */
  instagramToday?: string;
  days: number;
  /** Like-with-like comparison for pending-only partial totals; defaults to `COMPARE_REPORTED_DAYS`. */
  compareReportedDays?: boolean;
}): RangeSummary {
  const map = byDay(input.daily);
  const reachMap = mergedReach(input.daily, input.reachSeries);
  const igToday = input.instagramToday ?? input.today;
  const to = input.today;
  const from = addDay(to, -(input.days - 1));
  const prevTo = addDay(from, -1);
  const prevFrom = addDay(prevTo, -(input.days - 1));
  const posts = postsIn(input.media, from, to).length;
  const newFollowers = windowNewFollowers(map, from, to, igToday);
  const first = firstKey(reachMap);
  const empty = { days: input.days, previousReach: null, reachChangePercent: null, newFollowers, posts, partial: null };
  // No stored days at all: an empty state (worded for the range).
  if (first == null) return { ...empty, reach: null, missingDays: null, mostMissing: false };
  // History shorter than the range: the total covers the days we have, from the first stored day.
  // Days before it are outside the total: not gaps, never counted as missing.
  const short = first > from;
  const coveredFrom = short ? first : from;
  const coveredDays = dayCount(coveredFrom, to);
  const c = windowCoverage((day) => reachMap.get(day), coveredFrom, to, igToday);
  const missingDays = c.gapDays.length;
  if (missingDays * 2 > coveredDays || c.total == null) {
    return { ...empty, reach: null, missingDays, mostMissing: missingDays * 2 > coveredDays };
  }
  if (short || !coverageComplete(c)) {
    // Pending days only (no real gap, history covers the range): optionally compare the k reported
    // days with days 1..k of the previous period. Off by default (COMPARE_REPORTED_DAYS).
    const aligned =
      (input.compareReportedDays ?? COMPARE_REPORTED_DAYS) && !short && missingDays === 0 && c.start === from
        ? alignedPreviousReach((day) => reachMap.get(day), from, c.end!, input.days, igToday)
        : null;
    return {
      ...empty,
      ...(aligned
        ? { previousReach: aligned.previousReach, reachChangePercent: guardedPercent(c.total, aligned.previousReach), alignedPrevious: aligned }
        : {}),
      reach: c.total,
      missingDays,
      mostMissing: false,
      // The named span starts at the covered start even when that day is a gap, so every missing
      // day lies inside the dates the sentence names.
      partial: { start: coveredFrom, end: c.end!, missingDays, gapDays: c.gapDays },
    };
  }
  const prev = windowCoverage((day) => reachMap.get(day), prevFrom, prevTo, igToday);
  const previousReach = coverageComplete(prev) ? prev.total : null;
  return {
    ...empty,
    reach: c.total,
    previousReach,
    // No percent on a small base (lib/percent.ts): the tile shows the absolute change instead.
    reachChangePercent: guardedPercent(c.total, previousReach),
    missingDays: 0,
    mostMissing: false,
  };
}

/** Days without reach in [from, to], when the source's first day is on or before `from`; else null. */
export function missingInWindow(points: readonly { day: string; reach: number | null }[], from: string, to: string): number | null {
  const first = points.reduce<string | null>((min, p) => (min == null || p.day < min ? p.day : min), null);
  if (first == null || first > from) return null;
  const have = new Map(points.map((p) => [p.day, p.reach]));
  let missing = 0;
  for (let day = from; day <= to; day = addDay(day, 1)) if (have.get(day) == null) missing++;
  return missing;
}

/**
 * The day windows end on: today once its reach is stored, else yesterday. Pending days inside the
 * window (yesterday before Instagram sends it) only move what the total covers ("through Dec 13");
 * a day older than that with no numbers is a gap, never skipped by ending the window early.
 */
export function windowEnd(daily: readonly DailyPoint[], reachSeries: readonly ReachPoint[] | null | undefined, today: string): string {
  const hasToday = mergedReach(daily, reachSeries).get(today) != null;
  return hasToday ? today : addDay(today, -1);
}

/** Pending days (inside the reporting delay, no value), oldest first. Never after `today`. */
function pendingDaysOf(value: (day: string) => number | null | undefined, today: string): string[] {
  const out: string[] = [];
  for (let day = firstPendingDay(today); day <= today; day = addDay(day, 1)) if (value(day) == null) out.push(day);
  return out;
}

/** Everything the Insights tab needs for every range, computed once on the server. */

export function buildInsightsHistory(input: {
  daily: readonly DailyPoint[];
  media: readonly WeekMedia[];
  reachSeries?: readonly ReachPoint[] | null;
  /** Instagram's today (`snapshotToday`); windows end on `windowEnd(...)`. */
  today: string;
}): InsightsHistory {
  const today = input.today;
  const end = windowEnd(input.daily, input.reachSeries, today);
  const windowed = { ...input, today: end, instagramToday: today };
  const summaries = Object.fromEntries(
    INSIGHTS_RANGES.map((range) => [range, rangeSummary({ ...windowed, days: RANGE_DAYS[range] })]),
  ) as Record<InsightsRange, RangeSummary>;
  const reach = mergedReach(input.daily, input.reachSeries);
  const followers = byDay(input.daily);
  // No stored days at all (first sync): nothing is pending yet beyond today.
  const hasDays = reach.size > 0;
  const reachPendingDays = hasDays ? pendingDaysOf((d) => reach.get(d), today) : [today];
  const followersPendingDays = input.daily.length > 0 ? pendingDaysOf((d) => followers.get(d)?.followers, today) : [today];
  return {
    weeks: buildWeekRows({ ...windowed, days: RANGE_DAYS.year }),
    summaries,
    reachDaily: withoutPendingToday(input.daily.map((p) => ({ day: p.day, reach: p.reach })), today),
    followersDaily: withoutPendingToday(input.daily.map((p) => ({ day: p.day, reach: p.followers })), today),
    today: {
      day: today,
      reachPending: reach.get(today) == null,
      followersPending: followers.get(today)?.followers == null,
      reachPendingDays,
      followersPendingDays,
      posts: postsIn(input.media, today, today).length,
    },
  };
}

/** Weeks inside a range (the table under Insights). */
export function weeksForRange(weeks: readonly WeekRow[], range: InsightsRange): WeekRow[] {
  return weeks.slice(0, Math.max(1, Math.floor(RANGE_DAYS[range] / 7)));
}

/**
 * The reach chart's series for a range, honest about what is stored: the range's own days from
 * account_daily when the stored days reach back to the window's start; for 7 / 30 days, the Graph
 * 30-day series (or its last 7 days) when they don't; and for 90 days / Year without stored days that
 * old, the Graph 30 days with the chart saying so (`covers: "30d"`).
 *
 * With `today`: pending days without a value are never gaps. Yesterday while pending stays in the
 * series as an empty point (the axis reaches the window's end, the line stops on the last day with
 * numbers; `ReachChart` leaves it unhatched via `pendingDays`). Today while pending is left out: the
 * window ends yesterday, and the caption under the chart says today is still coming in.
 */
export function chartSeriesForRange(input: {
  range: InsightsRange;
  reachDaily: readonly ReachPoint[];
  graphSeries: readonly ReachPoint[] | null | undefined;
  /** Instagram's today (`snapshotToday`). */
  today?: string;
}): { series: ReachPoint[]; covers: InsightsRange } {
  const days = RANGE_DAYS[input.range];
  const today = input.today;
  const settle = (points: readonly ReachPoint[]) => (today ? withoutPendingToday(points, today) : [...points]);
  // With `today` the window ends where the totals end (`windowEnd`); without it, on the last point.
  const end = (points: readonly ReachPoint[]) =>
    today ? windowEnd(points.map((p) => ({ day: p.day, reach: p.reach, followers: null })), null, today) : points.at(-1)?.day;
  // Days between the last settled point and the window's end (pending days, or a gap when the
  // numbers stopped earlier): explicit empty points, so the axis reaches the window's end.
  const withPending = (points: ReachPoint[], last: string | undefined): ReachPoint[] => {
    if (!today || !last || points.length === 0) return points;
    const out = [...points];
    for (let day = addDay(points.at(-1)!.day, 1); day <= last; day = addDay(day, 1)) out.push({ day, reach: null });
    return out;
  };
  const byDayValue = chartDayValues(input.reachDaily, input.graphSeries);
  const merged = [...byDayValue.entries()].map(([day, reach]) => ({ day, reach })).sort((a, b) => a.day.localeCompare(b.day));
  const points = settle(merged);
  if (points.length === 0) return { series: [], covers: input.range };
  const last = end(merged) ?? points.at(-1)!.day;
  const start = addDay(last, -(days - 1));
  // A history shorter than the range plots what exists, from its first day; the title keeps the range.
  return { series: withPending(points.filter((p) => p.day >= start && p.day <= last), last), covers: input.range };
}

/**
 * The stored daily series covers the range (Compare's rule, Product Designer 2026-12-18): its first day
 * with a value is on or before the window's first day. `series` is the chart's window
 * (`chartSeriesForRange`); `daily` is every stored day. Gap days inside still draw as breaks.
 */
export function seriesCoversRange(series: readonly ReachPoint[], daily: readonly ReachPoint[], days: number): boolean {
  if (series.length === 0) return false;
  const windowStart = addDay(series.at(-1)!.day, -(days - 1));
  const firstStored = daily
    .filter((p) => p.reach != null)
    .map((p) => p.day)
    .sort()[0];
  return firstStored != null && firstStored <= windowStart;
}

/** Stored days and the Graph series, per day (the stored value wins), as the totals read them. */
function chartDayValues(
  reachDaily: readonly ReachPoint[],
  graphSeries: readonly ReachPoint[] | null | undefined,
): Map<string, number | null> {
  const byDayValue = new Map<string, number | null>();
  for (const p of graphSeries ?? []) if (p.reach != null || !byDayValue.has(p.day)) byDayValue.set(p.day, p.reach);
  for (const p of reachDaily) if (p.reach != null || !byDayValue.has(p.day)) byDayValue.set(p.day, p.reach);
  return byDayValue;
}

export type PreviousPeriodPoint = {
  /** This period's day (the chart's x). */
  day: string;
  /** The same day of the previous period: `day` minus the range length. */
  previousDay: string;
  /** That day's reach; null for a real gap or a day before the history (never filled, never 0). */
  previous: number | null;
};

export type PreviousPeriod = {
  points: PreviousPeriodPoint[];
  /** First and last previous-period day the chart spans. */
  from: string;
  to: string;
  /** Real gap days inside the previous period (drawn as breaks, never 0). */
  gapDays: number;
};

/**
 * The previous period for the compare line: for each chart day, the same day one range length earlier
 * (day 1 against day 1). Pending days of this period keep their previous value (the dashed line runs
 * the full width while this period's line stops). Null unless the stored history covers the whole
 * previous period, i.e. starts on or before its first day (Randy 2026-12-18): a new account, a history
 * shorter than the range, or one starting inside the previous period has no switch, no dashed line.
 */
export function previousPeriodSeries(input: {
  /** The chart's series for the range (`chartSeriesForRange`). */
  series: readonly ReachPoint[];
  days: number;
  reachDaily: readonly ReachPoint[];
  graphSeries: readonly ReachPoint[] | null | undefined;
}): PreviousPeriod | null {
  if (input.series.length === 0) return null;
  const values = chartDayValues(input.reachDaily, input.graphSeries);
  // A history shorter than the range: its series starts after the window's start, so the previous
  // period lies wholly before the history.
  const windowEndDay = input.series.at(-1)!.day;
  const windowStart = addDay(windowEndDay, -(input.days - 1));
  if (input.series[0]!.day > windowStart) return null;
  const firstStored = [...values.entries()].filter(([, v]) => v != null).map(([d]) => d).sort()[0];
  if (firstStored == null) return null;
  const points = input.series.map((p) => {
    const previousDay = addDay(p.day, -input.days);
    return { day: p.day, previousDay, previous: values.get(previousDay) ?? null };
  });
  const from = points[0]!.previousDay;
  const to = points.at(-1)!.previousDay;
  // History starting inside the previous period: no comparison at all (never a fragment of a line).
  if (firstStored > from) return null;
  if (!points.some((p) => p.previous != null)) return null;
  const gapDays = points.filter((p) => p.previous == null).length;
  return { points, from, to, gapDays };
}
