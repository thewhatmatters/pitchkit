/**
 * Change email (Account → Email → Change email). The signed-in owner enters a new address; Supabase
 * mails a 6-digit code to it; once the code is entered, the same Supabase Auth user (same id) and the
 * same `users` row sign in with the new address, and the old address no longer reaches this account.
 *
 * Mechanism (see `lib/supabase-auth.ts`, "Change email"): Supabase's own email-change OTP over REST.
 * The app's only mail path is Supabase Auth, so an app-issued code could not be delivered without a
 * new provider. The pending change lives on the existing Auth user, so a code never entered leaves no
 * Auth user behind for the new address.
 *
 * Pending state (ours, KV `HIDDEN_KIT`, no schema change): `email-change:<accountId>` →
 * `{ newEmail, sessionKey, authUserId, attempts, expiresAt }`, 10 minute TTL. The verify route reads the
 * address from here, never from the browser, and only for the session that asked (sha256 of its token),
 * so a code can't be used by another session or for another address. A new request replaces it (and
 * Supabase replaces the code). 5 wrong codes clear it ("too many tries").
 *
 * Rules, in order: same-origin POST → signed-in email account (legacy Instagram-only and the QA
 * account refused) → valid address → not the current address → rate limits (per account, per target
 * address, per IP) → not taken (another `users` row, the QA address, or another Supabase Auth user;
 * said before the code step: Supabase refuses the request for an address another Auth user holds, so
 * there is no code to send; the limits above throttle anyone probing addresses).
 *
 * Commit order: Supabase first (it swaps the Auth email when the code checks out), then `users.email`.
 * If the second write fails (tried twice), the change still stands: the Auth user carries the new
 * address, sign-in matches accounts on `auth_user_id` first, so the new address signs in to this same
 * account and that sign-in rewrites `users.email` (`healEmail` in `lib/account-store.ts`). Until then
 * the old address can't sign in at all (Supabase gives it a fresh Auth user whose new row collides with
 * the stale `users.email`, and sign-in shows its usual account error). The account is never unreachable.
 *
 * After the switch: this session stays signed in; every other session of the account is ended.
 */

import { resolveAccountStore, type Account, type AccountStore } from "./account-store";
import {
  DEV_CONNECT_PREVIEW_EMAIL,
  devConnectPreviewEnabled,
  hasEmailSignIn,
  readSecrets,
  type PitchkitSecrets,
} from "./env";
import { readHiddenKitBinding, type HiddenKitNamespace } from "./hidden-kit-kv";
import { qaAuthUserId, qaLogin, type QaLogin } from "./qa-login";
import {
  CHANGE_SEND_PER_ACCOUNT,
  CHANGE_VERIFY_PER_ACCOUNT,
  clientIp,
  SEND_PER_EMAIL,
  SEND_PER_IP,
  takeAll,
  takeAllWithReset,
  VERIFY_PER_EMAIL,
  VERIFY_PER_IP,
} from "./rate-limit";
import { isSameOriginPost } from "./request-guard";
import { readRequestCookie, SESSION_COOKIE } from "./session";
import {
  deleteOtherServerSessionsForUser,
  pendingEmailChangeKey,
  readServerSession,
  sessionKey,
} from "./session-store";
import {
  getAuthUserEmail,
  mintUserAccessToken,
  normalizeEmail,
  normalizeOtpCode,
  requestEmailChange,
  signOutAccessToken,
  verifyEmailChange,
  type FetchLike,
  type SupabaseAdminConfig,
} from "./supabase-auth";

export const EMAIL_CHANGE_PATH = "/auth/email/change";
export const EMAIL_CHANGE_VERIFY_PATH = "/auth/email/change/verify";
/** Pending change lifetime (same as the sign-in pending cookie). */
export const EMAIL_CHANGE_TTL_SECONDS = 60 * 10;
/** Wrong codes allowed on one pending change before it is cleared. */
export const EMAIL_CHANGE_MAX_ATTEMPTS = 5;

/** Errors the Account dialog maps to copy (`emailChangeErrorCopy`). */
export const EMAIL_CHANGE_ERRORS = [
  "change_off",
  "change_origin",
  "change_signed_out",
  "change_qa",
  "email_invalid",
  "change_same",
  "change_taken",
  "email_rate",
  "email_send",
  "email_code",
  "email_expired",
  "change_tries",
  "email_verify",
] as const;
export type EmailChangeError = (typeof EMAIL_CHANGE_ERRORS)[number];

