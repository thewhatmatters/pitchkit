/**
 * Post timestamps on owner Insights proof (and owner PitchKit when shown).
 * Product truth includes the year so a 2024 post is not read as this year.
 * WMDS PitchKit stories may omit year — do not invent a date atom.
 */

export function formatPostedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Kit post cards: "Oct 9" in `now`'s year, "Dec 17, 2025" otherwise (UTC, like `formatPostedAt`). */
export function formatPostedAtShort(iso: string, now: Date): string {
  const full = formatPostedAt(iso);
  const date = new Date(iso);
  return full && date.getUTCFullYear() === now.getUTCFullYear() ? full.replace(/, \d{4}$/, "") : full;
}
