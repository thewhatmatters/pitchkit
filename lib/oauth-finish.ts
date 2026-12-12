/**
 * Live Instagram OAuth finish: persist the in-memory snapshot, then mint a server-side
 * session for that handle and set its opaque `pitchkit_session` token on a single `Set-Cookie`. Do not re-read
 * the handle from storage — a KV/SQL miss after a true write recreates the
 * Connect loop. Do not pair oauth-state clear on the success 303: OpenNext
 * on Workers can fold multiple Set-Cookie and leave leftover seed `demo`.
 */

import type { PitchkitSecrets } from "./env";
import { liveOAuthHandle, sanitizeIgHandle } from "./handle";
import {
  createGraphClient,
  fetchMe,
  igUserIdFromMe,
  isPersonalAccount,
  isProfessionalAccount,
} from "./graph";
import {
  listTakenHandles,
  readGraphSnapshot,
  readGraphSnapshotByIgUserId,
  switchInstagram,
  writeGraphSnapshot,
} from "./graph-store";
import {
  exchangeCodeForTokens,
  OAUTH_STATE_COOKIE,
  resolveRedirectUri,
} from "./instagram-oauth";
import { resolveAccountStore, type Account, type AccountStore } from "./account-store";
import {
  consumeOAuthState,
  LEGACY_STATE_PREFIX,
  legacySessionOwns,
  logConnectRefusal,
  resolveConnectTarget,
} from "./oauth-account";
import { pollInsights, snapshotFromMe } from "./poll";
import { encryptTokenIfPossible } from "./token-crypto";
import {
  isHttpsRequest,
  createSessionCookie,
  readRequestCookie,
  resolveAccountSession,
  SESSION_COOKIE,
  sessionClearCookieHeader,
} from "./session";

export const OAUTH_LANDING_ERRORS = [
  "oauth_state",
  "oauth_account_taken",
  "oauth_account_connected",
  "oauth_exchange",
  "oauth_me",
  "personal",
  "oauth_poll",
  "persist",
] as const;

export type OauthLandingError = (typeof OAUTH_LANDING_ERRORS)[number];

/**
 * `/signin?error=…` (`/settings?error=…` for `oauth_account_connected`). A refused connect also carries the refused Instagram's own `@handle` (from this
 * OAuth's `/me`) when it is a valid Instagram username; anything else is dropped. Never the other
 * account's details.
 */
export function oauthLandingPath(error: OauthLandingError, handle?: string | null): string {
  const safe = handle == null ? null : sanitizeIgHandle(handle);
  // A different Instagram while one is connected: this person has a kit, so the honest landing is
  // Account settings (Disconnect Instagram lives there), not the first-connect dialog.
  const base = error === "oauth_account_connected" ? SETTINGS_REFUSAL_PATH : "/signin";
  return safe ? `${base}?error=${error}&handle=${encodeURIComponent(safe)}` : `${base}?error=${error}`;
}

/** Account settings page; `?error=oauth_account_connected&handle=…` shows the refusal Notice there. */
export const SETTINGS_REFUSAL_PATH = "/settings";

/**
 * Cancelled on Instagram's permission page. Not a failure, so not in `OAUTH_LANDING_ERRORS`: it lands
 * where the attempt started — Account settings for a connected kit owner (Reconnect), else the Connect
 * dialog on `/signin` — with a neutral note.
 */
export const OAUTH_CANCELLED = "oauth_cancelled";
export function oauthCancelledPath(kitOwner: boolean): string {
  return `${kitOwner ? SETTINGS_REFUSAL_PATH : "/signin"}?error=${OAUTH_CANCELLED}`;
}

export type PersistCookieResult =
  | { ok: true; handle: string }
  | { ok: false; error: "persist" };

/**
 * After `writeGraphSnapshot` returns true, trust the in-memory handle.
 * A post-write storage re-read false-negative bounces back to Connect.
 */
export function cookieHandleAfterPersist(
  persisted: boolean,
  handle: string,
): PersistCookieResult {
  if (!persisted || handle.length === 0) {
    return { ok: false, error: "persist" };
  }
  return { ok: true, handle };
}

/** After a true persist, mint a server-side session for the in-memory owner. */
export async function sessionCookieAfterPersist(input: {
  persisted: boolean;
  handle: string;
  userId: string;
  secure: boolean;
}): Promise<{ ok: true; cookie: string; handle: string } | { ok: false; error: "persist" }> {
  const after = cookieHandleAfterPersist(input.persisted, input.handle);
  if (!after.ok) {
    return after;
  }
  const cookie = await createSessionCookie(
    { handle: after.handle, userId: input.userId },
    input.secure,
    "route",
  );
  if (!cookie) {
    return { ok: false, error: "persist" };
  }
  return { ok: true, handle: after.handle, cookie };
}