export type EmailChangeReply =
  | { ok: true; email: string }
  | { ok: false; error: EmailChangeError; resetAt?: string | null };

export type PendingEmailChange = {
  newEmail: string;
  /** `session:<sha256(token)>` of the session that asked. */
  sessionKey: string;
  authUserId: string;
  attempts: number;
  expiresAt: string;
};

export { pendingEmailChangeKey };

let fetchForTests: FetchLike | undefined;
export function setEmailChangeFetchForTests(impl: FetchLike | undefined): void {
  fetchForTests = impl;
}

let nowForTests: (() => Date) | undefined;
export function setEmailChangeNowForTests(impl: (() => Date) | undefined): void {
  nowForTests = impl;
}
const now = () => (nowForTests ? nowForTests() : new Date());

function reply(body: EmailChangeReply, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function fail(error: EmailChangeError, resetAt?: Date | null): Response {
  return reply({ ok: false, error, ...(resetAt !== undefined ? { resetAt: resetAt ? resetAt.toISOString() : null } : {}) });
}

async function formField(request: Request, name: string): Promise<string | null> {
  try {
    const value = (await request.formData()).get(name);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/** Service-role Supabase config when email sign-in is on and the key is set; else the feature is off. */
export function emailChangeConfig(secrets: PitchkitSecrets): SupabaseAdminConfig | null {
  if (!hasEmailSignIn(secrets) || !secrets.SUPABASE_SERVICE_ROLE_KEY) return null;
  return {
    url: secrets.SUPABASE_URL!,
    anonKey: secrets.SUPABASE_ANON_KEY!,
    serviceRoleKey: secrets.SUPABASE_SERVICE_ROLE_KEY,
  };
}

/** The QA login's account (derived Auth id, no Supabase user) never changes its email. */
export async function isQaAccount(qa: QaLogin | null, account: Pick<Account, "email" | "authUserId">): Promise<boolean> {
  if (!qa) return false;
  if (normalizeEmail(account.email) === qa.email) return true;
  return account.authUserId != null && account.authUserId === (await qaAuthUserId(qa.email));
}

/** Account page: show Change email only when it can work for this account. */
export async function canChangeEmail(account: Pick<Account, "email" | "authUserId"> | null): Promise<boolean> {
  if (!account?.authUserId || !account.email) return false;
  const secrets = await readSecrets("page");
  if (!emailChangeConfig(secrets)) return false;
  return !(await isQaAccount(qaLogin(secrets), account));
}

type Context = {
  config: SupabaseAdminConfig;
  qa: QaLogin | null;
  store: AccountStore;
  ns: HiddenKitNamespace;
  account: Account & { authUserId: string; email: string };
  token: string;
  sessionKey: string;
};

/** Same-origin, feature on, signed-in email account that may change its email. Else the reply to send. */
async function context(request: Request): Promise<Context | Response> {
  if (!isSameOriginPost(request)) return fail("change_origin");
  const secrets = await readSecrets("route");
  const config = emailChangeConfig(secrets);
  const ns = await readHiddenKitBinding("route");
  const store = config && ns ? await resolveAccountStore("route") : null;
  if (!config || !ns || !store) return fail("change_off");
  const token = readRequestCookie(request, SESSION_COOKIE);
  const record = await readServerSession(token, "route");
  if (!token || !record) return fail("change_signed_out");
  const account = await store.findById(record.userId);
  // Legacy Instagram-only rows have no Supabase user and no sign-in email: nothing to change.
  if (!account?.authUserId || !account.email) return fail("change_signed_out");
  const qa = qaLogin(secrets);
  if (await isQaAccount(qa, account)) return fail("change_qa");
  return {
    config,
    qa,
    store,
    ns,
    account: account as Context["account"],
    token,
    sessionKey: await sessionKey(token),
  };
}

function parsePending(raw: string | null): PendingEmailChange | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PendingEmailChange>;
    if (
      typeof p.newEmail !== "string" ||
      typeof p.sessionKey !== "string" ||
      typeof p.authUserId !== "string" ||
      typeof p.expiresAt !== "string"
    ) {
      return null;
    }
    return { ...(p as PendingEmailChange), attempts: Number(p.attempts) || 0 };
  } catch {
    return null;
  }
}

async function readPending(ns: HiddenKitNamespace, accountId: string): Promise<PendingEmailChange | null> {
  try {
    return parsePending(await ns.get(pendingEmailChangeKey(accountId)));
  } catch {
    return null;
  }
}

async function writePending(ns: HiddenKitNamespace, accountId: string, pending: PendingEmailChange): Promise<boolean> {
  const left = Math.ceil((Date.parse(pending.expiresAt) - now().getTime()) / 1000);
  try {
    await ns.put(pendingEmailChangeKey(accountId), JSON.stringify(pending), {
      expirationTtl: Math.max(60, Math.min(EMAIL_CHANGE_TTL_SECONDS, left)),
    });
    return true;
  } catch {
    return false;
  }
}

async function clearPending(ns: HiddenKitNamespace, accountId: string): Promise<void> {
  try {
    if (ns.delete) await ns.delete(pendingEmailChangeKey(accountId));
    else await ns.put(pendingEmailChangeKey(accountId), "");
  } catch {
    // Expires on its own.
  }
}

/** Taken: another `users` row (any, connected or not), or the QA address. Throws when SQL is down. */
async function takenInPitchkit(ctx: Context, email: string): Promise<boolean> {
  if (ctx.qa && ctx.qa.email === email) return true;
  const row = await ctx.store.findByEmail(email);
  return row != null && row.id !== ctx.account.id;
}

/** Local `next dev` only (`PITCHKIT_DEV_CONNECT_PREVIEW=1`, no Supabase): fake replies for the dialog. */
export async function changeEmailDevPreview(): Promise<boolean> {
  return devConnectPreviewEnabled() && !hasEmailSignIn(await readSecrets("page"));
}

/**
 * `/insights?view=account&change=preview` walks every dialog state without Supabase. Send: the
 * current address → same; "taken" → taken; "fail" → network error; "limit" → refused after its first
 * code. Verify: 000000 wrong, 111111 expired, 222222 too many tries, 333333 network error, else changed.
 * Each reply waits 900 ms so the spinners show.
 */
let devPending = "new@example.com";
const devSends = new Map<string, number>();
async function devPreview(request: Request, route: "start" | "verify"): Promise<Response | null> {
  if (!devConnectPreviewEnabled() || hasEmailSignIn(await readSecrets("route"))) return null;
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (!isSameOriginPost(request)) return fail("change_origin");
  if (route === "verify") {
    const code = normalizeOtpCode(await formField(request, "code"));
    if (code === "000000") return fail("email_code");
    if (code === "111111") return fail("email_expired");
    if (code === "222222") return fail("change_tries");
    if (code === "333333") return new Response(null, { status: 502 });
    return reply({ ok: true, email: devPending });
  }
  const email = normalizeEmail(await formField(request, "email"));
  if (!email) return fail("email_invalid");
  if (email === DEV_CONNECT_PREVIEW_EMAIL) return fail("change_same");
  if (email.includes("taken")) return fail("change_taken");
  if (email.includes("fail")) return new Response(null, { status: 502 });
  const sends = (devSends.get(email) ?? 0) + 1;
  devSends.set(email, sends);
  if (email.includes("limit") && sends > 1) return fail("email_rate", new Date(Date.now() + 40 * 60 * 1000));
  devPending = email;
  return reply({ ok: true, email });
}

/** POST /auth/email/change `email=` → `{ ok, email }` (code sent to the new address) or `{ ok: false, error }`. */
export async function handleEmailChangeStart(request: Request): Promise<Response> {
  const preview = await devPreview(request, "start");
  if (preview) return preview;
  const ctx = await context(request);
  if (ctx instanceof Response) return ctx;
  const email = normalizeEmail(await formField(request, "email"));
  if (!email) return fail("email_invalid");
  if (email === ctx.account.email.toLowerCase()) return fail("change_same");
  const allowed = await takeAllWithReset([
    { rule: CHANGE_SEND_PER_ACCOUNT, subject: ctx.account.id },
    { rule: SEND_PER_EMAIL, subject: email },
    { rule: SEND_PER_IP, subject: clientIp(request) },
  ]);
  if (!allowed.ok) return fail("email_rate", allowed.resetAt);
  try {
    if (await takenInPitchkit(ctx, email)) return fail("change_taken");
  } catch {
    return fail("email_send");
  }
  // The Auth user's own current address (not our copy, which may lag after a half-done change).
  const authEmail = await getAuthUserEmail(ctx.config, ctx.account.authUserId, fetchForTests);
  if (!authEmail) return fail("email_send");
  if (authEmail === email) return fail("change_same");
  const accessToken = await mintUserAccessToken(
    ctx.config,
    { authUserId: ctx.account.authUserId, email: authEmail },
    fetchForTests,
  );
  if (!accessToken) return fail("email_send");
  const requested = await requestEmailChange(ctx.config, { accessToken, newEmail: email }, fetchForTests);
  await signOutAccessToken(ctx.config, accessToken, fetchForTests);
  if (!requested.ok) {
    if (requested.error === "taken") return fail("change_taken");
    if (requested.error === "rate_limited") return fail("email_rate", null);
    if (requested.error === "invalid_email") return fail("email_invalid");
    return fail("email_send");
  }
  const pending: PendingEmailChange = {
    newEmail: email,
    sessionKey: ctx.sessionKey,
    authUserId: ctx.account.authUserId,
    attempts: 0,
    expiresAt: new Date(now().getTime() + EMAIL_CHANGE_TTL_SECONDS * 1000).toISOString(),
  };
  if (!(await writePending(ctx.ns, ctx.account.id, pending))) return fail("email_send");
  return reply({ ok: true, email });
}

/** POST /auth/email/change/verify `code=` → `{ ok, email }` once the account signs in with the new address. */
export async function handleEmailChangeVerify(request: Request): Promise<Response> {
  const preview = await devPreview(request, "verify");
  if (preview) return preview;
  const ctx = await context(request);
  if (ctx instanceof Response) return ctx;
  const code = await formField(request, "code");
  const pending = await readPending(ctx.ns, ctx.account.id);
  // No pending change, one past its time, or one another session asked for: nothing to confirm here.
  if (
    !pending ||
    pending.sessionKey !== ctx.sessionKey ||
    pending.authUserId !== ctx.account.authUserId ||
    Date.parse(pending.expiresAt) <= now().getTime()
  ) {
    return fail("email_expired");
  }
  if (pending.attempts >= EMAIL_CHANGE_MAX_ATTEMPTS) {
    await clearPending(ctx.ns, ctx.account.id);
    return fail("change_tries");
  }
  const allowed = await takeAll([
    { rule: CHANGE_VERIFY_PER_ACCOUNT, subject: ctx.account.id },
    { rule: VERIFY_PER_EMAIL, subject: pending.newEmail },
    { rule: VERIFY_PER_IP, subject: clientIp(request) },
  ]);
  if (!allowed) return fail("email_rate");
  if (!normalizeOtpCode(code)) return countWrong(ctx, pending);
  // Count the try before asking Supabase, so parallel guesses can't all slip through.
  const attempted = { ...pending, attempts: pending.attempts + 1 };
  await writePending(ctx.ns, ctx.account.id, attempted);
  const verified = await verifyEmailChange(
    ctx.config,
    { authUserId: ctx.account.authUserId, newEmail: pending.newEmail, code: code! },
    fetchForTests,
  );
  if (!verified.ok) {
    if (verified.error === "invalid_code") {
      if (attempted.attempts >= EMAIL_CHANGE_MAX_ATTEMPTS) {
        await clearPending(ctx.ns, ctx.account.id);
        return fail("change_tries");
      }
      return fail("email_code");
    }
    // Supabase down, or it wants the old address's code too ("Secure email change" on): not the person's fault.
    await writePending(ctx.ns, ctx.account.id, pending);
    return fail("email_verify");
  }
  await clearPending(ctx.ns, ctx.account.id);
  // Supabase has the new address on the same Auth user. Now our row (twice; see the header for a miss).
  const written =
    (await ctx.store.setEmail(ctx.account.id, ctx.account.authUserId, pending.newEmail)) ??
    (await ctx.store.setEmail(ctx.account.id, ctx.account.authUserId, pending.newEmail));
  if (!written) {
    console.warn("pitchkit.email_change_sql_pending", JSON.stringify({ account: ctx.account.id }));
  }
  if (!(await deleteOtherServerSessionsForUser(ctx.account.id, ctx.token, "route"))) {
    console.warn("pitchkit.email_change_sessions_kept", JSON.stringify({ account: ctx.account.id }));
  }
  console.info("pitchkit.email_changed", JSON.stringify({ account: ctx.account.id, sql: written != null }));
  return reply({ ok: true, email: pending.newEmail });
}

async function countWrong(ctx: Context, pending: PendingEmailChange): Promise<Response> {
  const attempts = pending.attempts + 1;
  if (attempts >= EMAIL_CHANGE_MAX_ATTEMPTS) {
    await clearPending(ctx.ns, ctx.account.id);
    return fail("change_tries");
  }
  await writePending(ctx.ns, ctx.account.id, { ...pending, attempts });
  return fail("email_code");
}
