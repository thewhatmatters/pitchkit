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
  takeAllWithReset,
  VERIFY_PER_EMAIL,
  VERIFY_PER_IP,
} from "./rate-limit";
import { isQaEmail, qaLogin, verifyQaCode, type QaLogin } from "./qa-login";
import { isSameOriginPost } from "./request-guard";
import { devConnectPreviewEnabled, hasEmailSignIn, readSecrets, type PitchkitSecrets } from "./env";
import {
  createSessionCookie,
  isHttpsRequest,
  readRequestCookie,
  serializeSessionCookie,
  SIGN_IN_PATH,
} from "./session";
import {
  normalizeEmail,
  normalizeOtpCode,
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
  "email_tries",
  "email_send",
  "email_code",
  "email_account",
  "email_origin",
  "email_device",
  "email_expired",
  "email_verify",
] as const;
export type EmailLandingError = (typeof EMAIL_LANDING_ERRORS)[number];

let fetchForTests: FetchLike | undefined;
export function setEmailFetchForTests(impl: FetchLike | undefined): void {
  fetchForTests = impl;
}

/**
 * The QA address calls no Supabase (no send, no verify), so it would answer faster than any other
 * address. Wait about as long as a Supabase call takes, so its replies look the same from outside.
 * Tests swap in no wait.
 */
let qaSendPause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 350 + Math.random() * 400));
export function setQaSendPauseForTests(impl: (() => Promise<void>) | undefined): void {
  qaSendPause = impl ?? (() => new Promise((resolve) => setTimeout(resolve, 350 + Math.random() * 400)));
}

function redirect(request: Request, path: string, cookie?: string): Response {
  const headers: Record<string, string> = {
    Location: new URL(path, request.url).toString(),
    "Cache-Control": "no-store",
  };
  if (cookie) headers["Set-Cookie"] = cookie;
  return new Response(null, { status: 303, headers });
}

/**
 * The sign-in page's in-place code step calls these routes with `fetch` and `Accept: application/json`;
 * everything else (the no-JS forms, the emailed link) still gets the 303.
 */
export function wantsJson(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("application/json");
}

/** JSON reply for the in-place code step: `ok`, else `error` (an `EmailLandingError`) and maybe `resetAt`. */
export type EmailStepReply =
  | { ok: true; email?: string; redirect?: string }
  | { ok: false; error: string; resetAt?: string | null };

type Outcome = { path: string; cookie?: string; body: EmailStepReply };

function reply(request: Request, outcome: Outcome): Response {
  if (!wantsJson(request)) return redirect(request, outcome.path, outcome.cookie);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
  if (outcome.cookie) headers["Set-Cookie"] = outcome.cookie;
  return new Response(JSON.stringify(outcome.body), { status: 200, headers });
}