/**
 * OpenNext on Workers may fold multiple `Set-Cookie` (Record last-wins, or
 * comma-join via `Headers.get`). A paired oauth-state clear on the success
 * 303 can drop `pitchkit_session` and leave leftover seed `demo`.
 * Capture 2026-09-19: callback Location `/insights`, follow-up GET `/insights`
 * still sent `Cookie: pitchkit_session=demo` (Referer l.instagram.com).
 */
export function oauthSuccessSetCookies(sessionCookie: string): string[] {
  return [sessionCookie];
}

/** Last `Set-Cookie` is what a last-wins fold keeps. */
export function lastWinsSetCookie(cookies: string[]): string | undefined {
  return cookies.length === 0 ? undefined : cookies[cookies.length - 1];
}

function redirectWithCookies(request: Request, path: string, cookies: string[]): Response {
  const location = new URL(path, request.url).toString();
  // One cookie → object-form header (same as stub `sessionRedirect`).
  // Two+ still append, but the session-critical cookie must be last.
  if (cookies.length === 1) {
    return new Response(null, {
      status: 303,
      headers: {
        Location: location,
        "Set-Cookie": cookies[0],
        "Cache-Control": "no-store",
      },
    });
  }
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
  });
  for (const cookie of cookies) {
    headers.append("Set-Cookie", cookie);
  }
  return new Response(null, { status: 303, headers });
}

/** Failed live OAuth finish: clear leftover seed `demo` (single header so a fold cannot keep it). */
export function oauthFinishAbortCookies(request: Request): string[] {
  return [sessionClearCookieHeader(isHttpsRequest(request))];
}

