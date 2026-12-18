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

/** `Apr 2024` (UTC). */
export function utcMonthYear(value: string | Date): string {
  const d = utc(value);
  return d ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "";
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

// ── The owner's own zone, after hydration ────────────────────────────────────────────────────────
// A clock time or a calendar day ("Sep 2", "Tuesday") read in UTC can be the wrong day for an owner in
// Los Angeles or Auckland. Pattern (same as the pitch last-open lines): render the UTC form on the
// server and in the first client render, then switch to the browser's zone in an effect. `timeZone`
// undefined = UTC. The parts still come from fixed tables, so the words never depend on the engine.

type ZonedParts = { year: number; month: number; day: number; weekday: number; hour: number; minute: number };

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function zonedParts(value: string | Date, timeZone: string | undefined): ZonedParts | null {
  const d = utc(value);
  if (!d) return null;
  if (!timeZone) {
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth(),
      day: d.getUTCDate(),
      weekday: d.getUTCDay(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
    };
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(get("year")),
    month: Number(get("month")) - 1,
    day: Number(get("day")),
    weekday: WEEKDAY_INDEX[get("weekday")] ?? 0,
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
  };
}

/** `Sep 2` in `timeZone` (UTC when undefined). */
export function zonedMonthDay(value: string | Date, timeZone: string | undefined): string {
  const p = zonedParts(value, timeZone);
  return p ? `${MONTHS[p.month]} ${p.day}` : "";
}

/** `Sep 2, 12:00 PM` in `timeZone` (UTC when undefined). */
export function zonedMonthDayTime(value: string | Date, timeZone: string | undefined): string {
  const p = zonedParts(value, timeZone);
  if (!p) return "";
  const hour = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${MONTHS[p.month]} ${p.day}, ${hour}:${String(p.minute).padStart(2, "0")} ${p.hour < 12 ? "AM" : "PM"}`;
}

/** `Tuesday` in `timeZone` (UTC when undefined). */
export function zonedWeekday(value: string | Date, timeZone: string | undefined): string {
  const p = zonedParts(value, timeZone);
  return p ? WEEKDAYS[p.weekday]! : "";
}

/**
 * A coverage date (`Dec 13`), with the year only when it differs from `today`'s
 * (`Dec 15, 2025`): the Insights partial totals name their own dates.
 */
export function coverageDay(day: string, today: string, withYear = true): string {
  return withYear && day.slice(0, 4) !== today.slice(0, 4) ? utcMonthDayYear(day) : utcMonthDay(day);
}
