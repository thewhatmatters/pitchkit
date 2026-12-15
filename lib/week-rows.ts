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
   * Days with no reach inside a window that is otherwise long enough (stored days reach back to its
   * start). Null when there aren't enough days yet. 0 when the window is complete.
   */
  missingDays: number | null;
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
  /** No stored reach for today yet: the chart and week table say "Gathering data", never a gap. */
  reachPending: boolean;
  followersPending: boolean;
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
 * A day that can be drawn or counted: any past day (a missing value there is a real gap), or today
 * once its value is stored. Today without a value and future days are pending, never gaps.
 */
export function settledDay(day: string, value: number | null | undefined, today: string): boolean {
  return day < today || (day === today && value != null);
}

/** Drops today while pending (and any future day): the series ends on the latest settled day. */
export function withoutPendingToday<T extends { day: string; reach: number | null }>(points: readonly T[], today: string): T[] {
  return points.filter((p) => settledDay(p.day, p.reach, today));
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
 * New followers over [from, to]: the sum of the stored daily values, null unless every day has one.
 * `account_daily.followers` holds Instagram's `follower_count` insight, which is the number of NEW
 * followers each day (follows only, no unfollows), not a running total: never subtract two days of it.
 */
export function windowNewFollowers(map: Map<string, DailyPoint>, from: string, to: string): number | null {
  let total = 0;
  for (let day = from; day <= to; day = addDay(day, 1)) {
    const value = map.get(day)?.followers;
    if (value == null) return null;
    total += value;
  }
  return total;
}

function postsIn<T extends WeekMedia>(media: readonly T[], from: string, to: string): T[] {
  return media.filter((m) => {
    const day = m.posted_at.slice(0, 10);
    return day >= from && day <= to;
  });
}

/** Rolling weeks ending `today`, newest first, `floor(days / 7)` of them (at least one). */
export function buildWeekRows(input: {
  daily: readonly DailyPoint[];
  media: readonly WeekMedia[];
  today: string;
  days: number;
}): WeekRow[] {
  const map = byDay(input.daily);
  const first = input.daily[0]?.day ?? null;
  const count = Math.max(1, Math.floor(input.days / 7));
  const rows: WeekRow[] = [];
  for (let i = 0; i < count; i++) {
    const to = addDay(input.today, -7 * i);
    const from = addDay(to, -6);
    const posts = postsIn(input.media, from, to);
    // Stop at the first week that is wholly before any stored day and has no posts.
    if ((first == null || to < first) && posts.length === 0) break;
    rows.push({
      from,
      to,
      label: weekLabel(from, to),
      reach: windowReach(map, from, to),
      posts: posts.length,
      newFollowers: windowNewFollowers(map, from, to),
      engagementRate: engagementRate(posts),
    });
  }
  return rows;
}

/**
 * Numbers for one range ending `today`. Reach falls back to the Graph 30-day
 * series (Insights load) when account_daily has no complete window: a KV-only
 * kit still shows 7 and 30 days.
 */
export function rangeSummary(input: {
  daily: readonly DailyPoint[];
  media: readonly WeekMedia[];
  reachSeries?: readonly ReachPoint[] | null;
  today: string;
  days: number;
}): RangeSummary {
  const map = byDay(input.daily);
  const series = byDay((input.reachSeries ?? []).map((p) => ({ day: p.day, reach: p.reach, followers: null })));
  const to = input.today;
  const from = addDay(to, -(input.days - 1));
  const prevTo = addDay(from, -1);
  const prevFrom = addDay(prevTo, -(input.days - 1));
  const reachFor = (a: string, b: string) => windowReach(map, a, b) ?? windowReach(series, a, b);
  const reach = reachFor(from, to);
  const previousReach = reachFor(prevFrom, prevTo);
  // No percent on a small base (lib/percent.ts): the tile shows the absolute change instead.
  const reachChangePercent = guardedPercent(reach, previousReach);
  return {
    days: input.days,
    reach,
    previousReach,
    reachChangePercent,
    newFollowers: windowNewFollowers(map, from, to),
    posts: postsIn(input.media, from, to).length,
    missingDays: reach != null ? 0 : (missingInWindow(input.daily, from, to) ?? missingInWindow(input.reachSeries ?? [], from, to)),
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
 * The day windows end on: the latest stored day (Meta's daily numbers arrive up to 48h late), else the
 * latest Graph series day, else yesterday. Today counts only once its reach is stored: a pending today
 * never ends a window, so it never makes a total or a delta incomplete.
 */
export function windowEnd(daily: readonly DailyPoint[], reachSeries: readonly ReachPoint[] | null | undefined, today: string): string {
  const last = (points: readonly { day: string; reach: number | null }[]) =>
    points.filter((p) => settledDay(p.day, p.reach, today)).map((p) => p.day).sort().at(-1) ?? null;
  return last(daily) ?? last(reachSeries ?? []) ?? addDay(today, -1);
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
  const windowed = { ...input, today: end };
  const summaries = Object.fromEntries(
    INSIGHTS_RANGES.map((range) => [range, rangeSummary({ ...windowed, days: RANGE_DAYS[range] })]),
  ) as Record<InsightsRange, RangeSummary>;
  const stored = input.daily.find((p) => p.day === today);
  const graphToday = (input.reachSeries ?? []).find((p) => p.day === today)?.reach;
  return {
    weeks: buildWeekRows({ ...windowed, days: RANGE_DAYS.year }),
    summaries,
    reachDaily: withoutPendingToday(input.daily.map((p) => ({ day: p.day, reach: p.reach })), today),
    followersDaily: withoutPendingToday(input.daily.map((p) => ({ day: p.day, reach: p.followers })), today),
    today: {
      day: today,
      reachPending: stored?.reach == null && graphToday == null,
      followersPending: stored?.followers == null,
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
 */
export function chartSeriesForRange(input: {
  range: InsightsRange;
  reachDaily: readonly ReachPoint[];
  graphSeries: readonly ReachPoint[] | null | undefined;
  /** Instagram's today (`snapshotToday`): a pending today (no value yet) is dropped from both sources, never drawn as a gap. */
  today?: string;
}): { series: ReachPoint[]; covers: InsightsRange } {
  const days = RANGE_DAYS[input.range];
  const settle = (points: readonly ReachPoint[]) => (input.today ? withoutPendingToday(points, input.today) : [...points]);
  const daily = settle(input.reachDaily);
  const last = daily.at(-1)?.day;
  if (last) {
    const start = addDay(last, -(days - 1));
    if (daily[0]!.day <= start) return { series: daily.filter((p) => p.day >= start), covers: input.range };
  }
  const graph = settle(input.graphSeries ?? []);
  if (days <= 30) return { series: graph.slice(-days), covers: input.range };
  return { series: graph, covers: "30d" };
}
