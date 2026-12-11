/**
 * "Where the creator was signed in recently" (review #6). When a signed-in
 * creator loads Insights or creates a pitch, we remember their salted IP-only
 * hash for the day in KV (`pitch-owner:<userId>:<ipDayHash>`, 24h TTL). The
 * beacon skips opens of that creator's pitches from a matching IP, so tapping
 * your own link on your phone (Instagram in-app browser, no cookie) on the
 * same network is not counted. Brand visitors on the creator's own network
 * would be skipped too; that is the accepted trade.
 */

import { readHiddenKitBinding, type HiddenKitAccess } from "./hidden-kit-kv";
import { ipDayHash, kvSaltSource, previousUtcDay, utcDay } from "./pitch-salt";

export const OWNER_MARK_PREFIX = "pitch-owner:";
export const OWNER_MARK_TTL_SECONDS = 24 * 60 * 60;

export function ownerMarkKey(userId: string, ipHash: string): string {
  return `${OWNER_MARK_PREFIX}${userId}:${ipHash}`;
}

/** Best effort; never throws. Skips the write when today's mark already exists. */
export async function markOwnerBrowser(
  userId: string,
  ip: string | null | undefined,
  access: HiddenKitAccess = "page",
  now: Date = new Date(),
): Promise<void> {
  if (!ip) return;
  try {
    const ns = await readHiddenKitBinding(access);
    if (!ns) return;
    const salt = await kvSaltSource(access, () => now)(utcDay(now));
    if (!salt) return;
    const key = ownerMarkKey(userId, await ipDayHash(ip, salt));
    if (await ns.get(key)) return;
    await ns.put(key, "1", { expirationTtl: OWNER_MARK_TTL_SECONDS });
  } catch {
    // A missing mark only means an owner open might be counted.
  }
}

export type OwnerMarkCheck = (userId: string, ip: string, now: Date) => Promise<boolean>;

/** True when this IP carried a signed-in session for this creator today or yesterday. */
export const kvOwnerMarked: OwnerMarkCheck = async (userId, ip, now) => {
  try {
    const ns = await readHiddenKitBinding("route");
    if (!ns) return false;
    const salts = kvSaltSource("route", () => now);
    for (const day of [utcDay(now), previousUtcDay(now)]) {
      const salt = await salts(day);
      if (salt && (await ns.get(ownerMarkKey(userId, await ipDayHash(ip, salt))))) return true;
    }
    return false;
  } catch {
    return false;
  }
};
