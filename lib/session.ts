import { hasLiveAuthSecrets, readSecrets } from "./env";
import { eraseCreatorData } from "./creator-erase";
import { persistOwnerDisconnect, readGraphSnapshotByHandle } from "./graph-store";
import type { HiddenKitAccess } from "./hidden-kit-kv";
import { resolveAccountStore } from "./account-store";
import { isCrossSiteRequest } from "./request-guard";
import { DEMO_HANDLE, DEMO_USER_ID, seedUsers } from "./seed";
import { createServerSession, deleteServerSession, readServerSession } from "./session-store";

/**
 * Pitchkit session cookie — our login, not an Instagram token. The value is a
 * random opaque token; the handle lives server-side in KV (`session-store.ts`).
 */
export const SESSION_COOKIE = "pitchkit_session";

/** httpOnly hide overlay — owner reload mirror. SQL writes `media.hidden_from_kit_at` when Hyperdrive is bound. */
export const HIDDEN_COOKIE = "pitchkit_hidden";

/**
 * Stub and future live Instagram Login share this path. FE posts here; cookie write stays here.
 * WHA-313: live reconnect may offer optional kit URL update when IG username ≠ users.handle.
 * Stub Connect stays seed `demo` — no rename UI.
 */
export const AUTH_CONNECT_PATH = "/auth/instagram";

/** FE posts here; cookie clear stays here. */
export const AUTH_SIGNOUT_PATH = "/auth/sign-out";

/** Delete account (real erase, `confirm=delete`). The name predates Disconnect Instagram. */
export const AUTH_DISCONNECT_PATH = "/auth/disconnect";

/**
 * Disconnect Instagram, keep the account: token dropped, polling stops, the kit
 * 404s, history and the email session stay. Reconnecting the same Instagram resumes.
 */
export const AUTH_INSTAGRAM_DISCONNECT_PATH = "/auth/instagram/disconnect";

/** After-state flag: the Connect screen shows the "Instagram disconnected" Notice once. */
export const DISCONNECTED_PARAM = "disconnected";

/** The sign-in screen (every email step, errors, Connect Instagram). `/` forwards here until a landing page exists. */
export const SIGN_IN_PATH = "/signin";
export const DISCONNECTED_PATH = `${SIGN_IN_PATH}?${DISCONNECTED_PARAM}=1`;

/** `/` → `/signin` keeping the query, so old links and emails (`/?error=…`, `/?step=…`, `/?deleted=1`) still land. */
export function signInForwardPath(params: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, v);
  }
  const qs = query.toString();
  return qs ? `${SIGN_IN_PATH}?${qs}` : SIGN_IN_PATH;
}

/** Form field the delete confirm step sets. Without it, POST deletes nothing. */
export const DELETE_CONFIRM_FIELD = "confirm";
export const DELETE_CONFIRM_VALUE = "delete";

async function hasDeleteConfirm(request: Request): Promise<boolean> {
  try {
    const form = await request.formData();
    return form.get(DELETE_CONFIRM_FIELD) === DELETE_CONFIRM_VALUE;
  } catch {
    return false;
  }
}

export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export type Session = {
  handle: string;
  userId: string;
};

export function isHttpsRequest(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

export function sessionCookieSetOptions(secure: boolean) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    path: "/",
    secure,
    maxAge: SESSION_MAX_AGE,
  };
}

export function sessionCookieClearOptions(secure: boolean) {
  return {
    ...sessionCookieSetOptions(secure),
    maxAge: 0,
  };
}

function serializeCookie(name: string, value: string, secure: boolean, maxAge: number): string {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function serializeSessionCookie(
  name: string,
  value: string,
  secure: boolean,
  maxAge: number,
): string {
  return serializeCookie(name, value, secure, maxAge);
}

/**
 * Creates a server-side session for `handle` and returns its `Set-Cookie`.
 * Null when KV is unavailable — callers must fail closed (no signed-in cookie).
 */
export async function createSessionCookie(
  input: { handle: string; userId: string },
  secure: boolean,
  access: HiddenKitAccess = "route",
): Promise<string | null> {
  const token = await createServerSession(input, SESSION_MAX_AGE, access);
  if (!token) {
    return null;
  }
  return serializeCookie(SESSION_COOKIE, token, secure, SESSION_MAX_AGE);
}

export function sessionClearCookieHeader(secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, "", secure, 0);
}

export function hiddenCookieClearHeader(secure: boolean): string {
  return serializeCookie(HIDDEN_COOKIE, "", secure, 0);
}

/** Read one cookie from a Request `Cookie` header. */
export function readRequestCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return rest.join("=");
    }
  }
  return null;
}

/** Seed row for a handle (stub path only). Not a cookie parser. */
export function parseSessionValue(value: string | undefined | null): Session | null {
  if (!value) {
    return null;
  }

  const user = seedUsers.find((row) => row.handle === value);
  if (!user || user.disconnected_at) {
    return null;
  }

  return { handle: user.handle, userId: user.id };
}

