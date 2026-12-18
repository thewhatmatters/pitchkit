/**
 * Real data delete for one creator. Used by owner Disconnect / Delete account
 * (`/auth/disconnect`) and Meta's data deletion callback
 * (`POST /api/meta/data-deletion`).
 *
 * Every write path that stores creator data, and where it lives:
 * - Profile, tokens, posts + metrics (incl. per-post Insights), hidden posts:
 *   SQL `users` / `media` (`media.hidden_from_kit_at`) when Hyperdrive owns the user.
 * - M1 tables, each deleted explicitly by `SqlStore.deleteUser` (and all
 *   `ON DELETE CASCADE` from `users.id`): `connections`, `kit_profile`,
 *   `account_daily`, `account_monthly`, `account_audience`, `pitches`,
 *   `pitch_views` — see `CREATOR_TABLES` in `sql-store.ts`.
 * - Same, KV fallback: `graph:id:<userId>` snapshot (user + media + reach_series
 *   + audience + intro + past_brands + theme), `graph:handle:<handle>`,
 *   `graph:ig:<igUserId>` (`lib/graph-store.ts` `putSnapshot`).
 * - Account Insights (reach_series), audience breakdowns, intro, past brands,
 *   theme when SQL owns the rows: `graph:payload:<userId>`.
 * - Hidden-post overlay: `hidden:<userId>` (`lib/hidden-kit-kv.ts`).
 * - A pending Change email: `email-change:<userId>` (`lib/email-change.ts`, 10-minute TTL).
 * - Instagram app-scoped ID (Meta callbacks): SQL `users.ig_app_scoped_id`
 *   (db/023, goes with the row) and the KV aliases `graph:igapp:<appScopedId>` /
 *   `graph:igapp-of:<igUserId>`.
 * - Parked Instagram kits (Switch Instagram): every row with
 *   `users.parked_by = <userId>` (db/020) and every id in KV
 *   `graph:parked:<userId>` is erased exactly like the current kit (all of the
 *   above under its own id), then the index key goes.
 * - Sessions: `session:<sha256(token)>` via `session-index:<userId>`
 *   (`lib/session-store.ts`). Cookies (`pitchkit_session`, `pitchkit_hidden`)
 *   are cleared by the route.
 * - Email sign-in: our `users` row (email, auth_user_id) goes with the SQL
 *   delete; the Supabase Auth user is deleted through the admin API when
 *   SUPABASE_SERVICE_ROLE_KEY is set.
 * R2: no creator objects are written yet (`r2_key` holds Instagram CDN URLs),
 * so there is no bucket prefix to purge. Add it here when R2 copies land.
 *
 * Idempotent: erasing an already-erased (or unknown) creator succeeds.
 */

import {
  GRAPH_HANDLE_PREFIX,
  GRAPH_IG_PREFIX,
  igAppKey,
  igAppOfKey,
  readGraphSnapshotByIgAppScopedId,
  GRAPH_PARKED_PREFIX,
  GRAPH_PAYLOAD_PREFIX,
  GRAPH_USER_PREFIX,
  readGraphSnapshot,
  readParkedUserIds,
  readGraphSnapshotByHandle,
  readGraphSnapshotByIgUserId,
} from "./graph-store";
import { hiddenKitKey, readHiddenKitBinding, type HiddenKitAccess, type HiddenKitNamespace } from "./hidden-kit-kv";
import { deleteAllServerSessionsForUser, pendingEmailChangeKey } from "./session-store";
import { resolveAccountStore } from "./account-store";
import { readSecrets } from "./env";
import { resolveSqlStore } from "./sql-store";
import { deleteAuthUser, type FetchLike } from "./supabase-auth";

let authFetchForTests: FetchLike | undefined;
export function setEraseAuthFetchForTests(impl: FetchLike | undefined): void {
  authFetchForTests = impl;
}

/**
 * Supabase Auth users for these accounts (email sign-in). Deleted after our
 * rows when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set; without the key
 * the auth user stays (ok stays true — nothing of ours remains).
 */
async function authUserIds(userIds: Set<string>, access: HiddenKitAccess): Promise<string[]> {
  try {
    const store = await resolveAccountStore(access);
    if (!store) return [];
    const ids: string[] = [];
    for (const userId of userIds) {
      const account = await store.findById(userId);
      if (account?.authUserId) ids.push(account.authUserId);
    }
    return ids;
  } catch {
    return [];
  }
}

async function deleteAuthUsers(ids: string[], access: HiddenKitAccess): Promise<boolean> {
  if (ids.length === 0) return true;
  const secrets = await readSecrets(access);
  if (!secrets.SUPABASE_URL || !secrets.SUPABASE_SERVICE_ROLE_KEY) return true;
  let ok = true;
  for (const id of ids) {
    const done = await deleteAuthUser(
      { url: secrets.SUPABASE_URL, serviceRoleKey: secrets.SUPABASE_SERVICE_ROLE_KEY },
      id,
      authFetchForTests,
    );
    if (!done) ok = false;
  }
  return ok;
}

