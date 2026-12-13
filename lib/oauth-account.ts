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
  | {
      ok: true;
      userId: string;
      /**
       * Switch Instagram: park the account's current (disconnected) Instagram
       * and/or restore one of its parked kits (`switchInstagram`) before the
       * snapshot lands. Absent = no move.
       */
      switch?: { restoreUserId: string | null; claimUserId?: string | null };
    }
  | { ok: false; error: ConnectRefusalCode | "persist"; reason: ConnectRefusal };

/**
 * The landing code a refusal shows (each has its own copy):
 * - `oauth_account_taken`: that Instagram is on (or parked by) another Pitchkit account (`/signin`).
 * - `oauth_account_connected`: a different Instagram is still connected to this account (`/settings`).
 * Neither ever names or describes the other account.
 */
export type ConnectRefusalCode = "oauth_account_taken" | "oauth_account_connected";

/** Which refusal fired (logged as `pitchkit.connect_refused`; never shown). */
export type ConnectRefusal =
  | "still_connected"
  | "parked_by_other_account"
  | "owned_by_other_account"
  | "legacy_while_connected"
  | "legacy_adopt_failed";

/** Logged reason → what the person is told. A failed legacy adopt is a write failure (`persist`). */
const REFUSAL_LANDING: Record<ConnectRefusal, ConnectRefusalCode | "persist"> = {
  still_connected: "oauth_account_connected",
  parked_by_other_account: "oauth_account_taken",
  owned_by_other_account: "oauth_account_taken",
  legacy_while_connected: "oauth_account_taken",
  legacy_adopt_failed: "persist",
};

function refuse(reason: ConnectRefusal): ConnectTarget {
  return { ok: false, error: REFUSAL_LANDING[reason], reason };
}

/** One Workers log line per refused connect: stable reason, ids only (no token, no email). */
export function logConnectRefusal(reason: string, accountId: string | null, igUserId: string | null): void {
  console.warn("pitchkit.connect_refused", JSON.stringify({ reason, account_id: accountId, ig_user_id: igUserId }));
}

/**
 * One Workers log line per connect cancelled on Instagram's permission page. Info, not a warning: the
 * person chose not to connect. `landing` is where they were sent; ids only.
 */
export function logConnectCancelled(landing: "settings" | "signin", accountId: string | null): void {
  console.info("pitchkit.connect_cancelled", JSON.stringify({ landing, account_id: accountId }));
}

/**
 * Which `users.id` the Instagram snapshot lands on.
 * - New Instagram account → the signed-in account's row.
 * - Already on this account (reconnect) → same row.
 * - A different Instagram while the account's Instagram is still connected →
 *   refuse (one kit at a time).
 * - A different Instagram after Disconnect Instagram → switch: the old kit is
 *   parked (kept, hidden, not polled); a parked kit of this account comes back.
 * - On a pre-M1 Instagram-login row with no email → adopt it (email moves
 *   onto that row, the empty fresh row goes), so the kit URL and history stay —
 *   while this account has no Instagram of its own. When this account's own
 *   Instagram is disconnected, it is a switch instead: park ours, claim that
 *   row's kit onto the account, drop the no-login row (`claimUserId`). This
 *   covers the leftover seed-id row (`DEMO_USER_ID`) an early live connect wrote.
 * - On another email account (its kit or one it parked) → refuse.
 */
export async function resolveConnectTarget(input: {
  account: Account;
  /** Kit row found by the incoming Instagram user id. */
  existingUser: Pick<User, "id" | "parked_by"> | null | undefined;
  /** The kit currently on this account (`readGraphSnapshot(account.id)`), if any. */
  current?: Pick<User, "ig_user_id" | "disconnected_at"> | null;
  store: AccountStore;
  /** Instagram user id coming back from this OAuth. */
  incomingIgUserId: string;
}): Promise<ConnectTarget> {
  const { account, existingUser, store, current } = input;
  const currentIg = current?.ig_user_id ?? account.igUserId;
  const currentConnected = current ? current.disconnected_at == null : account.disconnectedAt == null;
  const switching = currentIg != null && currentIg !== input.incomingIgUserId;
  // One kit at a time: a different Instagram only after Disconnect Instagram.
  if (switching && currentConnected) {
    return refuse("still_connected");
  }
  if (!existingUser || existingUser.id === account.id) {
    return switching ? { ok: true, userId: account.id, switch: { restoreUserId: null } } : { ok: true, userId: account.id };
  }
  if (existingUser.parked_by) {
    // A kit this account parked comes back; one parked by another account never moves.
    return existingUser.parked_by === account.id
      ? { ok: true, userId: account.id, switch: { restoreUserId: existingUser.id } }
      : refuse("parked_by_other_account");
  }
  const owner = await store.findById(existingUser.id);
  if (owner?.authUserId) {
    return refuse("owned_by_other_account");
  }
  if (currentIg) {
    // No-login row holding this Instagram while ours is disconnected: switch onto it.
    return switching
      ? { ok: true, userId: account.id, switch: { restoreUserId: null, claimUserId: existingUser.id } }
      : refuse("legacy_while_connected");
  }
  return (await store.adoptLegacyUser(account.id, existingUser.id))
    ? { ok: true, userId: existingUser.id }
    : refuse("legacy_adopt_failed");
}
