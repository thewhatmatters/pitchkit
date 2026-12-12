/**
 * Email sign-in routes (M1): POST `/auth/email` sends one email with a
 * 6-digit code and a backup link; POST `/auth/email/verify` checks the code;
 * `/auth/email/confirm` is the backup link (GET lands on a page that auto-POSTs, POST verifies). Success mints the same
 * opaque `pitchkit_session` as before (KV record, 30-day TTL) for the
 * account's user id. Before Instagram is connected the record's handle is ""
 * and `/signin` shows Connect Instagram.
 *
 * Off (404-free fallback to `/signin`) unless SUPABASE_URL + SUPABASE_ANON_KEY are
 * set and SQL is bound — production keeps today's Instagram login until then.
 */

import { resolveAccountStore, type Account } from "./account-store";
import {
  clientIp,
  SEND_PER_EMAIL,
  SEND_PER_IP,
  takeAll,
  VERIFY_PER_EMAIL,
  VERIFY_PER_IP,
} from "./rate-limit";
import { isSameOriginPost } from "./request-guard";
import { hasEmailSignIn, readSecrets, type PitchkitSecrets } from "./env";
import {
  createSessionCookie,
  isHttpsRequest,
  readRequestCookie,
  serializeSessionCookie,
  SIGN_IN_PATH,
} from "./session";
import {
  normalizeEmail,
  sendEmailOtp,
  verifyEmailOtp,
  verifyEmailTokenHash,
  type FetchLike,
  type SupabaseAuthConfig,
  type VerifyResult,
} from "./supabase-auth";

export const AUTH_EMAIL_PATH = "/auth/email";
export const AUTH_EMAIL_VERIFY_PATH = "/auth/email/verify";
export const AUTH_EMAIL_CONFIRM_PATH = "/auth/email/confirm";
/** httpOnly: which email the code was sent to. Not a session. */
export const EMAIL_PENDING_COOKIE = "pitchkit_email";
export const EMAIL_PENDING_MAX_AGE = 60 * 10;
/** Owner admin view (Insights + PitchKit tabs). */
export const OWNER_ADMIN_PATH = "/insights";

/** The confirm page's form + the bits its inline script swaps. */
export const EMAIL_CONFIRM_FORM_ID = "pitchkit-email-confirm";
export const EMAIL_CONFIRM_STATUS_ID = "pitchkit-email-confirm-status";
export const EMAIL_CONFIRM_MANUAL_ID = "pitchkit-email-confirm-manual";

/**
 * Inline script on the confirm page: shows "Signing you in…", hides the
 * manual button, and submits the POST once. Safe against link scanners
 * because the GET still never verifies and the POST only verifies in the
 * browser that holds the httpOnly pending-email cookie. Without JS the
 * Sign in button stays as the fallback.
 */
export const EMAIL_CONFIRM_AUTOSUBMIT_SCRIPT = `(function(){var d=document,f=d.getElementById(${JSON.stringify(EMAIL_CONFIRM_FORM_ID)});if(!f||f.getAttribute("data-sent"))return;f.setAttribute("data-sent","1");var s=d.getElementById(${JSON.stringify(EMAIL_CONFIRM_STATUS_ID)}),m=d.getElementById(${JSON.stringify(EMAIL_CONFIRM_MANUAL_ID)});if(s)s.hidden=false;if(m)m.hidden=true;if(f.requestSubmit)f.requestSubmit();else f.submit();})();`;

export const EMAIL_LANDING_ERRORS = [
  "email_off",
  "email_invalid",
  "email_rate",
  "email_send",
  "email_code",
  "email_account",
  "email_origin",
  "email_device",
] as const;
export type EmailLandingError = (typeof EMAIL_LANDING_ERRORS)[number];

let fetchForTests: FetchLike | undefined;
export function setEmailFetchForTests(impl: FetchLike | undefined): void {
  fetchForTests = impl;
}

function redirect(request: Request, path: string, cookie?: string): Response {
  const headers: Record<string, string> = {
    Location: new URL(path, request.url).toString(),
    "Cache-Control": "no-store",
  };
  if (cookie) headers["Set-Cookie"] = cookie;
  return new Response(null, { status: 303, headers });
}

function supabaseConfig(secrets: PitchkitSecrets): SupabaseAuthConfig | null {
  if (!hasEmailSignIn(secrets)) return null;
  return { url: secrets.SUPABASE_URL!, anonKey: secrets.SUPABASE_ANON_KEY! };
}