export type EraseTarget = {
  userId?: string | null;
  handle?: string | null;
  igUserId?: string | null;
  /** Instagram app-scoped user ID (`/me` `id`), as Meta's callbacks may send it. */
  igAppScopedId?: string | null;
};

export type EraseResult = {
  ok: boolean;
  /** True when we found stored data for this creator before erasing. */
  found: boolean;
};

async function removeKey(ns: HiddenKitNamespace, key: string): Promise<void> {
  if (ns.delete) {
    await ns.delete(key);
    return;
  }
  // Binding without delete: overwrite with empty. Every parser treats "" as missing.
  await ns.put(key, "");
}

async function resolveIdentity(
  target: EraseTarget,
  access: HiddenKitAccess,
): Promise<{ userIds: Set<string>; handles: Set<string>; igUserIds: Set<string>; appIds: Set<string> }> {
  const userIds = new Set<string>();
  const handles = new Set<string>();
  const igUserIds = new Set<string>();
  if (target.userId) userIds.add(target.userId);
  if (target.handle) handles.add(target.handle);
  if (target.igUserId) igUserIds.add(target.igUserId);
  const appIds = new Set<string>();

  const snapshots = await Promise.all([
    target.userId ? readGraphSnapshot(target.userId, access) : null,
    target.handle ? readGraphSnapshotByHandle(target.handle, access) : null,
    target.igUserId ? readGraphSnapshotByIgUserId(target.igUserId, access) : null,
    target.igAppScopedId ? readGraphSnapshotByIgAppScopedId(target.igAppScopedId, access) : null,
  ]);
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    userIds.add(snapshot.user.id);
    handles.add(snapshot.user.handle);
    igUserIds.add(snapshot.user.ig_user_id);
    if (snapshot.user.ig_app_scoped_id) appIds.add(snapshot.user.ig_app_scoped_id);
  }

  // Instagram kits this account parked (Switch Instagram) go with it.
  for (const accountId of [...userIds]) {
    for (const parkedId of await readParkedUserIds(accountId, access)) {
      userIds.add(parkedId);
      const parked = await readGraphSnapshot(parkedId, access);
      if (parked) {
        handles.add(parked.user.handle);
        igUserIds.add(parked.user.ig_user_id);
        if (parked.user.ig_app_scoped_id) appIds.add(parked.user.ig_app_scoped_id);
      }
    }
  }

  // KV pointers can outlive a snapshot (e.g. a half-written persist).
  const ns = await readHiddenKitBinding(access);
  if (ns) {
    for (const handle of handles) {
      const id = await ns.get(`${GRAPH_HANDLE_PREFIX}${handle}`);
      if (id) userIds.add(id);
    }
    for (const ig of igUserIds) {
      const id = await ns.get(`${GRAPH_IG_PREFIX}${ig}`);
      if (id) userIds.add(id);
      const app = await ns.get(igAppOfKey(ig));
      if (app) appIds.add(app);
    }
  }
  return { userIds, handles, igUserIds, appIds };
}

export async function eraseCreatorData(
  target: EraseTarget,
  access: HiddenKitAccess = "route",
): Promise<EraseResult> {
  const { userIds, handles, igUserIds, appIds } = await resolveIdentity(target, access);
  let ok = true;
  let found = false;

  const authIds = await authUserIds(userIds, access);
  if (authIds.length > 0) found = true;
  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      // Parked kits first (they reference the account row through `parked_by`).
      for (const userId of [...userIds].reverse()) {
        if (await sql.findUserById(userId)) found = true;
        if (!(await sql.deleteUser(userId))) ok = false;
      }
    }
  } catch {
    ok = false;
  }

  if (!(await deleteAuthUsers(authIds, access))) ok = false;

  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    // No KV binding at all: nothing stored there, but sessions could not be revoked either.
    return { ok: false, found };
  }
  try {
    const keys: string[] = [];
    for (const userId of userIds) {
      keys.push(
        `${GRAPH_USER_PREFIX}${userId}`,
        `${GRAPH_PAYLOAD_PREFIX}${userId}`,
        `${GRAPH_PARKED_PREFIX}${userId}`,
        hiddenKitKey(userId),
      );
      // Not creator content (never counts as "found"): just removed.
      await removeKey(ns, pendingEmailChangeKey(userId));
    }
    for (const handle of handles) keys.push(`${GRAPH_HANDLE_PREFIX}${handle}`);
    for (const ig of igUserIds) keys.push(`${GRAPH_IG_PREFIX}${ig}`);
    for (const key of keys) {
      if (await ns.get(key)) found = true;
      await removeKey(ns, key);
    }
    // ID aliases only point at data; they never count as "found" on their own.
    for (const key of [...[...appIds].map(igAppKey), ...[...igUserIds].map(igAppOfKey)]) {
      await removeKey(ns, key);
    }
    for (const userId of userIds) {
      if (!(await deleteAllServerSessionsForUser(userId, access))) ok = false;
    }
  } catch {
    ok = false;
  }
  return { ok, found };
}
