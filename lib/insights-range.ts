/**
 * Shell C: the Insights range (History option 2, Randy 2026-12-13: History is a
 * date range on Insights, never its own tab). 7 and 30 days are the free view;
 * 90 days and Year carry a Pro lock that is display only in this release.
 */

export const INSIGHTS_RANGES = ["7d", "30d", "90d", "year"] as const;
export type InsightsRange = (typeof INSIGHTS_RANGES)[number];

export const INSIGHTS_RANGE_DEFAULT: InsightsRange = "30d";

export const RANGE_DAYS: Record<InsightsRange, number> = { "7d": 7, "30d": 30, "90d": 90, year: 365 };

/** The free view: the last month. Longer ranges show the Pro lock. */
export const FREE_RANGE_DAYS = 30;

export function isInsightsRange(value: unknown): value is InsightsRange {
  return typeof value === "string" && (INSIGHTS_RANGES as readonly string[]).includes(value);
}

/** Pro lock icon + note on this range (display only: see `rangeOpen`). */
export function rangeShowsProLock(range: InsightsRange): boolean {
  return RANGE_DAYS[range] > FREE_RANGE_DAYS;
}

/**
 * THE switch for the 1-month free view. Today every range is open for every
 * account (no plan is read, nothing is blocked). Enforcing "free kits see only
 * the last month" later is a change to this one function: return
 * `plan === "paid" || !rangeShowsProLock(range)`. Older numbers keep being
 * saved either way (the snapshot cron never looks at the plan).
 */
export function rangeOpen(_range: InsightsRange, _plan: string | null): boolean {
  return true;
}
