/**
 * Email-signed-in Pitchkit accounts (M1). An account is a `users` row keyed by
 * the Supabase Auth user (`auth_user_id`) with the sign-in `email`. Instagram
 * lands later as a connection on the same row (`ig_user_id`, `handle`) and a
 * `connections` row. Needs SQL (Hyperdrive); no SQL → no email sign-in.
 */

import type { HiddenKitAccess } from "./hidden-kit-kv";
import { readHyperdriveBinding, resolveHasHyperdrive } from "./hyperdrive";
import { createPostgresExecutor, type SqlExecutor, type SqlQueryRow } from "./postgres";
import type { VerifiedEmail } from "./supabase-auth";

export type Account = {
  id: string;
  email: string | null;
  authUserId: string | null;
  /** Frozen kit handle once Instagram is connected; null before. */
  handle: string | null;
  igUserId: string | null;
  disconnectedAt: string | null;
};

export type ConnectionWrite = {
  userId: string;
  platform: "instagram";
  platformUserId: string;
  handle: string;
  tokenEncrypted: string | null;
  tokenExpiresAt: string | null;
  connectedAt: string;
};

export type AccountStore = {
  /** Find by Supabase user, else link a same-email row without one, else create. */
  findOrCreateByAuth(identity: VerifiedEmail): Promise<Account | null>;
  findById(id: string): Promise<Account | null>;
  /**
   * A creator who connected with Instagram login before M1 signs in by email
   * (fresh account) and connects the same Instagram: move the email identity
   * onto the legacy row and drop the empty fresh row. False when the legacy
   * row already belongs to another email account.
   */
  adoptLegacyUser(freshAccountId: string, legacyUserId: string): Promise<boolean>;
  upsertConnection(row: ConnectionWrite): Promise<boolean>;
};

let injected: AccountStore | null | undefined;

export function setAccountStoreForTests(store: AccountStore | null | undefined): void {
  injected = store;
}

function str(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  return s.length > 0 ? s : null;
}

function mapAccount(row: SqlQueryRow): Account {
  return {
    id: String(row.id),
    email: str(row.email),
    authUserId: str(row.auth_user_id),
    handle: str(row.handle),
    igUserId: str(row.ig_user_id),
    disconnectedAt: str(row.disconnected_at),
  };
}

const ACCOUNT_COLUMNS = "id, email, auth_user_id, handle, ig_user_id, disconnected_at";

export const SELECT_ACCOUNT_BY_AUTH_SQL = `SELECT ${ACCOUNT_COLUMNS} FROM users WHERE auth_user_id = $1 LIMIT 1`;
export const SELECT_ACCOUNT_BY_ID_SQL = `SELECT ${ACCOUNT_COLUMNS} FROM users WHERE id = $1 LIMIT 1`;
export const LINK_ACCOUNT_BY_EMAIL_SQL = `
UPDATE users SET auth_user_id = $1
WHERE lower(email) = $2 AND auth_user_id IS NULL
RETURNING ${ACCOUNT_COLUMNS}
`.trim();
export const INSERT_ACCOUNT_SQL = `
INSERT INTO users (id, email, auth_user_id, followers, media_count, consent_index, disclosure_version)
VALUES ($1, $2, $3, 0, 0, false, 2)
ON CONFLICT DO NOTHING
RETURNING ${ACCOUNT_COLUMNS}
`.trim();
/** Only an unconnected fresh row may be dropped (no Instagram, same auth user). */
export const DELETE_FRESH_ACCOUNT_SQL = `
DELETE FROM users
WHERE id = $1 AND ig_user_id IS NULL AND auth_user_id = $2
RETURNING id
`.trim();
export const ADOPT_LEGACY_SQL = `
UPDATE users SET email = $1, auth_user_id = $2
WHERE id = $3 AND auth_user_id IS NULL
RETURNING id
`.trim();
export const UPSERT_CONNECTION_SQL = `
INSERT INTO connections (
  id, user_id, platform, platform_user_id, handle,
  token_encrypted, token_expires_at, token_refreshed_at, status, connected_at
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ok', $8)
ON CONFLICT (user_id, platform) DO UPDATE SET
  platform_user_id = EXCLUDED.platform_user_id,
  handle = EXCLUDED.handle,
  token_encrypted = EXCLUDED.token_encrypted,
  token_expires_at = EXCLUDED.token_expires_at,
  token_refreshed_at = EXCLUDED.token_refreshed_at,
  status = 'ok'
`.trim();

