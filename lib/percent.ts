/**
 * Percent changes on Insights. Below a small base a percent says more than the numbers do (9 vs 6 is
 * "+50%"), so no percent is shown when the earlier value is under this floor: the tile shows the
 * absolute change instead and the sentence drops its comparison clause (Product Designer, 2026-12-14).
 */
export const PERCENT_MIN_BASE = 30;

/** Whole-percent change, or null when either value is missing or the earlier one is under the floor. */
export function guardedPercent(now: number | null | undefined, before: number | null | undefined): number | null {
  if (now == null || before == null || before < PERCENT_MIN_BASE) return null;
  return Math.round(((now - before) / before) * 100);
}
