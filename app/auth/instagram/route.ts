import { resolveAccountStore } from "@/lib/account-store";
import {
  hasEmailSignIn,
  hasLiveAuthSecrets,
  readSecrets,
  type PitchkitSecrets,
} from "@/lib/env";
import { bindOAuthState, oauthStateOwner } from "@/lib/oauth-account";
import { isSameOriginPost } from "@/lib/request-guard";
import {
  authorizeUrl,
  newOAuthState,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_MAX_AGE,
  oauthCallbackError,
  resolveRedirectUri,
} from "@/lib/instagram-oauth";
import { cancelledOAuth } from "@/lib/oauth-cancel";
import {
  finishLiveOAuth,
  oauthFinishAbortCookies,
  oauthLandingPath,
} from "@/lib/oauth-finish";
import {
  isHttpsRequest,
  readRequestCookie,
  serializeSessionCookie,
  SESSION_COOKIE,
  stubConnect,
  SIGN_IN_PATH,
} from "@/lib/session";

export const dynamic = "force-dynamic";

// WHA-313: live reconnect may offer optional kit URL update when Instagram
// returns a username different from users.handle (`update_handle=1`).
// Default = keep. Stub Connect stays seed `demo` (no rename UI). Live finish
// never assigns session handle `demo` when `/me` username is not `demo`.

function cookieHeader(name: string, value: string, secure: boolean, maxAge: number): string {
  return serializeSessionCookie(name, value, secure, maxAge);
}

function redirectWithCookies(request: Request, path: string, cookies: string[]): Response {
  const headers = new Headers({
    Location: new URL(path, request.url).toString(),
    "Cache-Control": "no-store",
  });
  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie);
  }
  return new Response(null, { status: 303, headers });
}

/** M1: email sign-in on → Instagram is a connection on the signed-in account. */
async function emailAccountMode(secrets: PitchkitSecrets): Promise<boolean> {
  return hasEmailSignIn(secrets) && (await resolveAccountStore("route")) != null;
}

async function beginOAuth(request: Request): Promise<Response> {
  const secrets = await readSecrets("route");
  if (!hasLiveAuthSecrets(secrets)) {
    return stubConnect(request);
  }

  const redirectUri = resolveRedirectUri(request, secrets);
  const state = newOAuthState();
  if (await emailAccountMode(secrets)) {
    if (request.method === "POST" && !isSameOriginPost(request)) {
      return redirectWithCookies(request, SIGN_IN_PATH, []);
    }
    const boundTo = await oauthStateOwner(readRequestCookie(request, SESSION_COOKIE));
    if (!boundTo) {
      // Sign in with email first; Instagram is not the login any more.
      return redirectWithCookies(request, SIGN_IN_PATH, []);
    }
    if (!(await bindOAuthState(state, boundTo, "route"))) {
      return redirectWithCookies(request, "/signin?error=persist", []);
    }
  }
  const secure = isHttpsRequest(request);
  const url = authorizeUrl({
    appId: secrets.IG_APP_ID!,
    redirectUri,
    state,
  });
  return new Response(null, {
    status: 303,
    headers: {
      Location: url,
      "Set-Cookie": cookieHeader(OAUTH_STATE_COOKIE, state, secure, OAUTH_STATE_MAX_AGE),
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const denied = oauthCallbackError(url.searchParams);
  if (denied === "cancelled") {
    // Cancelled on Instagram's permission page: its own landing note, not an error.
    return cancelledOAuth(request, await emailAccountMode(await readSecrets("route")));
  }
  if (denied) {
    // Email accounts keep their session; only the Instagram step was declined.
    const keep = await emailAccountMode(await readSecrets("route"));
    const cookies = keep ? [] : oauthFinishAbortCookies(request);
    return redirectWithCookies(
      request,
      denied === "personal" ? oauthLandingPath("personal") : SIGN_IN_PATH,
      cookies,
    );
  }

  const code = url.searchParams.get("code");
  if (code) {
    const secrets = await readSecrets("route");
    return finishLiveOAuth({
      request,
      code,
      state: url.searchParams.get("state"),
      secrets,
      bindToAccount: await emailAccountMode(secrets),
    });
  }

  return beginOAuth(request);
}

export async function POST(request: Request) {
  return beginOAuth(request);
}
