/**
 * Fixed-window counters in KV for email sign-in. Supabase only sees the
 * Worker's shared egress IPs, so we count per email (hashed) and per visitor
 * IP (`CF-Connecting-IP`, hashed) ourselves. KV is eventually consistent, so
 * this is a brake, not an exact limit. No KV → refuse (fail closed).
 */

import { readHiddenKitBinding, type HiddenKitAccess } from "./hidden-kit-kv";

export type RateRule = { name: string; limit: number; windowSeconds: number };

export const SEND_PER_EMAIL: RateRule = { name: "send-email", limit: 5, windowSeconds: 60 * 60 };
export const SEND_PER_IP: RateRule = { name: "send-ip", limit: 20, windowSeconds: 60 * 60 };
export const VERIFY_PER_EMAIL: RateRule = { name: "verify-email", limit: 8, windowSeconds: 15 * 60 };
export const VERIFY_PER_IP: RateRule = { name: "verify-ip", limit: 40, windowSeconds: 15 * 60 };

/** Change email (Account): sends and code tries per account, on top of the per-address and per-IP rules above. */
export const CHANGE_SEND_PER_ACCOUNT: RateRule = { name: "change-send-account", limit: 5, windowSeconds: 60 * 60 };
export const CHANGE_VERIFY_PER_ACCOUNT: RateRule = { name: "change-verify-account", limit: 8, windowSeconds: 15 * 60 };

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

/** Counts this attempt; false when the rule's limit is already reached. */
export async function takeRateToken(
  rule: RateRule,
  subject: string,
  now: Date = new Date(),
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) return false;
  const window = Math.floor(now.getTime() / 1000 / rule.windowSeconds);
  const key = `ratelimit:${rule.name}:${window}:${await sha256(subject)}`;
  try {
    const count = Number((await ns.get(key)) ?? "0") || 0;
    if (count >= rule.limit) return false;
    await ns.put(key, String(count + 1), { expirationTtl: Math.max(60, rule.windowSeconds) });
    return true;
  } catch {
    return false;
  }
}

export async function takeAll(
  checks: { rule: RateRule; subject: string }[],
  now?: Date,
): Promise<boolean> {
  return (await takeAllWithReset(checks, now)).ok;
}

/** When the fixed window that `now` falls in ends (the limit resets then). */
export function rateWindowEnd(rule: RateRule, now: Date = new Date()): Date {
  const windowMs = rule.windowSeconds * 1000;
  return new Date((Math.floor(now.getTime() / windowMs) + 1) * windowMs);
}

/**
 * `takeAll`, plus when the caller may try again: the latest window end among the rules that refused
 * (the sign-in code step shows it as "Resend available at {time}").
 */
export async function takeAllWithReset(
  checks: { rule: RateRule; subject: string }[],
  now: Date = new Date(),
): Promise<{ ok: true } | { ok: false; resetAt: Date }> {
  let resetAt: Date | null = null;
  for (const check of checks) {
    if (!(await takeRateToken(check.rule, check.subject, now))) {
      const end = rateWindowEnd(check.rule, now);
      if (!resetAt || end > resetAt) resetAt = end;
    }
  }
  return resetAt ? { ok: false, resetAt } : { ok: true };
}