export function createSqlAccountStore(executor: SqlExecutor): AccountStore {
  const one = async (text: string, values: unknown[]) => {
    const rows = await executor.query(text, values);
    return rows[0] ? mapAccount(rows[0]) : null;
  };
  return {
    async findOrCreateByAuth(identity) {
      try {
        const existing = await one(SELECT_ACCOUNT_BY_AUTH_SQL, [identity.authUserId]);
        if (existing) return existing;
        const linked = await one(LINK_ACCOUNT_BY_EMAIL_SQL, [identity.authUserId, identity.email]);
        if (linked) return linked;
        const created = await one(INSERT_ACCOUNT_SQL, [
          crypto.randomUUID(),
          identity.email,
          identity.authUserId,
        ]);
        // Lost a race with a parallel verify: the row exists now.
        return created ?? (await one(SELECT_ACCOUNT_BY_AUTH_SQL, [identity.authUserId]));
      } catch {
        return null;
      }
    },
    async findById(id) {
      try {
        return await one(SELECT_ACCOUNT_BY_ID_SQL, [id]);
      } catch {
        return null;
      }
    },
    async adoptLegacyUser(freshAccountId, legacyUserId) {
      try {
        const fresh = await one(SELECT_ACCOUNT_BY_ID_SQL, [freshAccountId]);
        if (!fresh?.authUserId || fresh.igUserId) return false;
        const legacy = await one(SELECT_ACCOUNT_BY_ID_SQL, [legacyUserId]);
        if (!legacy || legacy.authUserId) return false;
        // Two statements (no transaction on this executor). If the second
        // fails, the next sign-in simply creates a fresh account again.
        await executor.query(DELETE_FRESH_ACCOUNT_SQL, [freshAccountId, fresh.authUserId]);
        const rows = await executor.query(ADOPT_LEGACY_SQL, [
          fresh.email,
          fresh.authUserId,
          legacyUserId,
        ]);
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    async upsertConnection(row) {
      try {
        await executor.query(UPSERT_CONNECTION_SQL, [
          crypto.randomUUID(),
          row.userId,
          row.platform,
          row.platformUserId,
          row.handle,
          row.tokenEncrypted,
          row.tokenExpiresAt,
          row.connectedAt,
        ]);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** In-memory twin for tests. */
export function createMemoryAccountStore(): AccountStore & {
  accounts: Map<string, Account>;
  connections: Map<string, ConnectionWrite>;
} {
  const accounts = new Map<string, Account>();
  const connections = new Map<string, ConnectionWrite>();
  return {
    accounts,
    connections,
    async findOrCreateByAuth(identity) {
      for (const row of accounts.values()) {
        if (row.authUserId === identity.authUserId) return row;
      }
      for (const row of accounts.values()) {
        if (row.email?.toLowerCase() === identity.email && row.authUserId == null) {
          row.authUserId = identity.authUserId;
          return row;
        }
      }
      const row: Account = {
        id: crypto.randomUUID(),
        email: identity.email,
        authUserId: identity.authUserId,
        handle: null,
        igUserId: null,
        disconnectedAt: null,
      };
      accounts.set(row.id, row);
      return row;
    },
    async findById(id) {
      return accounts.get(id) ?? null;
    },
    async adoptLegacyUser(freshAccountId, legacyUserId) {
      const fresh = accounts.get(freshAccountId);
      if (!fresh?.authUserId || fresh.igUserId) return false;
      const legacy = accounts.get(legacyUserId);
      if (legacy?.authUserId) return false;
      accounts.delete(freshAccountId);
      accounts.set(legacyUserId, {
        id: legacyUserId,
        email: fresh.email,
        authUserId: fresh.authUserId,
        handle: legacy?.handle ?? null,
        igUserId: legacy?.igUserId ?? null,
        disconnectedAt: legacy?.disconnectedAt ?? null,
      });
      return true;
    },
    async upsertConnection(row) {
      connections.set(`${row.userId}:${row.platform}`, row);
      const account = accounts.get(row.userId);
      if (account) {
        account.handle = row.handle;
        account.igUserId = row.platformUserId;
      }
      return true;
    },
  };
}

export async function resolveAccountStore(
  access: HiddenKitAccess = "page",
): Promise<AccountStore | null> {
  if (injected !== undefined) return injected;
  if (!(await resolveHasHyperdrive(access))) return null;
  const binding = await readHyperdriveBinding(access);
  return binding ? createSqlAccountStore(createPostgresExecutor(binding.connectionString)) : null;
}
