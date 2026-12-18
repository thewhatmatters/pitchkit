/**
 * Supabase Auth email OTP over its REST API (M1 sign-in). No supabase-js:
 * two `fetch` calls against `${SUPABASE_URL}/auth/v1`. One email carries a
 * 6-digit code (primary; we accept 6–8 digits in case the project's Email OTP length changes) and a sign-in link (backup). The Supabase email
 * template must include both `{{ .Token }}` and a link to
 * `{{ .SiteURL }}/auth/email/confirm?token_hash={{ .TokenHash }}&type=email`
 * (dashboard setting — see the M1 PR notes).
 *
 * We only use Supabase to prove the email. The Pitchkit session stays our own
 * opaque cookie + KV record; Supabase access/refresh tokens are discarded.
 */

export type SupabaseAuthConfig = {
  url: string;
  anonKey: string;
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type VerifiedEmail = {
  /** Supabase `auth.users.id`. */
  authUserId: string;
  email: string;
};

export type SendOtpResult = { ok: true } | { ok: false; error: "invalid_email" | "rate_limited" | "send_failed" };
export type VerifyResult =
  | { ok: true; identity: VerifiedEmail }
  | { ok: false; error: "invalid_code" | "verify_failed" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Supabase's Email OTP length is a dashboard setting (6–10); copy says 6, we accept 6–8. */
const CODE_RE = /^\d{6,8}$/;
const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{8,256}$/;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

/** Accepts "123 456" / "123-456" as typed; returns the 6–8 digits or null. */
export function normalizeOtpCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[\s-]/g, "");
  return CODE_RE.test(digits) ? digits : null;
}

function authUrl(config: SupabaseAuthConfig, path: string): string {
  return `${config.url.replace(/\/+$/, "")}/auth/v1/${path}`;
}

function headers(config: SupabaseAuthConfig): HeadersInit {
  return {
    apikey: config.anonKey,
    "content-type": "application/json",
  };
}

export async function sendEmailOtp(
  config: SupabaseAuthConfig,
  input: { email: string; redirectTo?: string },
  fetchImpl: FetchLike = fetch,
): Promise<SendOtpResult> {
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, error: "invalid_email" };
  const query = input.redirectTo ? `?redirect_to=${encodeURIComponent(input.redirectTo)}` : "";
  try {
    const response = await fetchImpl(authUrl(config, `otp${query}`), {
      method: "POST",
      headers: headers(config),
      body: JSON.stringify({ email, create_user: true }),
    });
    if (response.status === 429) return { ok: false, error: "rate_limited" };
    return response.ok ? { ok: true } : { ok: false, error: "send_failed" };
  } catch {
    return { ok: false, error: "send_failed" };
  }
}

function identityFrom(body: unknown): VerifiedEmail | null {
  if (!body || typeof body !== "object") return null;
  const user = (body as { user?: { id?: unknown; email?: unknown } }).user;
  if (!user || typeof user.id !== "string" || user.id.length === 0) return null;
  const email = normalizeEmail(user.email);
  if (!email) return null;
  return { authUserId: user.id, email };
}

export type VerifyRoute = "/auth/email/verify" | "/auth/email/confirm";

/**
 * One Workers log line per failed verify: route, Supabase HTTP status and
 * Supabase `error_code` only — never the code, token hash, or email.
 * status 0 = rejected before calling Supabase (format) or the fetch threw.
 */
function logVerifyFailure(route: VerifyRoute, status: number, errorCode: string): void {
  console.warn("pitchkit.email_verify_failed", JSON.stringify({ route, status, error_code: errorCode }));
}

async function supabaseErrorCode(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error_code?: unknown; error?: unknown; code?: unknown };
    const value =
      typeof body?.error_code === "string" ? body.error_code : typeof body?.error === "string" ? body.error : body?.code;
    const text = typeof value === "string" || typeof value === "number" ? String(value) : "";
    return /^[A-Za-z0-9_.-]{1,64}$/.test(text) ? text : "unknown";
  } catch {
    return "unknown";
  }
}

async function verify(
  config: SupabaseAuthConfig,
  payload: Record<string, string>,
  route: VerifyRoute,
  fetchImpl: FetchLike,
): Promise<VerifyResult> {
  try {
    const response = await fetchImpl(authUrl(config, "verify"), {
      method: "POST",
      headers: headers(config),
      body: JSON.stringify({ type: "email", ...payload }),
    });
    if (!response.ok) {
      logVerifyFailure(route, response.status, await supabaseErrorCode(response));
      return { ok: false, error: response.status >= 500 ? "verify_failed" : "invalid_code" };
    }
    const identity = identityFrom(await response.json());
    if (!identity) logVerifyFailure(route, response.status, "no_identity");
    return identity ? { ok: true, identity } : { ok: false, error: "verify_failed" };
  } catch {
    logVerifyFailure(route, 0, "fetch_error");
    return { ok: false, error: "verify_failed" };
  }
}