/**
 * Cookie token → KV session record → owner still connected.
 * Username-only (legacy) or forged cookies have no KV record and resolve null.
 */
export async function resolveSession(
  value: string | undefined | null,
  access: HiddenKitAccess = "page",
): Promise<Session | null> {
  const record = await readServerSession(value, access);
  if (!record) {
    return null;
  }
  if (record.handle === "") {
    // Email-signed-in account (M1). It owns a kit once Instagram is connected.
    return resolveAccountKit(record.userId, access);
  }
  const seed = parseSessionValue(record.handle);
  if (seed) {
    if (seed.userId !== record.userId) {
      return null;
    }
    const secrets = await readSecrets(access);
    // Live Instagram Login is configured — leftover seed `demo` is not signed in.
    // Public `/k/demo` stays; this gate is the owner cookie only.
    if (!hasLiveAuthSecrets(secrets)) {
      return seed;
    }
    return null;
  }
  const snapshot = await readGraphSnapshotByHandle(record.handle, access);
  if (!snapshot || snapshot.user.disconnected_at || snapshot.user.id !== record.userId) {
    // Switch Instagram moved this email account to another handle; a session
    // minted for the old one follows the account (never a legacy row).
    if (snapshot && snapshot.user.id !== record.userId) {
      const account = await resolveAccountRecord(record.userId, access);
      if (account?.authUserId) return resolveAccountKit(record.userId, access);
    }
    return null;
  }
  return { handle: snapshot.user.handle, userId: snapshot.user.id };
}

/**
 * `/kit-preview` only: the owner behind this cookie and their kit's handle, connected or not. Same KV
 * session record as `resolveSession`; the snapshot must belong to the session's user. Unlike
 * `resolveSession`, a disconnected kit still resolves (`offline: true`) so the owner's frame can show
 * what brands saw before the disconnect. Never use this to gate anything but that owner-only page.
 */
export async function resolvePreviewOwner(
  value: string | undefined | null,
  access: HiddenKitAccess = "page",
): Promise<PreviewOwner | null> {
  const live = await resolveSession(value, access);
  if (live) return { ...live, offline: false };
  const record = await readServerSession(value, access);
  if (!record) return null;
  // Seed `demo` is never disconnected; a leftover seed record under live secrets stays signed out.
  if (seedUsers.some((row) => row.handle === record.handle)) return null;
  const handle = record.handle === "" ? ((await resolveAccountRecord(record.userId, access))?.handle ?? null) : record.handle;
  if (!handle) return null;
  const snapshot = await readGraphSnapshotByHandle(handle, access);
  return previewOwnerFromSnapshot(record.userId, snapshot?.user ?? null);
}

export type PreviewOwner = Session & { offline: boolean };

/** Pure: the snapshot's user must be the session's user; disconnected → offline. */
export function previewOwnerFromSnapshot(
  sessionUserId: string,
  user: { id: string; handle: string; disconnected_at?: string | null } | null,
): PreviewOwner | null {
  if (!user || user.id !== sessionUserId) return null;
  return { handle: user.handle, userId: user.id, offline: user.disconnected_at != null };
}

async function resolveAccountKit(userId: string, access: HiddenKitAccess): Promise<Session | null> {
  const account = await resolveAccountRecord(userId, access);
  if (!account?.handle) {
    return null;
  }
  const snapshot = await readGraphSnapshotByHandle(account.handle, access);
  if (!snapshot || snapshot.user.disconnected_at || snapshot.user.id !== userId) {
    return null;
  }
  return { handle: snapshot.user.handle, userId: snapshot.user.id };
}

async function resolveAccountRecord(userId: string, access: HiddenKitAccess) {
  try {
    const store = await resolveAccountStore(access);
    return store ? await store.findById(userId) : null;
  } catch {
    return null;
  }
}

export type AccountSession = {
  userId: string;
  email: string | null;
  /** Supabase Auth user id (always set: legacy Instagram-only rows don't resolve here). */
  authUserId?: string;
  /** Null until Instagram is connected. */
  handle: string | null;
  /** Set after Disconnect Instagram (history kept): the Connect screen shows its returning variant. */
  disconnectedAt?: string | null;
};

/**
 * Signed in by email, with or without an Instagram connection. Landing uses
 * this to show Connect Instagram to a signed-in creator without a kit yet;
 * `/auth/instagram` uses it to bind OAuth `state` to the account.
 */
export async function resolveAccountSession(
  value: string | undefined | null,
  access: HiddenKitAccess = "page",
): Promise<AccountSession | null> {
  const record = await readServerSession(value, access);
  if (!record) {
    return null;
  }
  const account = await resolveAccountRecord(record.userId, access);
  if (!account || account.authUserId == null) {
    return null;
  }
  return {
    userId: account.id,
    email: account.email,
    authUserId: account.authUserId,
    handle: account.handle,
    disconnectedAt: account.disconnectedAt,
  };
}

/** `/insights` without a valid Pitchkit session goes home. */
export function insightsGate(session: Session | null): session is Session {
  return session != null;
}

