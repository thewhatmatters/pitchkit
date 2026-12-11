/**
 * Random per-day salt for pitch-view hashes (V1-PLAN-2026-12 §8). 32 random
 * bytes in KV `pitch-salt:<YYYY-MM-DD>` with a 48-hour TTL, so it exists only
 * while visits from that day can still merge and then is gone for good:
 * a stored `visitor_hash` cannot be brute-forced back to an IP afterwards.
 * Never derived from a long-lived secret. No KV → null (tracking off).
 *
 * KV has no put-if-absent: two Workers racing on a new day can each write a
 * salt; the later write wins and at worst one visit is split in two.
 */

import { readHiddenKitBinding, type HiddenKitAccess } from "./hidden-kit-kv";

export const SALT_TTL_SECONDS = 48 * 60 * 60;
export const SALT_PREFIX = "pitch-salt:";

export type SaltSource = (day: string) => Promise<string | null>;

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function previousUtcDay(now: Date): string {
  return utcDay(new Date(now.getTime() - 86_400_000));
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Today's salt (created on first use); a past day's salt only while KV still holds it. */
export function kvSaltSource(access: HiddenKitAccess = "route", now: () => Date = () => new Date()): SaltSource {
  return async (day) => {
    const ns = await readHiddenKitBinding(access);
    if (!ns) return null;
    try {
      const key = `${SALT_PREFIX}${day}`;
      const existing = await ns.get(key);
      if (existing) return existing;
      if (day !== utcDay(now())) return null; // never mint a salt for another day
      const salt = randomHex(32);
      await ns.put(key, salt, { expirationTtl: SALT_TTL_SECONDS });
      return salt;
    } catch {
      return null;
    }
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** IP-only daily hash (rate-limit subjects, owner-browser marks). Same salt rules. */
export async function ipDayHash(ip: string, salt: string): Promise<string> {
  return sha256Hex(`ip\n${ip}\n${salt}`);
}
