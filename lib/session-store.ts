/**
 * Server-side Pitchkit sessions. The `pitchkit_session` cookie holds a random
 * opaque token (32 bytes, base64url). KV `HIDDEN_KIT` stores
 * `session:<sha256(token)>` → `{ handle, userId }` with a 30-day TTL, so a
 * leaked KV listing cannot be replayed as a cookie. Legacy cookies that held
 * an Instagram username fail the token shape check and never resolve.
 *
 * `session-index:<userId>` lists that owner's hashed session keys (never raw
 * tokens) so disconnect / Meta data deletion can revoke every live session.
 */

import { readHiddenKitBinding, type HiddenKitAccess } from "./hidden-kit-kv";

export const SESSION_TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type SessionRecord = {
  handle: string;
  userId: string;
  createdAt: string;
};

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function newSessionToken(): string {
  const bytes = new Uint8Array(SESSION_TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export function isSessionTokenShape(value: string | null | undefined): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export const SESSION_INDEX_PREFIX = "session-index:";

/** Change email's pending change for an account (`lib/email-change.ts`); Delete account erases it. */
export function pendingEmailChangeKey(accountId: string): string {
  return `email-change:${accountId}`;
}

export function sessionIndexKey(userId: string): string {
  return `${SESSION_INDEX_PREFIX}${userId}`;
}

function parseIndex(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((key): key is string => typeof key === "string" && key.startsWith("session:"))
      : [];
  } catch {
    return [];
  }
}

export async function sessionKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `session:${hex}`;
}

function parseRecord(raw: string | null): SessionRecord | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SessionRecord>;
    if (typeof parsed.handle !== "string" || typeof parsed.userId !== "string") {
      return null;
    }
    return {
      handle: parsed.handle,
      userId: parsed.userId,
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
    };
  } catch {
    return null;
  }
}

/** New session in KV. Null when the binding is missing or the write fails (fail closed). */
export async function createServerSession(
  input: { handle: string; userId: string },
  ttlSeconds: number,
  access: HiddenKitAccess = "route",
): Promise<string | null> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return null;
  }
  const token = newSessionToken();
  const record: SessionRecord = {
    handle: input.handle,
    userId: input.userId,
    createdAt: new Date().toISOString(),
  };
  try {
    const key = await sessionKey(token);
    await ns.put(key, JSON.stringify(record), { expirationTtl: ttlSeconds });
    const indexKey = sessionIndexKey(input.userId);
    const index = parseIndex(await ns.get(indexKey)).filter((existing) => existing !== key);
    index.push(key);
    // Cap so a chatty owner cannot grow the index without bound; TTL matches sessions.
    await ns.put(indexKey, JSON.stringify(index.slice(-50)), { expirationTtl: ttlSeconds });
    return token;
  } catch {
    return null;
  }
}

export async function readServerSession(
  token: string | null | undefined,
  access: HiddenKitAccess = "page",
): Promise<SessionRecord | null> {
  if (!isSessionTokenShape(token)) {
    return null;
  }
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return null;
  }
  try {
    return parseRecord(await ns.get(await sessionKey(token)));
  } catch {
    return null;
  }
}

/**
 * True only when this cookie value can never resolve: it isn't a session token, or KV answered and
 * holds no session for it. A missing KV binding or a KV error is "unknown" and returns false, so a
 * valid session is never treated as dead because of a blip.
 */
export async function isDeadSessionToken(
  token: string | null | undefined,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  if (!isSessionTokenShape(token)) {
    return true;
  }
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return false;
  }
  try {
    return (await ns.get(await sessionKey(token))) == null;
  } catch {
    return false;
  }
}

export async function deleteServerSession(
  token: string | null | undefined,
  access: HiddenKitAccess = "route",
): Promise<void> {
  if (!isSessionTokenShape(token)) {
    return;
  }
  const ns = await readHiddenKitBinding(access);
  if (!ns?.delete) {
    return;
  }
  try {
    await ns.delete(await sessionKey(token));
  } catch {
    // Best effort; the TTL still expires it.
  }
}

/**
 * Revoke every indexed session for `userId` and drop the index. Idempotent.
 * Returns false only when the binding is missing or a delete throws.
 */
export async function deleteAllServerSessionsForUser(
  userId: string,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return false;
  }
  const indexKey = sessionIndexKey(userId);
  try {
    const keys = parseIndex(await ns.get(indexKey));
    for (const key of [...keys, indexKey]) {
      if (ns.delete) {
        await ns.delete(key);
      } else {
        await ns.put(key, "");
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Change email: end every other session of `userId`, keep the one behind `keepToken`. The index then
 * lists only the kept session. False when the binding is missing or a delete throws.
 */
export async function deleteOtherServerSessionsForUser(
  userId: string,
  keepToken: string,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  const ns = await readHiddenKitBinding(access);
  if (!ns || !isSessionTokenShape(keepToken)) {
    return false;
  }
  const indexKey = sessionIndexKey(userId);
  try {
    const keep = await sessionKey(keepToken);
    const keys = parseIndex(await ns.get(indexKey));
    for (const key of keys) {
      if (key === keep) continue;
      if (ns.delete) {
        await ns.delete(key);
      } else {
        await ns.put(key, "");
      }
    }
    await ns.put(indexKey, JSON.stringify(keys.includes(keep) ? [keep] : []), {
      expirationTtl: 60 * 60 * 24 * 30,
    });
    return true;
  } catch {
    return false;
  }
}