/** True when the Pitchkit session cookie owns this handle. */
export function sessionOwnsHandle(session: Session | null, handle: string): boolean {
  return session != null && session.handle === handle;
}

/** 303 so a POST connect/sign-out follows as GET. */
export function sessionRedirect(request: Request, path: string, setCookie: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL(path, request.url).toString(),
      "Set-Cookie": setCookie,
      "Cache-Control": "no-store",
    },
  });
}

/** Seed `demo` only. WHA-313 optional "Update kit URL to @{new}" waits on live OAuth. */
export async function stubConnect(request: Request): Promise<Response> {
  const cookie = await createSessionCookie(
    { handle: DEMO_HANDLE, userId: DEMO_USER_ID },
    isHttpsRequest(request),
  );
  if (!cookie) {
    return sessionRedirect(request, "/signin?error=persist", sessionClearCookieHeader(isHttpsRequest(request)));
  }
  return sessionRedirect(request, "/insights", cookie);
}

function signOutResponse(request: Request, path = SIGN_IN_PATH): Response {
  const secure = isHttpsRequest(request);
  const headers = new Headers({
    Location: new URL(path, request.url).toString(),
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", sessionClearCookieHeader(secure));
  headers.append("Set-Cookie", hiddenCookieClearHeader(secure));
  return new Response(null, { status: 303, headers });
}

/** Sign out = delete the server-side session + clear cookies (kit stays public). */
export async function stubSignOut(request: Request): Promise<Response> {
  await deleteServerSession(readRequestCookie(request, SESSION_COOKIE), "route");
  return signOutResponse(request);
}

/**
 * Delete account (route `/auth/disconnect`) = real data delete for the signed-in owner (`lib/creator-erase.ts`):
 * SQL `users` + `media`, every KV key for the creator (`graph:*`, `hidden:`,
 * all indexed `session:` records), then both cookies clear. The kit URL 404s.
 * Idempotent; reconnecting starts from an empty kit.
 */
export async function disconnectOwner(request: Request): Promise<Response> {
  // Delete is a POST with an explicit confirm field (set by the AlertDialog /
  // checkbox confirm step). A GET (link prefetch, crawler) never deletes.
  if (request.method !== "POST" || !(await hasDeleteConfirm(request))) {
    return new Response(null, {
      status: 303,
      headers: { Location: new URL("/settings#danger-zone", request.url).toString(), "Cache-Control": "no-store" },
    });
  }
  if (isCrossSiteRequest(request)) {
    // A foreign page cannot delete a signed-in creator's account.
    return signOutResponse(request, SIGN_IN_PATH);
  }
  const value = readRequestCookie(request, SESSION_COOKIE);
  const session = await resolveSession(value, "route");
  if (session) {
    await eraseCreatorData({ userId: session.userId, handle: session.handle }, "route");
  } else {
    // Email-only account (no Instagram yet): still deletable.
    const account = await resolveAccountSession(value, "route");
    if (account) {
      await eraseCreatorData({ userId: account.userId, handle: account.handle }, "route");
    }
  }
  await deleteServerSession(value, "route");
  return signOutResponse(request, "/signin?deleted=1");
}

function wantsJson(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("application/json");
}

function disconnectReply(request: Request, ok: boolean, location: string, status = ok ? 200 : 500): Response {
  if (wantsJson(request)) {
    return Response.json({ ok, location }, { status, headers: { "Cache-Control": "no-store" } });
  }
  return new Response(null, {
    status: 303,
    headers: { Location: new URL(location, request.url).toString(), "Cache-Control": "no-store" },
  });
}

/**
 * Disconnect Instagram (`POST /auth/instagram/disconnect`), keep the account.
 * Stamps `disconnected_at` and drops the stored token in SQL and the KV snapshot
 * (`persistOwnerDisconnect`): the hourly cron and the Insights-load poll skip
 * the creator, and `/k/[handle]` 404s. Media, history, kit profile, rates,
 * pitches and the session stay. No Meta revoke call: Instagram API with
 * Instagram Login documents no permissions-revoke endpoint (PLAN.md).
 * Same-origin POST only; GET never disconnects. `Accept: application/json` gets
 * `{ ok, location }` (the confirm dialog), a form POST gets a 303.
 */
export async function disconnectInstagram(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, {
      status: 303,
      headers: { Location: new URL("/settings", request.url).toString(), "Cache-Control": "no-store" },
    });
  }
  if (isCrossSiteRequest(request)) {
    return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const session = await resolveSession(readRequestCookie(request, SESSION_COOKIE), "route");
  if (!session) {
    // Already disconnected, email-only, or signed out: nothing to disconnect.
    return disconnectReply(request, true, SIGN_IN_PATH);
  }
  if (session.handle === DEMO_HANDLE) {
    // Seed demo is the public sample, not a connection we can drop.
    return disconnectReply(request, false, "/settings?error=disconnect", 409);
  }
  const ok = await persistOwnerDisconnect(session, "route");
  return ok
    ? disconnectReply(request, true, DISCONNECTED_PATH)
    : disconnectReply(request, false, "/settings?error=disconnect");
}
