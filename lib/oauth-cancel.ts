/**
 * Cancelled on Instagram's permission page. Meta sends the person back to the redirect URI with
 * `error=access_denied&error_reason=user_denied&error_description=The+user+denied+your+request`
 * (Instagram API with Instagram Login → Business Login, Step 1 "Canceled authorization"). Not a failure:
 * it lands where the attempt started with a neutral note (`CONNECT_CANCELLED_NOTE`). Kept out of
 * `oauth-finish.ts`, whose success path must never re-read the session.
 */

import { logConnectCancelled } from "./oauth-account";
import { oauthCancelledPath, oauthFinishAbortCookies } from "./oauth-finish";
import { readRequestCookie, resolveAccountSession, resolveSession, SESSION_COOKIE } from "./session";

/**
 * A connected kit owner (Reconnect in Account settings) → `/settings?error=oauth_cancelled`; anyone
 * else (first connect, or the returning variant after a disconnect) → `/signin?error=oauth_cancelled`.
 * Signed-in sessions survive (a kit owner, or an email account when `bindToAccount`); otherwise clear
 * leftover seed `demo` as a failed finish does. Logged as `pitchkit.connect_cancelled` (info).
 */
export async function cancelledOAuth(request: Request, bindToAccount: boolean): Promise<Response> {
  const cookie = readRequestCookie(request, SESSION_COOKIE);
  const owner = await resolveSession(cookie, "route");
  const account = owner ? null : bindToAccount ? await resolveAccountSession(cookie, "route") : null;
  logConnectCancelled(owner ? "settings" : "signin", owner?.userId ?? account?.userId ?? null);
  const headers = new Headers({
    Location: new URL(oauthCancelledPath(owner != null), request.url).toString(),
    "Cache-Control": "no-store",
  });
  if (!owner && !bindToAccount) {
    headers.set("Set-Cookie", oauthFinishAbortCookies(request)[0]);
  }
  return new Response(null, { status: 303, headers });
}