async function formField(request: Request, name: string): Promise<string | null> {
  try {
    const form = await request.formData();
    const value = form.get(name);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

async function enabled(): Promise<SupabaseAuthConfig | null> {
  const config = supabaseConfig(await readSecrets("route"));
  if (!config) return null;
  return (await resolveAccountStore("route")) ? config : null;
}

export async function handleEmailStart(request: Request): Promise<Response> {
  const config = await enabled();
  if (!config) return redirect(request, "/signin?error=email_off");
  if (!isSameOriginPost(request)) return redirect(request, "/signin?error=email_origin");
  const email = normalizeEmail(await formField(request, "email"));
  if (!email) return redirect(request, "/signin?error=email_invalid");
  const allowed = await takeAll([
    { rule: SEND_PER_EMAIL, subject: email },
    { rule: SEND_PER_IP, subject: clientIp(request) },
  ]);
  if (!allowed) return redirect(request, "/signin?error=email_rate");
  const sent = await sendEmailOtp(
    config,
    { email, redirectTo: new URL(AUTH_EMAIL_CONFIRM_PATH, request.url).toString() },
    fetchForTests,
  );
  if (!sent.ok) {
    return redirect(request, sent.error === "rate_limited" ? "/signin?error=email_rate" : "/signin?error=email_send");
  }
  const pending = serializeSessionCookie(
    EMAIL_PENDING_COOKIE,
    encodeURIComponent(email),
    isHttpsRequest(request),
    EMAIL_PENDING_MAX_AGE,
  );
  return redirect(request, "/signin?step=code", pending);
}

export function pendingEmail(request: Request): string | null {
  const raw = readRequestCookie(request, EMAIL_PENDING_COOKIE);
  if (!raw) return null;
  try {
    return normalizeEmail(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

/** Where a fresh email sign-in lands: the owner admin when a kit is connected, else Connect Instagram. */
export function signedInPath(account: Pick<Account, "handle" | "disconnectedAt">): string {
  return account.handle && !account.disconnectedAt ? OWNER_ADMIN_PATH : SIGN_IN_PATH;
}

async function signIn(
  request: Request,
  verified: VerifyResult,
  pending: string,
): Promise<Response> {
  if (!verified.ok) return redirect(request, "/signin?error=email_code");
  // Login CSRF: the verified email must be the one this browser asked a
  // code for (httpOnly pending cookie). An attacker's own token_hash or
  // code cannot sign a victim's browser into the attacker's account.
  if (verified.identity.email !== pending) return redirect(request, "/signin?error=email_device");
  const store = await resolveAccountStore("route");
  const account: Account | null = store ? await store.findOrCreateByAuth(verified.identity) : null;
  if (!account) return redirect(request, "/signin?error=email_account");
  // Single Set-Cookie on the 303 (OpenNext can fold pairs); the pending
  // email cookie simply expires.
  const cookie = await createSessionCookie(
    { handle: account.disconnectedAt ? "" : (account.handle ?? ""), userId: account.id },
    isHttpsRequest(request),
    "route",
  );
  if (!cookie) return redirect(request, "/signin?error=persist");
  return redirect(request, signedInPath(account), cookie);
}

export async function handleEmailVerify(request: Request): Promise<Response> {
  const config = await enabled();
  if (!config) return redirect(request, "/signin?error=email_off");
  if (!isSameOriginPost(request)) return redirect(request, "/signin?error=email_origin");
  const email = pendingEmail(request);
  const code = await formField(request, "code");
  if (!email || !code) return redirect(request, "/signin?error=email_code");
  if (!(await verifyAllowed(request, email))) return redirect(request, "/signin?error=email_rate");
  return signIn(request, await verifyEmailOtp(config, { email, code }, fetchForTests), email);
}

/**
 * GET (the emailed link) never verifies: link scanners prefetch GETs and
 * would burn the token. It lands on `/signin?step=confirm&token_hash=…`, whose
 * inline script POSTs here on load (Sign in button as the no-JS fallback).
 */
export async function handleEmailConfirmGet(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  if (!tokenHash || (type != null && type !== "email" && type !== "magiclink")) {
    return redirect(request, "/signin?error=email_code");
  }
  return redirect(request, `/signin?step=confirm&token_hash=${encodeURIComponent(tokenHash)}`);
}

export async function handleEmailConfirm(request: Request): Promise<Response> {
  const config = await enabled();
  if (!config) return redirect(request, "/signin?error=email_off");
  if (!isSameOriginPost(request)) return redirect(request, "/signin?error=email_origin");
  // The link only works in the browser that asked for it; elsewhere, use the code.
  const email = pendingEmail(request);
  if (!email) return redirect(request, "/signin?error=email_device");
  const tokenHash = await formField(request, "token_hash");
  if (!tokenHash) return redirect(request, "/signin?error=email_code");
  if (!(await verifyAllowed(request, email))) return redirect(request, "/signin?error=email_rate");
  return signIn(request, await verifyEmailTokenHash(config, tokenHash, fetchForTests), email);
}

function verifyAllowed(request: Request, email: string): Promise<boolean> {
  return takeAll([
    { rule: VERIFY_PER_EMAIL, subject: email },
    { rule: VERIFY_PER_IP, subject: clientIp(request) },
  ]);
}
