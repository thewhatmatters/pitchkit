/**
 * Pure rules behind the Change email dialog (`components/shell/change-email-dialog.tsx`): what each
 * JSON reply from `/auth/email/change` and `/auth/email/change/verify` means for the dialog. No React
 * and no server imports, so it is unit-tested directly and safe in the client bundle.
 */

import type { EmailChangeReply } from "./email-change";

export type ChangeSendOutcome =
  | { kind: "sent"; email: string }
  | { kind: "limit"; resetAt: Date | null }
  /** `error` null = the request never got an answer (network). */
  | { kind: "error"; error: string | null };

export function changeSendOutcome(reply: EmailChangeReply | null): ChangeSendOutcome {
  if (!reply) return { kind: "error", error: null };
  if (reply.ok) return { kind: "sent", email: reply.email };
  if (reply.error === "email_rate") {
    const at = reply.resetAt ? new Date(reply.resetAt) : null;
    return { kind: "limit", resetAt: at && !Number.isNaN(at.getTime()) ? at : null };
  }
  return { kind: "error", error: reply.error };
}

export type ChangeVerifyOutcome =
  | { kind: "changed"; email: string }
  | { kind: "wrong" }
  | { kind: "expired" }
  | { kind: "tries" }
  | { kind: "error"; error: string | null };

export function changeVerifyOutcome(reply: EmailChangeReply | null): ChangeVerifyOutcome {
  if (!reply) return { kind: "error", error: null };
  if (reply.ok) return { kind: "changed", email: reply.email };
  if (reply.error === "email_code") return { kind: "wrong" };
  if (reply.error === "email_expired") return { kind: "expired" };
  if (reply.error === "change_tries") return { kind: "tries" };
  return { kind: "error", error: reply.error };
}

/** Form POST as the dialog sends it; null on a network error or a non-JSON answer. */
export async function postChangeStep(
  path: string,
  fields: Record<string, string>,
  fetchImpl: typeof fetch = fetch,
): Promise<EmailChangeReply | null> {
  try {
    const response = await fetchImpl(path, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
      credentials: "same-origin",
    });
    if (!response.ok) return null;
    return (await response.json()) as EmailChangeReply;
  } catch {
    return null;
  }
}
