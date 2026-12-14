/**
 * The range's reach figure for the Insights tile, the sentence and the Kit sentence, in one place.
 *
 * Today it is always `kind: "sum"`: the stored daily reach (Instagram's unique accounts per day)
 * added up over the range. That counts an account once per day it saw the content, so the words
 * say "daily reach, added up", never "people reached" (Product Designer, 2026-12-14, option 2b).
 * A deduplicated range figure (`kind: "unique"`, option 2a) can replace it per range here without
 * touching the views, once a live call proves Instagram's 28-day `total_value` reach is deduplicated.
 */

import { RANGE_DAYS, type InsightsRange } from "./insights-range";
import type { RangeSummary } from "./week-rows";

export type ReachFigure = { kind: "sum" | "unique"; value: number; days: number };

/** The figure for a range, or null when the range has no complete figure. */
export function rangeReachFigure(summary: RangeSummary, range: InsightsRange): ReachFigure | null {
  return summary.reach != null ? { kind: "sum", value: summary.reach, days: RANGE_DAYS[range] } : null;
}

export type ReachChange =
  | { kind: "percent"; percent: number }
  | { kind: "absolute"; direction: "up" | "down" | "same"; previous: number }
  | null;

/**
 * The comparison with the window before: a percent when the base is big enough (summary already
 * applies the floor), else the absolute change; null when the earlier window is zero or incomplete.
 */
export function rangeReachChange(summary: RangeSummary): ReachChange {
  if (summary.reach == null || summary.previousReach == null || summary.previousReach <= 0) return null;
  if (summary.reachChangePercent != null) return { kind: "percent", percent: summary.reachChangePercent };
  const direction = summary.reach > summary.previousReach ? "up" : summary.reach < summary.previousReach ? "down" : "same";
  return { kind: "absolute", direction, previous: summary.previousReach };
}
