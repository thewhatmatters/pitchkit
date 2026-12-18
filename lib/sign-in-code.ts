/**
 * Pure rules behind the sign-in code step (`components/email-sign-in.tsx`): what each JSON reply
 * from `/auth/email` and `/auth/email/verify` means for the card (the field itself is WMDS CodeInput,
 * which strips non-digits and fires `onComplete`). No React here, so it is unit-tested directly.
 */

import type { EmailStepReply } from "./email-signin";

/** Supabase sends 6 digits; the field accepts 6–8 (longer codes are kept and sent as they are). */
export const CODE_LENGTH = 6;
export const CODE_MAX_LENGTH = 8;
/** Seconds before "Resend code" is offered again (Supabase refuses a second send sooner). */
export const RESEND_SECONDS = 60;
/** How long "New code sent to {email}." replaces the hint. */
export const RESENT_NOTE_MS = 6000;

export type SendOutcome =
  | { kind: "sent"; email: string | null }
  /** Send limit: `resetAt` is the server's reset time, or null when it doesn't know. */
  | { kind: "limit"; resetAt: Date | null }
  | { kind: "error"; error: string };

export function sendOutcome(reply: EmailStepReply | null): SendOutcome {
  if (!reply) return { kind: "error", error: "email_send" };
  if (reply.ok) return { kind: "sent", email: reply.email ?? null };
  if (reply.error === "email_rate") return { kind: "limit", resetAt: replyResetAt(reply) };
  return { kind: "error", error: reply.error };
}

function replyResetAt(reply: { resetAt?: string | null }): Date | null {
  const at = reply.resetAt ? new Date(reply.resetAt) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

export type VerifyOutcome =
  | { kind: "signed-in"; redirect: string }
  | { kind: "wrong" }
  | { kind: "expired" }
  /** Too many tries (the verify limit): `resetAt` is when a new code is accepted, or null. */
  | { kind: "tries"; resetAt: Date | null }
  | { kind: "error"; error: string };

export function verifyOutcome(reply: EmailStepReply | null): VerifyOutcome {
  if (!reply) return { kind: "error", error: "email_verify" };
  if (reply.ok) {
    // Only same-site paths: the server sends "/insights" or "/signin".
    const to = reply.redirect && reply.redirect.startsWith("/") && !reply.redirect.startsWith("//") ? reply.redirect : "/signin";
    return { kind: "signed-in", redirect: to };
  }
  if (reply.error === "email_code") return { kind: "wrong" };
  if (reply.error === "email_expired") return { kind: "expired" };
  if (reply.error === "email_tries") return { kind: "tries", resetAt: replyResetAt(reply) };
  return { kind: "error", error: reply.error };
}

/** The verify limit's window (`VERIFY_PER_EMAIL` in lib/rate-limit.ts, kept equal by a test). */
export const TRIES_WINDOW_MS = 15 * 60 * 1000;

/**
 * Too many tries: when the resend path comes back. The server's reset time, or, without one, the whole
 * window from now ("Wait 15 minutes…"). Until then the code step offers no Resend: one message only.
 */
export function triesLockedUntil(resetAt: Date | null, now: Date = new Date()): Date {
  return resetAt ?? new Date(now.getTime() + TRIES_WINDOW_MS);
}

/** "3:40 PM" in the visitor's own clock. */
export function formatResetTime(at: Date | null, locale?: string): string | null {
  if (!at) return null;
  return at.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}

/** POST a form body to an email sign-in route as the in-place step does; null on a network error. */
export async function postEmailStep(
  path: string,
  fields: Record<string, string>,
  fetchImpl: typeof fetch = fetch,
): Promise<EmailStepReply | null> {
  try {
    const response = await fetchImpl(path, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
      credentials: "same-origin",
    });
    if (!response.ok) return null;
    return (await response.json()) as EmailStepReply;
  } catch {
    return null;
  }
}
