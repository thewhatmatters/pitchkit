/**
 * Dates the owner pages render on the server and again in the browser, built from UTC parts with a
 * fixed English format. `Intl` / `toLocaleString` output differs between engines (WebKit renders
 * "Sep 2, 12:00 PM" where V8 on the server renders "Sep 2 at 12:00 PM") and follows the browser's
 * zone unless told otherwise, so a string from it can differ between server HTML and hydration.
 * Everything here is UTC and engine-independent.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

function utc(value: string | Date): Date | null {
  const d = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value) : value;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** `Sep 2` (UTC). Accepts an ISO timestamp or a `YYYY-MM-DD` day. */
export function utcMonthDay(value: string | Date): string {
  const d = utc(value);
  return d ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}` : "";
}

/** `2` (UTC day of month). */
export function utcDayOfMonth(value: string | Date): string {
  const d = utc(value);
  return d ? String(d.getUTCDate()) : "";
}

/** `Sep 2, 2026` (UTC). */
export function utcMonthDayYear(value: string | Date): string {
  const d = utc(value);
  return d ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` : "";
}

/** `Sep 2, 12:00 PM` (UTC, 12-hour clock). */
export function utcMonthDayTime(value: string | Date): string {
  const d = utc(value);
  if (!d) return "";
  const h = d.getUTCHours();
  const hour = h % 12 === 0 ? 12 : h % 12;
  const minute = String(d.getUTCMinutes()).padStart(2, "0");
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${hour}:${minute} ${h < 12 ? "AM" : "PM"}`;
}

/** `Tuesday` (UTC). */
export function utcWeekday(value: string | Date): string {
  const d = utc(value);
  return d ? WEEKDAYS[d.getUTCDay()]! : "";
}
