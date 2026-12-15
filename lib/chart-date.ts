/**
 * Day keys (`YYYY-MM-DD`) as Dates for WMDS charts. WMDS formats axis ticks and the tooltip in the
 * browser's own time zone (Intl with no timeZone) and has no option to change it, so a chart date must
 * be that day's LOCAL midnight: a UTC midnight reads one day early anywhere west of UTC (QA, #116).
 * Local midnight is unique per calendar day (no DST switch shifts or repeats it).
 */
export function chartDayDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** A Date that holds a UTC calendar day (UTC midnight) → the same calendar day at local midnight. */
export function chartDateFromUtc(date: Date): Date {
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Up to `max` evenly spaced tick dates that always include the last point (WMDS's own ticks can skip
 * it and crowd at narrow widths: "Dec 7Dec 8" on a 7-day chart at 390px).
 */
export function chartTickDates(dates: readonly Date[], max: number): Date[] {
  if (dates.length === 0 || max <= 0) return [];
  if (dates.length <= max) return [...dates];
  if (max === 1) return [dates[dates.length - 1]!];
  const step = Math.ceil((dates.length - 1) / (max - 1));
  const picked: Date[] = [];
  for (let i = dates.length - 1; i >= 0; i -= step) picked.unshift(dates[i]!);
  return picked;
}

/** A "Dec 13" tick label is about 48px; keep 64px each with 16px between. 0 before the width is known. */
export const CHART_DATE_TICK = { width: 64, gap: 16 } as const;
export function chartDateTickBudget(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  return Math.max(2, Math.floor((width + CHART_DATE_TICK.gap) / (CHART_DATE_TICK.width + CHART_DATE_TICK.gap)));
}