/** 6-digit code from the email (6–8 digits accepted). The email must be the one the code was sent to. */
export async function verifyEmailOtp(
  config: SupabaseAuthConfig,
  input: { email: string; code: string },
  fetchImpl: FetchLike = fetch,
): Promise<VerifyResult> {
  const email = normalizeEmail(input.email);
  const code = normalizeOtpCode(input.code);
  if (!email || !code) {
    logVerifyFailure("/auth/email/verify", 0, email ? "invalid_code_format" : "invalid_email");
    return { ok: false, error: "invalid_code" };
  }
  return verify(config, { email, token: code }, "/auth/email/verify", fetchImpl);
}

/** Backup sign-in link: `/auth/email/confirm?token_hash=…&type=email`. */
export async function verifyEmailTokenHash(
  config: SupabaseAuthConfig,
  tokenHash: string,
  fetchImpl: FetchLike = fetch,
): Promise<VerifyResult> {
  if (!TOKEN_HASH_RE.test(tokenHash)) {
    logVerifyFailure("/auth/email/confirm", 0, "invalid_token_hash_format");
    return { ok: false, error: "invalid_code" };
  }
  return verify(config, { token_hash: tokenHash }, "/auth/email/confirm", fetchImpl);
}

/**
 * Delete the Supabase Auth user (Delete account / Meta deletion). Needs the
 * service-role key (Workers secret). 404 counts as done (idempotent).
 */
export async function deleteAuthUser(
  config: { url: string; serviceRoleKey: string },
  authUserId: string,
  fetchImpl: FetchLike = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(
      `${config.url.replace(/\/+$/, "")}/auth/v1/admin/users/${encodeURIComponent(authUserId)}`,
      {
        method: "DELETE",
        headers: {
          apikey: config.serviceRoleKey,
          authorization: `Bearer ${config.serviceRoleKey}`,
        },
      },
    );
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

/*
 * Change email (Account). Supabase's own email-change OTP, driven by REST:
 *
 * 1. `mintUserAccessToken`: admin `generate_link` (magiclink; Supabase sends no email for admin links)
 *    for the existing Auth user, then `verify` its token hash → a short-lived access token for that
 *    user. The app keeps no Supabase session, so this is how it acts as the user.
 * 2. `requestEmailChange`: `PUT /user {email}` with that token. Supabase stores the pending address on
 *    the same Auth user (`email_change`) and mails a code to the new address ("Change Email Address"
 *    template, `{{ .Token }}`). No Auth user is created for the new address. A second request
 *    replaces the pending address and its code. An address another Auth user holds → `email_exists`.
 * 3. `verifyEmailChange`: `verify {type: "email_change", email: new, token}` swaps the email on that
 *    same Auth user (same id). With "Secure email change" on, Supabase also wants a code from the old
 *    address and answers the first code without a user: that is `incomplete`, never success.
 */

export type SupabaseAdminConfig = SupabaseAuthConfig & { serviceRoleKey: string };

function adminHeaders(config: SupabaseAdminConfig): HeadersInit {
  return {
    apikey: config.serviceRoleKey,
    authorization: `Bearer ${config.serviceRoleKey}`,
    "content-type": "application/json",
  };
}

function logEmailChange(step: string, status: number, errorCode: string): void {
  console.warn("pitchkit.email_change_failed", JSON.stringify({ step, status, error_code: errorCode }));
}

/** The Auth user's current email, or null (missing user, Supabase down). */
export async function getAuthUserEmail(
  config: SupabaseAdminConfig,
  authUserId: string,
  fetchImpl: FetchLike = fetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(authUrl(config, `admin/users/${encodeURIComponent(authUserId)}`), {
      method: "GET",
      headers: adminHeaders(config),
    });
    if (!response.ok) {
      logEmailChange("get_user", response.status, await supabaseErrorCode(response));
      return null;
    }
    const body = (await response.json()) as { id?: unknown; email?: unknown };
    return body?.id === authUserId ? normalizeEmail(body.email) : null;
  } catch {
    logEmailChange("get_user", 0, "fetch_error");
    return null;
  }
}

