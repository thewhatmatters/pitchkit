/**
 * Which `/` requests show the landing page and which still forward to `/signin`.
 *
 * Dependency-free on purpose: `next.config.ts` imports it to build the static-landing rewrite, and
 * `app/page.tsx` uses it for the dynamic path, so both agree on the same keys.
 */

/**
 * Query keys `/signin` reads. Old links and emails still point at `/?error=…`, `/?step=…`,
 * `/?deleted=1`, `/?preview=…` (PR #90); any of these on `/` forwards to `/signin` with the whole
 * query, as before the landing existed.
 */
export const SIGN_IN_QUERY_KEYS = [
  "error",
  "step",
  "deleted",
  "token_hash",
  "preview",
  "state",
  "disconnected",
  "returning",
  "handle",
  // Not read by /signin, but forwarded so an auth provider's callback params never land on the
  // landing: Supabase Auth error redirects (`error_code`, `error_description`) and a PKCE `code`.
  "code",
  "error_code",
  "error_description",
] as const;

/** True when a `/` request carries a query `/signin` needs, so it forwards instead of showing the landing. */
export function forwardsToSignIn(params: Record<string, string | string[] | undefined>): boolean {
  return SIGN_IN_QUERY_KEYS.some((key) => params[key] !== undefined);
}

/** Static landing route that `/` rewrites to when there is no session cookie and no sign-in query. */
export const STATIC_LANDING_PATH = "/landing";

/** Clears a `pitchkit_session` cookie that can never resolve, then 303s to `/` (app/auth/session/clear). */
export const CLEAR_DEAD_SESSION_PATH = "/auth/session/clear";
/** Short-lived marker the clear route sets, so `/` never bounces a visitor back to it in a loop. */
export const CLEARED_SESSION_MARKER = "pitchkit_session_cleared";
