/**
 * Supabase Auth email OTP over its REST API (M1 sign-in). No supabase-js:
 * two `fetch` calls against `${SUPABASE_URL}/auth/v1`. One email carries a
 * 6-digit code (primary) and a sign-in link (backup). The Supabase email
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
const CODE_RE = /^\d{6}$/;
const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{8,256}$/;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

/** Accepts "123 456" / "123-456" as typed; returns the 6 digits or null. */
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

async function verify(
  config: SupabaseAuthConfig,
  payload: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<VerifyResult> {
  try {
    const response = await fetchImpl(authUrl(config, "verify"), {
      method: "POST",
      headers: headers(config),
      body: JSON.stringify({ type: "email", ...payload }),
    });
    if (!response.ok) {
      return { ok: false, error: response.status >= 500 ? "verify_failed" : "invalid_code" };
    }
    const identity = identityFrom(await response.json());
    return identity ? { ok: true, identity } : { ok: false, error: "verify_failed" };
  } catch {
    return { ok: false, error: "verify_failed" };
  }
}

/** 6-digit code from the email. The email must be the one the code was sent to. */
export async function verifyEmailOtp(
  config: SupabaseAuthConfig,
  input: { email: string; code: string },
  fetchImpl: FetchLike = fetch,
): Promise<VerifyResult> {
  const email = normalizeEmail(input.email);
  const code = normalizeOtpCode(input.code);
  if (!email || !code) return { ok: false, error: "invalid_code" };
  return verify(config, { email, token: code }, fetchImpl);
}

/** Backup sign-in link: `/auth/email/confirm?token_hash=…&type=email`. */
export async function verifyEmailTokenHash(
  config: SupabaseAuthConfig,
  tokenHash: string,
  fetchImpl: FetchLike = fetch,
): Promise<VerifyResult> {
  if (!TOKEN_HASH_RE.test(tokenHash)) return { ok: false, error: "invalid_code" };
  return verify(config, { token_hash: tokenHash }, fetchImpl);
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