function fail(error: string, path = `/signin?error=${error}`, resetAt?: Date | null): Outcome {
  return {
    path,
    body: { ok: false, error, ...(resetAt !== undefined ? { resetAt: resetAt ? resetAt.toISOString() : null } : {}) },
  };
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

type EmailSignIn = { config: SupabaseAuthConfig; qa: QaLogin | null };

async function enabled(): Promise<EmailSignIn | null> {
  const secrets = await readSecrets("route");
  const config = supabaseConfig(secrets);
  if (!config) return null;
  return (await resolveAccountStore("route")) ? { config, qa: qaLogin(secrets) } : null;
}

/**
 * Local development only (`PITCHKIT_DEV_CONNECT_PREVIEW=1`, `next dev`, no Supabase): fake replies
 * so `/signin?preview=signin` can walk every code-step state. Send: an email with "limit" is
 * refused after its first code; "fail" never sends. Verify: 000000 → wrong, 111111 → expired,
 * 222222 → too many tries,
 * anything else signs in (to the connect preview). Each reply waits 900 ms so the spinners show.
 */
const devPreviewSends = new Map<string, number>();
async function devPreview(request: Request, route: "start" | "verify"): Promise<Response | null> {
  if (!devConnectPreviewEnabled() || hasEmailSignIn(await readSecrets("route"))) return null;
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (route === "verify") {
    const code = normalizeOtpCode(await formField(request, "code"));
    if (code === "000000") return reply(request, fail("email_code"));
    if (code === "111111") return reply(request, fail("email_expired", "/signin?error=email_code"));
    if (code === "222222") return reply(request, fail("email_tries", undefined, new Date(Date.now() + 12 * 60 * 1000)));
    return reply(request, { path: "/signin?preview=connect", body: { ok: true, redirect: "/signin?preview=connect" } });
  }
  const email = normalizeEmail(await formField(request, "email"));
  if (!email) return reply(request, fail("email_invalid"));
  if (email.includes("fail")) return reply(request, fail("email_send"));
  const sends = (devPreviewSends.get(email) ?? 0) + 1;
  devPreviewSends.set(email, sends);
  if (email.includes("limit") && sends > 1) {
    return reply(request, fail("email_rate", undefined, new Date(Date.now() + 40 * 60 * 1000)));
  }
  return reply(request, { path: "/signin?preview=signin&step=code", body: { ok: true, email } });
}

export async function handleEmailStart(request: Request): Promise<Response> {
  const preview = await devPreview(request, "start");
  if (preview) return preview;
  const on = await enabled();
  if (!on) return reply(request, fail("email_off"));
  if (!isSameOriginPost(request)) return reply(request, fail("email_origin"));
  const email = normalizeEmail(await formField(request, "email"));
  if (!email) return reply(request, fail("email_invalid"));
  const allowed = await takeAllWithReset([
    { rule: SEND_PER_EMAIL, subject: email },
    { rule: SEND_PER_IP, subject: clientIp(request) },
  ]);
  if (!allowed.ok) return reply(request, fail("email_rate", undefined, allowed.resetAt));
  // QA address: counted above like any other, but no email (the fixed code is checked on verify).
  const sent = isQaEmail(on.qa, email)
    ? await qaSendPause().then(() => ({ ok: true as const }))
    : await sendEmailOtp(
        on.config,
        { email, redirectTo: new URL(AUTH_EMAIL_CONFIRM_PATH, request.url).toString() },
        fetchForTests,
      );
  if (!sent.ok) {
    // Supabase's own limit: we don't know when it lifts ("in about an hour").
    return reply(request, sent.error === "rate_limited" ? fail("email_rate", undefined, null) : fail("email_send"));
  }
  const pending = serializeSessionCookie(
    EMAIL_PENDING_COOKIE,
    encodeURIComponent(email),
    isHttpsRequest(request),
    EMAIL_PENDING_MAX_AGE,
  );
  return reply(request, { path: "/signin?step=code", cookie: pending, body: { ok: true, email } });
}

export function pendingEmail(request: Request): string | null {
  return pendingEmailFromCookie(readRequestCookie(request, EMAIL_PENDING_COOKIE));
}

/** The pending email cookie's value → the email (the code step shows it), or null. */
export function pendingEmailFromCookie(raw: string | null | undefined): string | null {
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
  if (!verified.ok) {
    // Wrong (or Supabase-expired) code → email_code; Supabase down → email_verify (JSON only).
    return reply(request, fail(verified.error === "verify_failed" ? "email_verify" : "email_code", "/signin?error=email_code"));
  }
  // Login CSRF: the verified email must be the one this browser asked a
  // code for (httpOnly pending cookie). An attacker's own token_hash or
  // code cannot sign a victim's browser into the attacker's account.
  if (verified.identity.email !== pending) return reply(request, fail("email_device"));
  const store = await resolveAccountStore("route");
  const account: Account | null = store ? await store.findOrCreateByAuth(verified.identity) : null;
  if (!account) return reply(request, fail("email_account"));
  // Single Set-Cookie on the 303 (OpenNext can fold pairs); the pending
  // email cookie simply expires.
  const cookie = await createSessionCookie(
    { handle: account.disconnectedAt ? "" : (account.handle ?? ""), userId: account.id },
    isHttpsRequest(request),
    "route",
  );
  if (!cookie) return reply(request, fail("persist"));
  const path = signedInPath(account);
  return reply(request, { path, cookie, body: { ok: true, redirect: path } });
}

export async function handleEmailVerify(request: Request): Promise<Response> {
  const preview = await devPreview(request, "verify");
  if (preview) return preview;
  const on = await enabled();
  if (!on) return reply(request, fail("email_off"));
  if (!isSameOriginPost(request)) return reply(request, fail("email_origin"));
  const email = pendingEmail(request);
  const code = await formField(request, "code");
  // The pending cookie lasts EMAIL_PENDING_MAX_AGE; once it lapses the code can't be used here.
  if (!email) return reply(request, fail("email_expired", "/signin?error=email_code"));
  if (!code) return reply(request, fail("email_code"));
  // Counted for every address, the QA one included, before any code is checked.
  // Too many tries (wrong codes), not the send limit: its own words and when a new code is accepted.
  const allowed = await verifyAllowed(request, email);
  if (!allowed.ok) return reply(request, fail("email_tries", undefined, allowed.resetAt));
  if (isQaEmail(on.qa, email)) {
    const [identity] = await Promise.all([verifyQaCode(on.qa, code), qaSendPause()]);
    return signIn(request, identity ? { ok: true, identity } : { ok: false, error: "invalid_code" }, email);
  }
  return signIn(request, await verifyEmailOtp(on.config, { email, code }, fetchForTests), email);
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
  const on = await enabled();
  if (!on) return redirect(request, "/signin?error=email_off");
  if (!isSameOriginPost(request)) return redirect(request, "/signin?error=email_origin");
  // The link only works in the browser that asked for it; elsewhere, use the code.
  const email = pendingEmail(request);
  if (!email) return redirect(request, "/signin?error=email_device");
  const tokenHash = await formField(request, "token_hash");
  if (!tokenHash) return redirect(request, "/signin?error=email_code");
  if (!(await verifyAllowed(request, email)).ok) return redirect(request, "/signin?error=email_tries");
  return signIn(request, await verifyEmailTokenHash(on.config, tokenHash, fetchForTests), email);
}

function verifyAllowed(request: Request, email: string): Promise<{ ok: true } | { ok: false; resetAt: Date }> {
  return takeAllWithReset([
    { rule: VERIFY_PER_EMAIL, subject: email },
    { rule: VERIFY_PER_IP, subject: clientIp(request) },
  ]);
}
