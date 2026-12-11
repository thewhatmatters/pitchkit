/**
 * Instagram as a connection on an email-signed-in account (M1). OAuth `state`
 * is bound server-side to the account that started it: KV
 * `oauth-state:<sha256(state)>` → account id, 10-minute TTL, single use. The
 * finish only lands on that account, and only while the same account is
 * signed in.
 */

import type { Account, AccountStore } from "./account-store";
import { readHiddenKitBinding, type HiddenKitAccess } from "./hidden-kit-kv";
import { resolveAccountSession, resolveSession } from "./session";
import type { User } from "./schema";

export const OAUTH_STATE_KV_PREFIX = "oauth-state:";
export const OAUTH_STATE_TTL = 60 * 10;
/**
 * A pre-M1 Instagram-login kit session (no email yet) reconnecting the same
 * Instagram once email sign-in is on: state binds to `legacy:<userId>`.
 */
export const LEGACY_STATE_PREFIX = "legacy:";

async function stateKey(state: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${OAUTH_STATE_KV_PREFIX}${hex}`;
}

/**
 * Who an Instagram connect may land on: the signed-in email account, or a
 * pre-M1 kit session (Instagram login, no email yet) reconnecting its own
 * Instagram. Null → sign in with email first.
 */
export async function oauthStateOwner(sessionCookie: string | null): Promise<string | null> {
  const account = await resolveAccountSession(sessionCookie, "route");
  if (account) return account.userId;
  const legacy = await resolveSession(sessionCookie, "route");
  return legacy ? `${LEGACY_STATE_PREFIX}${legacy.userId}` : null;
}

/** Before the OAuth exchange: the legacy state's kit session is still this browser's. */
export async function legacySessionOwns(sessionCookie: string | null, userId: string): Promise<boolean> {
  const legacy = await resolveSession(sessionCookie, "route");
  return legacy != null && legacy.userId === userId;
}

export async function bindOAuthState(
  state: string,
  accountId: string,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) return false;
  try {
    await ns.put(await stateKey(state), accountId, { expirationTtl: OAUTH_STATE_TTL });
    return true;
  } catch {
    return false;
  }
}

/** Read and delete. Null when missing, expired, or already used. */
export async function consumeOAuthState(
  state: string | null | undefined,
  access: HiddenKitAccess = "route",
): Promise<string | null> {
  if (!state) return null;
  const ns = await readHiddenKitBinding(access);
  if (!ns) return null;
  try {
    const key = await stateKey(state);
    const accountId = await ns.get(key);
    if (ns.delete) await ns.delete(key);
    else await ns.put(key, "");
    return accountId && accountId.length > 0 ? accountId : null;
  } catch {
    return null;
  }
}

export type ConnectTarget =
  | { ok: true; userId: string }
  | { ok: false; error: "oauth_account" };

/**
 * Which `users.id` the Instagram snapshot lands on.
 * - New Instagram account → the signed-in account's row.
 * - Already on this account (reconnect) → same row.
 * - On a pre-M1 Instagram-login row with no email → adopt it (email moves
 *   onto that row, the empty fresh row goes), so the kit URL and history stay.
 * - On another email account → refuse.
 * - This account already has a different Instagram → refuse.
 */
export async function resolveConnectTarget(input: {
  account: Account;
  existingUser: Pick<User, "id"> | null | undefined;
  store: AccountStore;
  /** Instagram user id coming back from this OAuth. */
  incomingIgUserId: string;
}): Promise<ConnectTarget> {
  const { account, existingUser, store } = input;
  // One Instagram per account: a different one would swap the frozen kit URL
  // and mix two accounts' history under one user id. Refuse.
  if (account.igUserId && account.igUserId !== input.incomingIgUserId) {
    return { ok: false, error: "oauth_account" };
  }
  if (!existingUser || existingUser.id === account.id) {
    return { ok: true, userId: account.id };
  }
  const owner = await store.findById(existingUser.id);
  if (owner?.authUserId) {
    return { ok: false, error: "oauth_account" };
  }
  if (account.igUserId) {
    // This account already has a different Instagram; one per platform.
    return { ok: false, error: "oauth_account" };
  }
  return (await store.adoptLegacyUser(account.id, existingUser.id))
    ? { ok: true, userId: existingUser.id }
    : { ok: false, error: "oauth_account" };
}
