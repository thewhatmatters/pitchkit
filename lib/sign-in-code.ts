/**
 * Pure rules behind the sign-in code step (`components/email-sign-in-flow.tsx`): how the one code
 * field cleans its value, when it submits by itself, and what each JSON reply from `/auth/email`
 * and `/auth/email/verify` means for the card. No React here, so it is unit-tested directly.
 */

import type { EmailStepReply } from "./email-signin";

/** Supabase sends 6 digits; the field accepts 6–8 (longer codes are kept and sent as they are). */
export const CODE_LENGTH = 6;
export const CODE_MAX_LENGTH = 8;
/** Seconds before "Resend code" is offered again (Supabase refuses a second send sooner). */
export const RESEND_SECONDS = 60;
/** How long "New code sent to {email}." replaces the hint. */
export const RESENT_NOTE_MS = 6000;

/** Digits only, at most `max`: "123 456" and "123-456" both become "123456". */
export function stripCodeDigits(raw: string, max: number = CODE_MAX_LENGTH): string {
  return raw.replace(/\D/g, "").slice(0, max);
}

/**
 * Submit by itself when one change takes the value from short of `length` to `length` or more:
 * the 6th typed digit, or a paste/autofill of 6–8 digits in one event (so a pasted 8-digit code is
 * sent whole, never cut at 6). Typing past a full value does not resubmit.
 */
export function shouldAutoSubmit(previous: string, next: string, length: number = CODE_LENGTH): boolean {
  return previous.length < length && next.length >= length;
}

/** Which cell shows the focus ring and caret: the caret's cell, clamped to the last one. */
export function activeCell(selectionStart: number | null, length: number = CODE_LENGTH): number {
  return Math.min(Math.max(selectionStart ?? 0, 0), length - 1);
}

export type SendOutcome =
  | { kind: "sent"; email: string | null }
  /** Send limit: `resetAt` is the server's reset time, or null when it doesn't know. */
  | { kind: "limit"; resetAt: Date | null }
  | { kind: "error"; error: string };

export function sendOutcome(reply: EmailStepReply | null): SendOutcome {
  if (!reply) return { kind: "error", error: "email_send" };
  if (reply.ok) return { kind: "sent", email: reply.email ?? null };
  if (reply.error === "email_rate") {
    const at = reply.resetAt ? new Date(reply.resetAt) : null;
    return { kind: "limit", resetAt: at && !Number.isNaN(at.getTime()) ? at : null };
  }
  return { kind: "error", error: reply.error };
}

export type VerifyOutcome =
  | { kind: "signed-in"; redirect: string }
  | { kind: "wrong" }
  | { kind: "expired" }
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
  return { kind: "error", error: reply.error };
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