/** Access token for the Auth user behind `email` (no email is sent), or null. */
export async function mintUserAccessToken(
  config: SupabaseAdminConfig,
  input: { authUserId: string; email: string },
  fetchImpl: FetchLike = fetch,
): Promise<string | null> {
  try {
    const link = await fetchImpl(authUrl(config, "admin/generate_link"), {
      method: "POST",
      headers: adminHeaders(config),
      body: JSON.stringify({ type: "magiclink", email: input.email }),
    });
    if (!link.ok) {
      logEmailChange("generate_link", link.status, await supabaseErrorCode(link));
      return null;
    }
    const body = (await link.json()) as {
      hashed_token?: unknown;
      properties?: { hashed_token?: unknown };
    };
    const tokenHash =
      typeof body?.hashed_token === "string" ? body.hashed_token : body?.properties?.hashed_token;
    if (typeof tokenHash !== "string" || !TOKEN_HASH_RE.test(tokenHash)) {
      logEmailChange("generate_link", link.status, "no_token_hash");
      return null;
    }
    const verified = await fetchImpl(authUrl(config, "verify"), {
      method: "POST",
      headers: headers(config),
      body: JSON.stringify({ type: "magiclink", token_hash: tokenHash }),
    });
    if (!verified.ok) {
      logEmailChange("mint_verify", verified.status, await supabaseErrorCode(verified));
      return null;
    }
    const session = (await verified.json()) as { access_token?: unknown; user?: { id?: unknown } };
    // Never act on a token for anyone but the account's own Auth user.
    if (typeof session?.access_token !== "string" || session.user?.id !== input.authUserId) {
      logEmailChange("mint_verify", verified.status, "wrong_user");
      return null;
    }
    return session.access_token;
  } catch {
    logEmailChange("mint", 0, "fetch_error");
    return null;
  }
}

export type EmailChangeRequestResult =
  | { ok: true }
  | { ok: false; error: "taken" | "rate_limited" | "invalid_email" | "send_failed" };

const TAKEN_CODES = new Set(["email_exists", "email_address_exists", "user_already_exists"]);

export async function requestEmailChange(
  config: SupabaseAuthConfig,
  input: { accessToken: string; newEmail: string },
  fetchImpl: FetchLike = fetch,
): Promise<EmailChangeRequestResult> {
  const email = normalizeEmail(input.newEmail);
  if (!email) return { ok: false, error: "invalid_email" };
  try {
    const response = await fetchImpl(authUrl(config, "user"), {
      method: "PUT",
      headers: { ...headers(config), authorization: `Bearer ${input.accessToken}` },
      body: JSON.stringify({ email }),
    });
    if (response.ok) return { ok: true };
    const code = await supabaseErrorCode(response);
    logEmailChange("request", response.status, code);
    if (TAKEN_CODES.has(code)) return { ok: false, error: "taken" };
    if (response.status === 429 || code.startsWith("over_")) return { ok: false, error: "rate_limited" };
    if (code === "email_address_invalid" || code === "validation_failed") return { ok: false, error: "invalid_email" };
    return { ok: false, error: "send_failed" };
  } catch {
    logEmailChange("request", 0, "fetch_error");
    return { ok: false, error: "send_failed" };
  }
}

/** Best effort: end the server-minted Supabase session (we never keep it). */
export async function signOutAccessToken(
  config: SupabaseAuthConfig,
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  try {
    await fetchImpl(authUrl(config, "logout?scope=local"), {
      method: "POST",
      headers: { ...headers(config), authorization: `Bearer ${accessToken}` },
    });
  } catch {
    // The token expires on its own (Supabase JWT expiry).
  }
}

export type EmailChangeVerifyResult =
  | { ok: true }
  | { ok: false; error: "invalid_code" | "verify_failed" | "incomplete" };

export async function verifyEmailChange(
  config: SupabaseAuthConfig,
  input: { authUserId: string; newEmail: string; code: string },
  fetchImpl: FetchLike = fetch,
): Promise<EmailChangeVerifyResult> {
  const email = normalizeEmail(input.newEmail);
  const code = normalizeOtpCode(input.code);
  if (!email || !code) return { ok: false, error: "invalid_code" };
  try {
    const response = await fetchImpl(authUrl(config, "verify"), {
      method: "POST",
      headers: headers(config),
      body: JSON.stringify({ type: "email_change", email, token: code }),
    });
    if (!response.ok) {
      logEmailChange("verify", response.status, await supabaseErrorCode(response));
      return { ok: false, error: response.status >= 500 ? "verify_failed" : "invalid_code" };
    }
    const identity = identityFrom(await response.json());
    if (!identity || identity.authUserId !== input.authUserId || identity.email !== email) {
      // "Secure email change" on: Supabase accepted this half and waits for the old address's code.
      logEmailChange("verify", response.status, "incomplete");
      return { ok: false, error: "incomplete" };
    }
    return { ok: true };
  } catch {
    logEmailChange("verify", 0, "fetch_error");
    return { ok: false, error: "verify_failed" };
  }
}
