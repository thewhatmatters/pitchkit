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
