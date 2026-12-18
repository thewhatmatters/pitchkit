/**
 * QA test login (Randy 2026-12-18): exactly one address signs in with a fixed
 * one-time code, so QA (and later Meta's reviewer) can sign in without an
 * inbox. Both values come only from the Worker secrets `QA_LOGIN_EMAIL` and
 * `QA_LOGIN_CODE`; never log, echo or store them.
 *
 * Off unless both are set, the email normalises, and the code is exactly 6
 * digits that are not trivially weak (one repeated digit, or a straight run
 * such as 123456 / 654321). Off means the address behaves like any other.
 *
 * The routes still run every check they run for other addresses (same-origin
 * POST, pending cookie, send and verify rate limits). For the QA address
 * `/auth/email` sends no email and `/auth/email/verify` checks the fixed code
 * here instead of asking Supabase. The account it reaches is an ordinary
 * email account with no Instagram connection (`docs/QA.md` → QL).
 */

import type { PitchkitSecrets } from "./env";
import { normalizeEmail, normalizeOtpCode, type VerifiedEmail } from "./supabase-auth";

export type QaLogin = { email: string; code: string };

const SIX_DIGITS = /^\d{6}$/;

/** One digit repeated, or each digit one up (or one down) from the last. */
export function isWeakQaCode(code: string): boolean {
  if (/^(\d)\1+$/.test(code)) return true;
  const digits = [...code].map(Number);
  const steps = digits.slice(1).map((d, i) => d - digits[i]!);
  return steps.every((s) => s === 1) || steps.every((s) => s === -1);
}

/** The QA login when it is on, else null. */
export function qaLogin(secrets: Pick<PitchkitSecrets, "QA_LOGIN_EMAIL" | "QA_LOGIN_CODE">): QaLogin | null {
  const email = normalizeEmail(secrets.QA_LOGIN_EMAIL);
  const code = typeof secrets.QA_LOGIN_CODE === "string" ? secrets.QA_LOGIN_CODE.trim() : "";
  if (!email || !SIX_DIGITS.test(code) || isWeakQaCode(code)) return null;
  return { email, code };
}

/** `email` must already be normalised (`normalizeEmail`); exact match only. */
export function isQaEmail(login: QaLogin | null, email: string | null): login is QaLogin {
  return login != null && email != null && email === login.email;
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/** Constant time: both sides hashed to 32 bytes, every byte compared. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/**
 * Stable `auth_user_id` (uuid column) for the QA account: there is no
 * Supabase user behind it. Derived from the address, so the same row is
 * found on every sign-in; Delete account's Supabase delete then gets a 404,
 * which counts as done.
 */
export async function qaAuthUserId(email: string): Promise<string> {
  const bytes = await digest(`pitchkit:qa-login:${email}`);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80; // version 8 (custom)
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // RFC 9562 variant
  const hex = Array.from(bytes.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** The verified identity when `code` is the fixed code, else null. Same code normalisation as emailed codes. */
export async function verifyQaCode(login: QaLogin, code: unknown): Promise<VerifiedEmail | null> {
  const typed = normalizeOtpCode(code) ?? "";
  if (!(await sameSecret(typed, login.code))) return null;
  return { authUserId: await qaAuthUserId(login.email), email: login.email };
}