export async function finishLiveOAuth(input: {
  request: Request;
  code: string;
  state: string | null;
  secrets: PitchkitSecrets;
  /**
   * M1 email sign-in: Instagram is a connection on the signed-in account.
   * `state` must be present, bound to that account (KV, single use), and the
   * same account must still hold the session.
   */
  bindToAccount?: boolean;
}): Promise<Response> {
  const { request, code, state, secrets } = input;
  const secure = isHttpsRequest(request);
  const abortCookies = oauthFinishAbortCookies(request);

  if (state || input.bindToAccount) {
    const expected = readRequestCookie(request, OAUTH_STATE_COOKIE);
    if (!state || !expected || expected !== state) {
      return redirectWithCookies(request, oauthLandingPath("oauth_state"), abortCookies);
    }
  }

  let account: Account | null = null;
  let accountStore: AccountStore | null = null;
  /** Pre-M1 kit session reconnecting its own Instagram (email mode). */
  let legacyUserId: string | null = null;
  if (input.bindToAccount) {
    const boundId = await consumeOAuthState(state, "route");
    const cookie = readRequestCookie(request, SESSION_COOKIE);
    if (boundId?.startsWith(LEGACY_STATE_PREFIX)) {
      legacyUserId = boundId.slice(LEGACY_STATE_PREFIX.length);
      if (!(await legacySessionOwns(cookie, legacyUserId))) {
        return redirectWithCookies(request, oauthLandingPath("oauth_state"), []);
      }
    } else {
      const session = await resolveAccountSession(cookie, "route");
      accountStore = await resolveAccountStore("route");
      account = boundId && accountStore ? await accountStore.findById(boundId) : null;
      if (!boundId || !session || session.userId !== boundId || !account) {
        // Keep the email session: only the Instagram step failed.
        return redirectWithCookies(request, oauthLandingPath("oauth_state"), []);
      }
    }
  }
  // Signed-in sessions (email account, legacy reconnect) survive a failed
  // Instagram step; the legacy login path clears it (leftover seed `demo`).
  const failCookies = account || legacyUserId ? [] : abortCookies;

  const redirectUri = resolveRedirectUri(request, secrets);
  const exchanged = await exchangeCodeForTokens({
    code,
    secrets,
    redirectUri,
  });
  if (!exchanged.ok) {
    return redirectWithCookies(request, oauthLandingPath("oauth_exchange"), failCookies);
  }

  const client = createGraphClient({
    token: exchanged.tokens.accessToken,
    version: secrets.GRAPH_API_VERSION,
  });
  const me = await fetchMe(client);
  if (!me.ok) {
    return redirectWithCookies(request, oauthLandingPath("oauth_me"), failCookies);
  }
  if (
    isPersonalAccount(me.data.account_type) ||
    (me.data.account_type != null && !isProfessionalAccount(me.data.account_type))
  ) {
    return redirectWithCookies(request, oauthLandingPath("personal"), failCookies);
  }

  const igUserId = igUserIdFromMe(me.data) ?? exchanged.tokens.userId;
  if (!igUserId) {
    return redirectWithCookies(request, oauthLandingPath("oauth_me"), failCookies);
  }

  let existing = await readGraphSnapshotByIgUserId(igUserId, "route");
  let targetUserId = existing?.user.id;
  const refusedHandle = me.data.username ?? null;
  if (!account && existing?.user.parked_by) {
    // A kit parked under an email account only comes back through that account.
    logConnectRefusal("parked_needs_email_account", legacyUserId, igUserId);
    return redirectWithCookies(request, oauthLandingPath("oauth_account_taken", refusedHandle), failCookies);
  }
  if (legacyUserId && existing?.user.id !== legacyUserId) {
    // Reconnect only re-authorizes the same Instagram on the same kit.
    logConnectRefusal("legacy_session_mismatch", legacyUserId, igUserId);
    return redirectWithCookies(request, oauthLandingPath("oauth_account_connected", refusedHandle), failCookies);
  }
  if (account && accountStore) {
    const current = await readGraphSnapshot(account.id, "route");
    const target = await resolveConnectTarget({
      account,
      existingUser: existing?.user,
      current: current?.user,
      store: accountStore,
      incomingIgUserId: igUserId,
    });
    if (!target.ok) {
      logConnectRefusal(target.reason, account.id, igUserId);
      return redirectWithCookies(
        request,
        target.error === "persist" ? oauthLandingPath("persist") : oauthLandingPath(target.error, refusedHandle),
        failCookies,
      );
    }
    if (target.switch) {
      // Switch Instagram: park the disconnected kit, bring back a parked one.
      const { restoreUserId, claimUserId = null } = target.switch;
      if (!(await switchInstagram({ accountId: account.id, restoreUserId, claimUserId }, "route"))) {
        logConnectRefusal("switch_failed", account.id, igUserId);
        return redirectWithCookies(request, oauthLandingPath("persist"), failCookies);
      }
      existing = restoreUserId || claimUserId ? await readGraphSnapshotByIgUserId(igUserId, "route") : null;
    }
    targetUserId = target.userId;
  }
  const url = new URL(request.url);
  const updateHandle = url.searchParams.get("update_handle") === "1";
  const igUsername = me.data.username ?? igUserId;
  const taken = await listTakenHandles("route");
  const handle = liveOAuthHandle({
    existingHandle: existing?.user.handle,
    igUsername,
    updateHandle,
    taken,
  });

  const polled = await pollInsights({
    token: exchanged.tokens.accessToken,
    secrets,
    existing,
    handle,
    userId: targetUserId,
  });

  let baseSnapshot;
  if (polled.ok) {
    baseSnapshot = polled.snapshot;
  } else if (polled.reason === "personal") {
    return redirectWithCookies(request, oauthLandingPath("personal"), failCookies);
  } else {
    const fallback = snapshotFromMe({
      me: me.data,
      existing,
      handle,
      userId: targetUserId,
    });
    if (!fallback) {
      return redirectWithCookies(request, oauthLandingPath("oauth_poll"), failCookies);
    }
    console.warn("pitchkit.oauth_poll", polled.reason);
    baseSnapshot = fallback;
  }

  const tokenEncrypted = await encryptTokenIfPossible(exchanged.tokens.accessToken, secrets.TOKEN_KEY);
  const snapshot = {
    ...baseSnapshot,
    user: {
      ...baseSnapshot.user,
      handle,
      // Email-account connects saw the v2 disclosure (email + history).
      disclosure_version: account ? 2 : baseSnapshot.user.disclosure_version,
      token_encrypted: tokenEncrypted,
      token_expires_at: exchanged.tokens.expiresAt,
    },
  };
  const persisted = await writeGraphSnapshot(snapshot, "route");
  if (persisted && accountStore && account) {
    // The connection row; users keeps its token columns until the poll moves over.
    const connected = await accountStore.upsertConnection({
      userId: snapshot.user.id,
      platform: "instagram",
      platformUserId: snapshot.user.ig_user_id,
      handle: snapshot.user.handle,
      tokenEncrypted,
      tokenExpiresAt: exchanged.tokens.expiresAt,
      connectedAt: new Date().toISOString(),
    });
    if (!connected) {
      // No token or email in the log. The cron skips creators without a connection row.
      console.warn("pitchkit.connection_write_failed");
    }
  }
  const after = await sessionCookieAfterPersist({
    persisted,
    handle: snapshot.user.handle,
    userId: snapshot.user.id,
    secure,
  });
  if (!after.ok) {
    return redirectWithCookies(request, oauthLandingPath("persist"), failCookies);
  }
  return redirectWithCookies(request, "/insights", oauthSuccessSetCookies(after.cookie));
}
