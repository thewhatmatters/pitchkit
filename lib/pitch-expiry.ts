/**
 * When a pitch link expires. No server imports: the owner's Pitches list (a client component) uses the
 * same rule as the pitch page and the view beacon. `lib/pitches.ts` re-exports `pitchPastValidUntil`.
 */

/** Valid-until day 00:00 UTC → the moment the link expires: 12:00 UTC the next day (36 hours). */
const PITCH_EXPIRES_AFTER_DAY_START_MS = 36 * 60 * 60 * 1000;

/** The instant (ms since epoch) a valid-until day stops working; null for no date or not a real day. */
export function pitchExpiresAt(validUntil: string | null): number | null {
  if (!validUntil) return null;
  const dayStart = Date.parse(`${validUntil}T00:00:00.000Z`);
  if (Number.isNaN(dayStart)) return null;
  return dayStart + PITCH_EXPIRES_AFTER_DAY_START_MS;
}

/**
 * Past its date. `valid_until` is a calendar day (`YYYY-MM-DD`, no time). A pitch valid through a day
 * must work for that whole day wherever the brand is, so the link expires at **12:00 UTC on the day
 * after**, when that day has ended in every time zone (UTC−12 ends it at 12:00 UTC the next day).
 * Product Designer, 2026-12-18 (was 00:00 UTC the day after). No date, or not a real day → never past it.
 * One rule for the pitch page (`loadPitchPage`), the view beacon (`recordBeacon`, opens and
 * heartbeats alike) and the owner's "Expired" label (`pitchListStatus`): a link that shows "This link
 * has expired" never records a view.
 */
export function pitchPastValidUntil(validUntil: string | null, now: Date): boolean {
  const expiresAt = pitchExpiresAt(validUntil);
  return expiresAt != null && now.getTime() >= expiresAt;
}

/**
 * The one status label on an owner's pitch row. Archived wins over Expired (one label: an archived link
 * is already closed, and Restore is what reopens it).
 */
export function pitchListStatus(
  pitch: { archived_at: string | null; valid_until: string | null },
  now: Date,
): "archived" | "expired" | null {
  if (pitch.archived_at) return "archived";
  return pitchPastValidUntil(pitch.valid_until, now) ? "expired" : null;
}

/** The next moment any live (not archived) pitch in the list crosses into Expired, after `nowMs`. */
export function nextPitchExpiry(
  pitches: readonly { archived_at: string | null; valid_until: string | null }[],
  nowMs: number,
): number | null {
  let next: number | null = null;
  for (const p of pitches) {
    if (p.archived_at) continue;
    const at = pitchExpiresAt(p.valid_until);
    if (at != null && at > nowMs && (next == null || at < next)) next = at;
  }
  return next;
}

/**
 * Which action a live pitch row leads with. Expired: **Edit** is the filled action and comes first,
 * **Copy link** goes quiet, so nobody is nudged to send a link that opens "This link has expired".
 * Otherwise unchanged: Copy link (secondary) then Edit (ghost). Archived rows show Restore instead.
 */
export function pitchRowActions(status: "archived" | "expired" | null): {
  order: readonly ["edit", "copy"] | readonly ["copy", "edit"];
  edit: "primary" | "ghost";
  copy: "secondary" | "ghost";
} {
  return status === "expired"
    ? { order: ["edit", "copy"], edit: "primary", copy: "ghost" }
    : { order: ["copy", "edit"], edit: "ghost", copy: "secondary" };
}
