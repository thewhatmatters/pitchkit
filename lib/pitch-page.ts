/**
 * `/k/[handle]/[slug]` loader. A pitch page is the public kit plus
 * "Prepared for {brand}", note and valid-until. 404 unless the slug belongs to
 * this handle's creator. Archived, or past its valid-until day → "This link has expired" (410,
 * untracked; archived 2026-12-13, past its date 2026-12-17).
 * No SQL (no Hyperdrive) → 404: pitch links are off.
 */

import type { PublicKit } from "./kit";
import type { HiddenKitAccess } from "./hidden-kit-kv";
import { summarizePitches, type PitchSummary } from "./pitch-views";
import { isPitchSlug, resolvePitchStore, type Pitch } from "./pitches";
import { ipDayHash, kvSaltSource, utcDay, type SaltSource } from "./pitch-salt";
import { takeRateToken, type RateRule } from "./rate-limit";
import { hiddenOverlayForHandle, loadPublicKit } from "./store";

export type PitchPage = {
  kit: PublicKit;
  /** Null when the pitch is archived or past its date: the "This link has expired" page (410, no beacon). */
  pitch: Pitch | null;
};

/** Slug guessing brake: pitch page lookups per IP (salted) per 10 minutes. */
export const PITCH_PAGE_PER_IP: RateRule = { name: "pitch-page-ip", limit: 60, windowSeconds: 10 * 60 };

export type PitchPageGuard = {
  /** Visitor IP (`cf-connecting-ip`). When set, the lookup is rate-limited before any SQL. */
  ip?: string | null;
  salt?: SaltSource;
  rate?: (rule: RateRule, subject: string, now: Date) => Promise<boolean>;
};

export async function loadPitchPage(
  handle: string,
  slug: string,
  now: Date = new Date(),
  guard: PitchPageGuard = {},
): Promise<PitchPage | null> {
  if (!isPitchSlug(slug)) return null;
  const store = await resolvePitchStore("page");
  if (!store) return null;
  if (guard.ip !== undefined) {
    // Fail closed: no KV (no salt or no rate token) → 404, same as a wrong slug.
    const salt = await (guard.salt ?? kvSaltSource("page"))(utcDay(now));
    if (!salt) return null;
    const take = guard.rate ?? ((rule, subject, at) => takeRateToken(rule, subject, at, "page"));
    if (!(await take(PITCH_PAGE_PER_IP, `ip:${await ipDayHash(guard.ip ?? "unknown", salt)}`, now))) return null;
  }
  let pitch: Pitch | null;
  try {
    pitch = await store.findBySlug(slug);
  } catch {
    return null;
  }
  if (!pitch) return null;
  const overlay = await hiddenOverlayForHandle(handle);
  const kit = await loadPublicKit(handle, now, overlay);
  if (!kit || kit.user.id !== pitch.user_id) return null;
  return { kit, pitch: pitch.archived_at || pitchPastValidUntil(pitch.valid_until, now) ? null : pitch };
}

/**
 * Past its date: `valid_until` is a calendar day (`YYYY-MM-DD`, no time) and the pitch is good through
 * the whole of that day in UTC, the same day boundary `formatValidUntil` prints ("valid until Jan 31,
 * 2027" works all of Jan 31 UTC) and the pitch store and salts use (`utcDay`). It expires at 00:00 UTC
 * the day after. No date → never past it.
 */
export function pitchPastValidUntil(validUntil: string | null, now: Date): boolean {
  if (!validUntil) return false;
  return utcDay(now) > validUntil;
}

/** `2027-01-31` → `Jan 31, 2027` (date only, no time zone shift). */
export function formatValidUntil(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function pitchTitle(kit: PublicKit, pitch: Pitch | null): string {
  const base = `${kit.user.name} (@${kit.user.handle})`;
  return pitch ? `${base} for ${pitch.brand_name}` : base;
}

/** Owner Insights: pitch rows when SQL is available, else null (the Pitches tab stays hidden). */
export async function loadOwnerPitches(
  userId: string,
  handle: string,
  now: Date = new Date(),
  access: HiddenKitAccess = "page",
): Promise<PitchSummary[] | null> {
  const store = await resolvePitchStore(access);
  if (!store) return null;
  try {
    const [pitches, views] = await Promise.all([store.listPitches(userId), store.viewsForUser(userId)]);
    return summarizePitches(handle, pitches, views, now);
  } catch {
    return null;
  }
}
