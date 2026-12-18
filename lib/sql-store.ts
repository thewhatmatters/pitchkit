/**
 * users / media CRUD against DATA.md columns (Supabase Postgres via Hyperdrive).
 * Parameterized SQL only. No ORM. No @supabase/supabase-js.
 * Used when a Hyperdrive (or local) connection string is present.
 */

import type { HiddenKitAccess } from "./hidden-kit-kv";
import { readHyperdriveBinding, resolveHasHyperdrive } from "./hyperdrive";
import { createPostgresExecutor, type SqlExecutor, type SqlQueryRow } from "./postgres";
import { kitProfileFromUnknown, type KitProfile } from "./kit-profile";
import { normalizeRateCard, type RateCard } from "./rate-card";
import type { Media, MediaType, User } from "./schema";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export type SqlStore = {
  upsertUser(user: User): Promise<boolean>;
  findUserById(id: string): Promise<User | null>;
  findUserByHandle(handle: string): Promise<User | null>;
  findUserByIgUserId(igUserId: string): Promise<User | null>;
  /**
   * db/023 `users.ig_app_scoped_id`. Tolerant: before db/023 is applied (or on any
   * error) set → false and find → null; neither throws, so connect, refresh and
   * deletion never depend on the column.
   */
  setIgAppScopedId(userId: string, appScopedId: string): Promise<boolean>;
  findUserByIgAppScopedId(appScopedId: string): Promise<User | null>;
  listHandles(): Promise<string[]>;
  replaceUserMedia(userId: string, media: Media[]): Promise<boolean>;
  listMediaByUserId(userId: string): Promise<Media[]>;
  findMediaById(id: string): Promise<Media | null>;
  /** Hide: first timestamp wins. Restore: `at` is null. `false` = write failed. */
  setHiddenFromKitAt(mediaId: string, at: string | null): Promise<string | null | false>;
  disconnectUser(userId: string, at: string): Promise<boolean>;
  /** Hard delete: every `CREATOR_TABLES` row, then `users`. Missing row = true (idempotent). */
  deleteUser(userId: string): Promise<boolean>;
  /** `kit_profile` row (intro, past brands, theme). Null when no row yet. */
  readKitProfile(userId: string): Promise<KitProfile | null>;
  /** Upsert `kit_profile`. Never throws; `false` = write failed. */
  upsertKitProfile(userId: string, profile: KitProfile): Promise<boolean>;
  /** `rate_cards` rows as one card. Null when the creator has none. */
  readRateCard(userId: string): Promise<RateCard | null>;
  /** Replace the creator's `rate_cards` rows. Never throws; `false` = write failed. */
  replaceRateCard(userId: string, card: RateCard): Promise<boolean>;
  /**
   * Instagram `connections` row from the user's Instagram columns, so every
   * creator written through writeGraphSnapshot (legacy login, KV move,
   * email connect) is visible to the hourly cron. Never throws.
   */
  upsertInstagramConnection(user: User): Promise<boolean>;
  /**
   * Switch Instagram (keep the account), one transaction:
   * 1. Park: when the account row holds a *disconnected* Instagram, move its kit
   *    (`KIT_COLUMNS`, `ig_user_id`, `handle` and every `CREATOR_TABLES` row) to a
   *    new row `parkedId` with `parked_by = accountId`. A still-connected
   *    Instagram refuses (false, nothing changes).
   * 2. Restore (optional): move the parked row `restoreUserId` (must be
   *    `parked_by = accountId`) back onto the account row and delete it.
   * Never throws; false = refused or failed (rolled back).
   */
  switchInstagram(input: {
    accountId: string;
    parkedId: string;
    restoreUserId: string | null;
    /** A no-login, unparked kit row holding the incoming Instagram: move onto the account, drop its row. */
    claimUserId?: string | null;
  }): Promise<boolean>;
  /** Parked kit rows of this email account (db/020). [] when none or the column is missing. */
  listParkedUserIds(accountId: string): Promise<string[]>;
};

/**
 * Every table keyed by `users.id` (all `ON DELETE CASCADE`). eraseCreatorData
 * deletes each one explicitly, children first, then `users`. A new creator
 * table must be added here — `schema-sql.test.ts` fails otherwise.
 */
export const CREATOR_TABLES = [
  "rate_cards",
  "pitch_views",
  "pitches",
  "account_audience",
  "account_monthly",
  "account_daily",
  "kit_profile",
  "connections",
  "media",
] as const;

export type CreatorTable = (typeof CREATOR_TABLES)[number];

/**
 * `users` columns that belong to the Instagram account's kit, not the email
 * account: they move with a parked kit (Switch Instagram). `ig_user_id` and
 * `handle` move too, in a separate step (both UNIQUE). Everything else on the
 * row stays with the email account: `id`, `email`, `auth_user_id`, `plan`,
 * `stripe_customer_id`, `consent_index`, `disclosure_version`, `created_at`.
 */
export const KIT_COLUMNS = [
  "name",
  "avatar_r2_key",
  "followers",
  "media_count",
  "token_encrypted",
  "refresh_encrypted",
  "token_expires_at",
  "connected_at",
  "disconnected_at",
  "ig_account_type",
  "contact_email",
  "token_status",
  "last_snapshot_at",
  "history_started_at",
] as const;

export function deleteCreatorTableSql(table: CreatorTable): string {
  return `DELETE FROM ${table} WHERE user_id = $1`;
}

let injectedStore: SqlStore | null | undefined;

export function setSqlStoreForTests(store: SqlStore | null | undefined): void {
  injectedStore = store;
}

export function resetSqlStoreForTests(): void {
  injectedStore = undefined;
}

function iso(value: unknown): string | null {
  if (value == null) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  return null;
}

function isoRequired(value: unknown, fallback: string): string {
  return iso(value) ?? fallback;
}

function int(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function nullableInt(value: unknown): number | null {
  if (value == null) {
    return null;
  }
  return int(value);
}

function bool(value: unknown): boolean {
  return value === true || value === "t" || value === "true";
}

function mediaType(value: unknown): MediaType {
  if (value === "VIDEO" || value === "CAROUSEL") {
    return value;
  }
  return "IMAGE";
}

function mapUser(row: SqlQueryRow): User {
  // `SELECT *` carries `parked_by` once db/020 is applied; absent before.
  const parked = row.parked_by == null ? {} : { parked_by: String(row.parked_by) };
  // Same for `ig_app_scoped_id` and db/023.
  const appScoped = row.ig_app_scoped_id == null ? {} : { ig_app_scoped_id: String(row.ig_app_scoped_id) };
  return {
    ...parked,
    ...appScoped,
    id: String(row.id),
    ig_user_id: String(row.ig_user_id),
    handle: String(row.handle),
    name: String(row.name),
    avatar_r2_key: row.avatar_r2_key == null ? null : String(row.avatar_r2_key),
    followers: int(row.followers),
    media_count: int(row.media_count),
    token_encrypted: row.token_encrypted == null ? null : String(row.token_encrypted),
    refresh_encrypted: row.refresh_encrypted == null ? null : String(row.refresh_encrypted),
    token_expires_at: iso(row.token_expires_at),
    connected_at: isoRequired(row.connected_at, new Date(0).toISOString()),
    disconnected_at: iso(row.disconnected_at),
    consent_index: bool(row.consent_index),
    ig_account_type: row.ig_account_type == null ? null : String(row.ig_account_type),
    disclosure_version: int(row.disclosure_version, 1),
  };
}

/** Email-only accounts (no Instagram yet, db/006) are not kit users. */
function kitUser(row: SqlQueryRow | undefined): User | null {
  return row && row.handle != null && row.ig_user_id != null ? mapUser(row) : null;
}

function mapMedia(row: SqlQueryRow): Media {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    ig_media_id: String(row.ig_media_id),
    permalink: String(row.permalink),
    posted_at: isoRequired(row.posted_at, new Date(0).toISOString()),
    media_type: mediaType(row.media_type),
    product_type: row.product_type == null ? null : String(row.product_type),
    caption: row.caption == null ? null : String(row.caption),
    r2_key: String(row.r2_key ?? ""),
    like_count: int(row.like_count),
    comments_count: int(row.comments_count),
    reach: nullableInt(row.reach),
    saves: nullableInt(row.saves),
    shares: nullableInt(row.shares),
    impressions: nullableInt(row.impressions),
    fetched_at: isoRequired(row.fetched_at, new Date(0).toISOString()),
    insights_fetched_at: iso(row.insights_fetched_at),
    hidden_from_kit_at: iso(row.hidden_from_kit_at),
  };
}

export const UPSERT_USER_SQL = `
INSERT INTO users (
  id, ig_user_id, handle, name, avatar_r2_key, followers, media_count,
  token_encrypted, refresh_encrypted, token_expires_at,
  connected_at, disconnected_at, consent_index, ig_account_type, disclosure_version
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
)
ON CONFLICT (id) DO UPDATE SET
  -- A reconnect (new token) revives a dead token for the hourly cron.
  token_status = CASE
    WHEN EXCLUDED.token_encrypted IS NOT NULL
     AND EXCLUDED.token_encrypted IS DISTINCT FROM users.token_encrypted THEN 'ok'
    ELSE users.token_status
  END,
  ig_user_id = EXCLUDED.ig_user_id,
  connected_at = COALESCE(users.connected_at, EXCLUDED.connected_at),
  handle = EXCLUDED.handle,
  name = EXCLUDED.name,
  avatar_r2_key = EXCLUDED.avatar_r2_key,
  followers = EXCLUDED.followers,
  media_count = EXCLUDED.media_count,
  token_encrypted = EXCLUDED.token_encrypted,
  refresh_encrypted = EXCLUDED.refresh_encrypted,
  token_expires_at = EXCLUDED.token_expires_at,
  disconnected_at = EXCLUDED.disconnected_at,
  consent_index = EXCLUDED.consent_index,
  ig_account_type = EXCLUDED.ig_account_type,
  disclosure_version = EXCLUDED.disclosure_version
`.trim();

export const SELECT_USER_BY_ID_SQL = `SELECT * FROM users WHERE id = $1 LIMIT 1`;
export const SELECT_USER_BY_HANDLE_SQL = `SELECT * FROM users WHERE handle = $1 LIMIT 1`;
export const SELECT_USER_BY_IG_SQL = `SELECT * FROM users WHERE ig_user_id = $1 LIMIT 1`;
/** db/023. Its own statements, so a missing column only fails these (never the user upsert). */
export const SELECT_USER_BY_IG_APP_SQL = `SELECT * FROM users WHERE ig_app_scoped_id = $1 LIMIT 1`;
/** The latest connect wins: an older row holding the same app-scoped ID (UNIQUE) lets go first. */
export const RELEASE_IG_APP_SCOPED_ID_SQL = `UPDATE users SET ig_app_scoped_id = NULL WHERE ig_app_scoped_id = $2 AND id <> $1`;
export const SET_IG_APP_SCOPED_ID_SQL = `UPDATE users SET ig_app_scoped_id = $2 WHERE id = $1 AND ig_app_scoped_id IS DISTINCT FROM $2`;
/**
 * Every stored handle, disconnected kits included: a disconnected kit keeps its
 * history and its URL for a same-account reconnect, so its handle stays taken
 * (`users.handle` is UNIQUE) and a different Instagram account gets `-2`.
 */
export const SELECT_HANDLES_SQL = `SELECT handle FROM users WHERE handle IS NOT NULL`;
export const SELECT_MEDIA_BY_USER_SQL = `SELECT * FROM media WHERE user_id = $1`;
export const SELECT_MEDIA_BY_ID_SQL = `SELECT * FROM media WHERE id = $1 LIMIT 1`;
export const SELECT_MEDIA_KEYS_SQL = `SELECT id, ig_media_id, hidden_from_kit_at FROM media WHERE user_id = $1`;

export const UPSERT_MEDIA_SQL = `
INSERT INTO media (
  id, user_id, ig_media_id, permalink, posted_at, media_type, product_type,
  caption, r2_key, like_count, comments_count, reach, saves, shares, impressions,
  fetched_at, insights_fetched_at, hidden_from_kit_at
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
)
ON CONFLICT (ig_media_id) DO UPDATE SET
  permalink = EXCLUDED.permalink,
  posted_at = EXCLUDED.posted_at,
  media_type = EXCLUDED.media_type,
  product_type = EXCLUDED.product_type,
  caption = EXCLUDED.caption,
  r2_key = EXCLUDED.r2_key,
  like_count = EXCLUDED.like_count,
  comments_count = EXCLUDED.comments_count,
  reach = EXCLUDED.reach,
  saves = EXCLUDED.saves,
  shares = EXCLUDED.shares,
  impressions = EXCLUDED.impressions,
  fetched_at = EXCLUDED.fetched_at,
  insights_fetched_at = EXCLUDED.insights_fetched_at,
  hidden_from_kit_at = media.hidden_from_kit_at
`.trim();

/**
 * Posts gone from Instagram inside the fetched window. Older posts (from the
 * M1 backfill, beyond the one page the Insights-load poll reads) stay.
 */
export const DELETE_STALE_MEDIA_SQL = `
DELETE FROM media
WHERE user_id = $1
  AND NOT (ig_media_id = ANY($2::text[]))
  AND posted_at >= $3::timestamptz
`.trim();

export const UPSERT_INSTAGRAM_CONNECTION_SQL = `
INSERT INTO connections (
  id, user_id, platform, platform_user_id, handle,
  token_encrypted, token_expires_at, token_refreshed_at, status, connected_at
) VALUES ($1, $2, 'instagram', $3, $4, $5, $6, NULL, $7, $8)
ON CONFLICT (user_id, platform) DO UPDATE SET
  platform_user_id = EXCLUDED.platform_user_id,
  handle = EXCLUDED.handle,
  status = CASE
    WHEN EXCLUDED.status = 'disconnected' THEN 'disconnected'
    WHEN EXCLUDED.token_encrypted IS DISTINCT FROM connections.token_encrypted THEN 'ok'
    ELSE connections.status
  END,
  token_refreshed_at = CASE
    WHEN EXCLUDED.token_encrypted IS DISTINCT FROM connections.token_encrypted THEN now()
    ELSE connections.token_refreshed_at
  END,
  token_encrypted = EXCLUDED.token_encrypted,
  token_expires_at = EXCLUDED.token_expires_at
`.trim();

export const HIDE_MEDIA_SQL = `
UPDATE media
SET hidden_from_kit_at = COALESCE(hidden_from_kit_at, $1::timestamptz)
WHERE id = $2
RETURNING hidden_from_kit_at
`.trim();

export const RESTORE_MEDIA_SQL = `
UPDATE media
SET hidden_from_kit_at = NULL
WHERE id = $1
RETURNING hidden_from_kit_at
`.trim();

export const DISCONNECT_USER_SQL = `
UPDATE users
SET disconnected_at = $1::timestamptz,
    token_encrypted = NULL,
    refresh_encrypted = NULL,
    token_expires_at = NULL
WHERE id = $2
RETURNING id
`.trim();

/** Disconnect Instagram: the cron reads its token from `connections`, so drop it there too. */
export const DISCONNECT_CONNECTION_SQL = `
UPDATE connections
SET status = 'disconnected',
    token_encrypted = NULL,
    token_expires_at = NULL,
    token_refreshed_at = NULL
WHERE user_id = $1 AND platform = 'instagram'
`.trim();

export const DELETE_USER_MEDIA_SQL = deleteCreatorTableSql("media");

/** Kit profile row plus the contact email, which lives on `users` (db/006). Null when no kit_profile row. */
export const SELECT_KIT_PROFILE_SQL = `
SELECT kp.intro, kp.past_brands, kp.theme, to_jsonb(kp.topics) AS topics, kp.city, kp.reply_note, u.contact_email,
       to_jsonb(kp) ->> 'place_country_code' AS place_country_code,
       to_jsonb(kp) ->> 'place_admin1_id' AS place_admin1_id,
       to_jsonb(kp) ->> 'place_city_geoname_id' AS place_city_geoname_id,
       to_jsonb(kp) ->> 'place_label' AS place_label
FROM kit_profile kp
JOIN users u ON u.id = kp.user_id
WHERE kp.user_id = $1
LIMIT 1
`.trim();

export const UPSERT_KIT_PROFILE_SQL = `
INSERT INTO kit_profile (user_id, intro, past_brands, theme, topics, city, reply_note, updated_at)
VALUES ($1, $2, $3::text::jsonb, $4, $5::text[], $6, $7, now())
ON CONFLICT (user_id) DO UPDATE SET
  intro = EXCLUDED.intro,
  past_brands = EXCLUDED.past_brands,
  theme = EXCLUDED.theme,
  topics = EXCLUDED.topics,
  city = EXCLUDED.city,
  reply_note = EXCLUDED.reply_note,
  updated_at = now()
`.trim();

/**
 * Names for a stored place (db/021). Read only when the row has a place; the `place_*` columns above
 * go through `to_jsonb(kp)`, so this file's reads work before db/022 is applied (they read null).
 */
export const SELECT_PLACE_NAMES_SQL = `
SELECT co.name AS country_name, a.name AS admin1_name, c.name AS city_name
FROM place_countries co
LEFT JOIN place_admin1 a ON a.id = $2::text
LEFT JOIN place_cities c ON c.geoname_id = $3::int
WHERE co.code = $1::text
LIMIT 1
`.trim();

/** Location columns (db/022), written apart from the main upsert so saves without a place work before db/022. */
export const UPDATE_KIT_PLACE_SQL = `
UPDATE kit_profile
SET place_country_code = $2::text, place_admin1_id = $3::text, place_city_geoname_id = $4::int, place_label = $5::text
WHERE user_id = $1
  AND (place_country_code, place_admin1_id, place_city_geoname_id, place_label)
    IS DISTINCT FROM ($2::text, $3::text, $4::int, $5::text)
`.trim();

export const SELECT_RATE_CARDS_SQL = `
SELECT deliverable, suggested_low, suggested_high, model_version, inputs, price, currency,
  usage_lines, whitelisting_monthly, valid_days, visible, updated_at
FROM rate_cards
WHERE user_id = $1
`.trim();

/**
 * Replace a creator's rates in ONE statement (atomic): rows not in the new card
 * are deleted by a CTE and the rest are upserted, so a failure (a timeout, a
 * CHECK) leaves the old rates exactly as they were. $2 = rows as a JSON array.
 */
export const REPLACE_RATE_CARD_SQL = `
WITH input AS (
  SELECT * FROM jsonb_to_recordset($2::text::jsonb) AS r(
    deliverable text, suggested_low integer, suggested_high integer, model_version text,
    inputs jsonb, price integer, visible boolean
  )
), removed AS (
  DELETE FROM rate_cards
  WHERE user_id = $1 AND deliverable <> ALL (ARRAY(SELECT deliverable FROM input))
)
INSERT INTO rate_cards (user_id, deliverable, suggested_low, suggested_high, model_version, inputs, price,
  currency, usage_lines, whitelisting_monthly, valid_days, visible, updated_at)
SELECT $1, deliverable, suggested_low, suggested_high, model_version, inputs, price,
  $3, $4::text::jsonb, $5, $6, visible, $7::timestamptz
FROM input
ON CONFLICT (user_id, deliverable) DO UPDATE SET
  suggested_low = EXCLUDED.suggested_low,
  suggested_high = EXCLUDED.suggested_high,
  model_version = EXCLUDED.model_version,
  inputs = EXCLUDED.inputs,
  price = EXCLUDED.price,
  currency = EXCLUDED.currency,
  usage_lines = EXCLUDED.usage_lines,
  whitelisting_monthly = EXCLUDED.whitelisting_monthly,
  valid_days = EXCLUDED.valid_days,
  visible = EXCLUDED.visible,
  updated_at = EXCLUDED.updated_at
`.trim();

export const UPDATE_CONTACT_EMAIL_SQL = `UPDATE users SET contact_email = $2 WHERE id = $1`;

export const SELECT_SWITCH_ACCOUNT_SQL = `
SELECT id, ig_user_id, handle, disconnected_at FROM users WHERE id = $1 AND parked_by IS NULL FOR UPDATE
`.trim();
export const SELECT_PARKED_FOR_RESTORE_SQL = `
SELECT id, ig_user_id, handle FROM users WHERE id = $1 AND parked_by = $2 FOR UPDATE
`.trim();
export const SELECT_CLAIM_USER_SQL = `
SELECT id, ig_user_id, handle FROM users WHERE id = $1 AND auth_user_id IS NULL AND parked_by IS NULL FOR UPDATE
`.trim();
export const DELETE_CLAIMED_USER_SQL = `DELETE FROM users WHERE id = $1 AND auth_user_id IS NULL AND parked_by IS NULL`;
export const INSERT_PARKED_USER_SQL = `INSERT INTO users (id, parked_by) VALUES ($1, $2)`;
/** $1 = to, $2 = from. */
export const COPY_KIT_COLUMNS_SQL = `
UPDATE users AS t SET
${KIT_COLUMNS.map((c) => `  ${c} = f.${c}`).join(",\n")}
FROM users AS f
WHERE t.id = $1 AND f.id = $2
`.trim();
export const CLEAR_KIT_COLUMNS_SQL = `
UPDATE users SET
  ig_user_id = NULL,
  handle = NULL,
${KIT_COLUMNS.map((c) => `  ${c} = ${c === "followers" || c === "media_count" ? "0" : c === "token_status" ? "'ok'" : "NULL"}`).join(",\n")}
WHERE id = $1
`.trim();
export const SET_KIT_IDENTITY_SQL = `UPDATE users SET ig_user_id = $2, handle = $3 WHERE id = $1`;
export function moveCreatorTableSql(table: CreatorTable): string {
  return `UPDATE ${table} SET user_id = $1 WHERE user_id = $2`;
}
export const DELETE_PARKED_USER_SQL = `DELETE FROM users WHERE id = $1 AND parked_by = $2`;
export const SELECT_PARKED_USER_IDS_SQL = `SELECT id FROM users WHERE parked_by = $1`;

class SwitchRefused extends Error {}

/** Move one kit (columns + every creator table) from `from` onto `to`, whose kit columns are clear. */
async function moveKit(tx: SqlExecutor, to: string, from: string, ig: unknown, handle: unknown): Promise<void> {
  await tx.query(COPY_KIT_COLUMNS_SQL, [to, from]);
  await tx.query(CLEAR_KIT_COLUMNS_SQL, [from]);
  await tx.query(SET_KIT_IDENTITY_SQL, [to, ig, handle]);
  for (const table of CREATOR_TABLES) {
    await tx.query(moveCreatorTableSql(table), [to, from]);
  }
}

async function switchInstagramTx(
  tx: SqlExecutor,
  input: { accountId: string; parkedId: string; restoreUserId: string | null; claimUserId?: string | null },
): Promise<void> {
  const [account] = await tx.query(SELECT_SWITCH_ACCOUNT_SQL, [input.accountId]);
  if (!account) throw new SwitchRefused();
  if (account.ig_user_id != null) {
    // One kit at a time: only a disconnected Instagram can be parked.
    if (account.disconnected_at == null) throw new SwitchRefused();
    await tx.query(INSERT_PARKED_USER_SQL, [input.parkedId, input.accountId]);
    await moveKit(tx, input.parkedId, input.accountId, account.ig_user_id, account.handle);
  }
  if (input.restoreUserId) {
    const [parked] = await tx.query(SELECT_PARKED_FOR_RESTORE_SQL, [input.restoreUserId, input.accountId]);
    if (!parked) throw new SwitchRefused();
    await moveKit(tx, input.accountId, input.restoreUserId, parked.ig_user_id, parked.handle);
    await tx.query(DELETE_PARKED_USER_SQL, [input.restoreUserId, input.accountId]);
  }
  if (input.claimUserId) {
    if (input.restoreUserId) throw new SwitchRefused();
    const [legacy] = await tx.query(SELECT_CLAIM_USER_SQL, [input.claimUserId]);
    if (!legacy) throw new SwitchRefused();
    await moveKit(tx, input.accountId, input.claimUserId, legacy.ig_user_id, legacy.handle);
    await tx.query(DELETE_CLAIMED_USER_SQL, [input.claimUserId]);
  }
}

export const DELETE_USER_SQL = `
DELETE FROM users
WHERE id = $1
`.trim();

function userValues(user: User): unknown[] {
  return [
    user.id,
    user.ig_user_id,
    user.handle,
    user.name,
    user.avatar_r2_key,
    user.followers,
    user.media_count,
    user.token_encrypted,
    user.refresh_encrypted,
    user.token_expires_at,
    user.connected_at,
    user.disconnected_at,
    user.consent_index,
    user.ig_account_type,
    user.disclosure_version,
  ];
}

function mediaValues(row: Media, id: string): unknown[] {
  return [
    id,
    row.user_id,
    row.ig_media_id,
    row.permalink,
    row.posted_at,
    row.media_type,
    row.product_type,
    row.caption,
    row.r2_key,
    row.like_count,
    row.comments_count,
    row.reach,
    row.saves,
    row.shares,
    row.impressions,
    row.fetched_at,
    row.insights_fetched_at,
    row.hidden_from_kit_at,
  ];
}

export function createSqlStore(executor: SqlExecutor): SqlStore {
  return {
    async upsertUser(user) {
      try {
        await executor.query(UPSERT_USER_SQL, userValues(user));
        return true;
      } catch {
        // Never throw — writeGraphSnapshot falls back to KV on false.
        return false;
      }
    },

    async findUserById(id) {
      const rows = await executor.query(SELECT_USER_BY_ID_SQL, [id]);
      return kitUser(rows[0]);
    },

    async findUserByHandle(handle) {
      const rows = await executor.query(SELECT_USER_BY_HANDLE_SQL, [handle]);
      return kitUser(rows[0]);
    },

    async findUserByIgUserId(igUserId) {
      const rows = await executor.query(SELECT_USER_BY_IG_SQL, [igUserId]);
      return kitUser(rows[0]);
    },

    async setIgAppScopedId(userId, appScopedId) {
      try {
        await executor.query(RELEASE_IG_APP_SCOPED_ID_SQL, [userId, appScopedId]);
        await executor.query(SET_IG_APP_SCOPED_ID_SQL, [userId, appScopedId]);
        return true;
      } catch {
        // Before db/023: column "ig_app_scoped_id" does not exist. The KV alias still holds it.
        return false;
      }
    },

    async findUserByIgAppScopedId(appScopedId) {
      try {
        const rows = await executor.query(SELECT_USER_BY_IG_APP_SQL, [appScopedId]);
        return kitUser(rows[0]);
      } catch {
        // Before db/023. Callers fall back to the KV alias.
        return null;
      }
    },

    async listHandles() {
      const rows = await executor.query(SELECT_HANDLES_SQL);
      return rows.map((row) => String(row.handle));
    },

    async replaceUserMedia(userId, media) {
      try {
        const existing = await executor.query(SELECT_MEDIA_KEYS_SQL, [userId]);
        const byIg = new Map(
          existing.map((row) => [String(row.ig_media_id), String(row.id)]),
        );
        const keepIg: string[] = [];
        for (const row of media) {
          const id = byIg.get(row.ig_media_id) ?? (isUuid(row.id) ? row.id : crypto.randomUUID());
          keepIg.push(row.ig_media_id);
          await executor.query(UPSERT_MEDIA_SQL, mediaValues(row, id));
        }
        const oldest = oldestPostedAt(media);
        if (oldest) {
          await executor.query(DELETE_STALE_MEDIA_SQL, [userId, keepIg, oldest]);
        }
        return true;
      } catch {
        // Never throw — writeGraphSnapshot falls back to KV on false.
        return false;
      }
    },

    async listMediaByUserId(userId) {
      const rows = await executor.query(SELECT_MEDIA_BY_USER_SQL, [userId]);
      return rows.map(mapMedia);
    },

    async findMediaById(id) {
      const rows = await executor.query(SELECT_MEDIA_BY_ID_SQL, [id]);
      return rows[0] ? mapMedia(rows[0]) : null;
    },

    async setHiddenFromKitAt(mediaId, at) {
      try {
        if (at == null) {
          const rows = await executor.query(RESTORE_MEDIA_SQL, [mediaId]);
          return rows[0] ? iso(rows[0].hidden_from_kit_at) : false;
        }
        const rows = await executor.query(HIDE_MEDIA_SQL, [at, mediaId]);
        return rows[0] ? iso(rows[0].hidden_from_kit_at) : false;
      } catch {
        return false;
      }
    },

    async disconnectUser(userId, at) {
      try {
        const rows = await executor.query(DISCONNECT_USER_SQL, [at, userId]);
        if (rows.length === 0) {
          return false;
        }
        // The hourly cron reads the token from `connections` (history-store.ts).
        await executor.query(DISCONNECT_CONNECTION_SQL, [userId]);
        return true;
      } catch {
        return false;
      }
    },

    async deleteUser(userId) {
      try {
        // Explicit per-table deletes so we do not rely on the FK cascade alone.
        for (const table of CREATOR_TABLES) {
          await executor.query(deleteCreatorTableSql(table), [userId]);
        }
        await executor.query(DELETE_USER_SQL, [userId]);
        return true;
      } catch {
        return false;
      }
    },

    async readKitProfile(userId) {
      const rows = await executor.query(SELECT_KIT_PROFILE_SQL, [userId]);
      const row = rows[0];
      if (!row) {
        return null;
      }
      const brands =
        typeof row.past_brands === "string" ? safeJson(row.past_brands) : row.past_brands;
      let place: Record<string, unknown> | null = null;
      if (row.place_country_code != null && row.place_label != null) {
        place = {
          country_code: row.place_country_code,
          admin1_id: row.place_admin1_id,
          city_geoname_id: row.place_city_geoname_id,
          label: row.place_label,
        };
        try {
          const [names] = await executor.query(SELECT_PLACE_NAMES_SQL, [
            row.place_country_code,
            row.place_admin1_id ?? null,
            row.place_city_geoname_id ?? null,
          ]);
          if (names) place = { ...place, ...names };
        } catch {
          // Place tables missing: the stored label still shows on the kit.
        }
      }
      return kitProfileFromUnknown(row.intro, brands, row.theme, {
        contact_email: row.contact_email,
        topics: row.topics,
        city: row.city,
        reply_note: row.reply_note,
        place,
      });
    },

    async readRateCard(userId) {
      const rows = await executor.query(SELECT_RATE_CARDS_SQL, [userId]);
      if (rows.length === 0) {
        return null;
      }
      const parse = (v: unknown) => (typeof v === "string" ? safeJson(v) : v);
      const first = rows[0]!;
      const stamp = (v: unknown) => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : null);
      return normalizeRateCard({
        rows: rows.map((row) => ({ ...row, inputs: parse(row.inputs) })),
        usage_lines: parse(first.usage_lines),
        whitelisting_monthly: first.whitelisting_monthly,
        valid_days: first.valid_days,
        updated_at: rows.map((row) => stamp(row.updated_at)).filter(Boolean).sort().pop() ?? null,
      });
    },

    async replaceRateCard(userId, card) {
      try {
        const clean = normalizeRateCard(card);
        const rows = clean.rows.map((row) => ({
          deliverable: row.deliverable,
          suggested_low: row.suggested_low,
          suggested_high: row.suggested_high,
          model_version: row.model_version,
          inputs: row.inputs,
          price: row.price,
          visible: row.visible,
        }));
        await executor.query(REPLACE_RATE_CARD_SQL, [
          userId,
          JSON.stringify(rows),
          clean.currency,
          JSON.stringify(clean.usage_lines),
          clean.whitelisting_monthly,
          clean.valid_days,
          clean.updated_at ?? new Date().toISOString(),
        ]);
        return true;
      } catch {
        return false;
      }
    },

    async upsertInstagramConnection(user) {
      try {
        await executor.query(UPSERT_INSTAGRAM_CONNECTION_SQL, [
          crypto.randomUUID(),
          user.id,
          user.ig_user_id,
          user.handle,
          user.token_encrypted,
          user.token_expires_at,
          user.disconnected_at ? "disconnected" : "ok",
          user.connected_at,
        ]);
        return true;
      } catch {
        return false;
      }
    },

    async switchInstagram(input) {
      try {
        if (executor.transaction) {
          await executor.transaction((tx) => switchInstagramTx(tx, input));
        } else {
          await switchInstagramTx(executor, input);
        }
        return true;
      } catch {
        return false;
      }
    },

    async listParkedUserIds(accountId) {
      try {
        const rows = await executor.query(SELECT_PARKED_USER_IDS_SQL, [accountId]);
        return rows.map((row) => String(row.id));
      } catch {
        // Column missing (db/020 not applied yet) → nothing can be parked.
        return [];
      }
    },

    async upsertKitProfile(userId, profile) {
      const clean = kitProfileFromUnknown(profile.intro, profile.past_brands, profile.theme, profile.details);
      try {
        await executor.query(UPSERT_KIT_PROFILE_SQL, [
          userId,
          clean.intro,
          JSON.stringify(clean.past_brands),
          clean.theme,
          clean.details.topics,
          clean.details.city,
          clean.details.reply_note,
        ]);
        await executor.query(UPDATE_CONTACT_EMAIL_SQL, [userId, clean.details.contact_email]);
      } catch {
        return false;
      }
      const place = clean.details.place;
      try {
        await executor.query(UPDATE_KIT_PLACE_SQL, [
          userId,
          place?.country_code ?? null,
          place?.admin1_id ?? null,
          place?.city_geoname_id ?? null,
          place?.label ?? null,
        ]);
      } catch {
        // Before db/022 the columns are missing: fine when there is no place to keep.
        return place == null;
      }
      return true;
    },
  };
}

function oldestPostedAt(rows: readonly Media[]): string | null {
  let oldest: string | null = null;
  for (const row of rows) {
    if (oldest == null || row.posted_at < oldest) oldest = row.posted_at;
  }
  return oldest;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Memory store extras for tests: prove erase leaves zero rows in every table. */
export type MemorySqlStore = SqlStore & {
  /** Rows per creator table (plus `users`) for one user id. */
  countRowsForUser(userId: string): Record<CreatorTable | "users", number>;
  /** Seed rows into a creator table that the store has no API for yet. */
  insertCreatorRow(table: CreatorTable, userId: string): void;
};

/** In-memory SoT for unit tests. Same contract as the Hyperdrive store. */
export function createMemorySqlStore(
  seed: { users?: User[]; media?: Media[] } = {},
  options: { appScopedColumn?: boolean } = {},
): MemorySqlStore {
  /** `false` behaves like a database without db/023. */
  const hasAppScopedColumn = options.appScopedColumn !== false;
  const users = new Map<string, User>();
  const media = new Map<string, Media>();
  const kitProfiles = new Map<string, KitProfile>();
  const rateCards = new Map<string, RateCard>();
  /** Opaque rows for tables without a store API yet (connections, daily, monthly). */
  const other = new Map<CreatorTable, string[]>();

  for (const user of seed.users ?? []) {
    users.set(user.id, { ...user });
  }
  for (const row of seed.media ?? []) {
    media.set(row.id, { ...row });
  }

  return {
    async upsertUser(user) {
      const previous = users.get(user.id);
      // Like SQL, a Graph write never touches `parked_by` or `ig_app_scoped_id` (own UPDATE).
      const { parked_by: _ignored, ig_app_scoped_id: _appScoped, ...row } = user;
      void _ignored;
      void _appScoped;
      users.set(user.id, {
        ...row,
        connected_at: previous?.connected_at ?? user.connected_at,
        ...(previous?.parked_by ? { parked_by: previous.parked_by } : {}),
        ...(previous?.ig_app_scoped_id ? { ig_app_scoped_id: previous.ig_app_scoped_id } : {}),
      });
      return true;
    },

    async findUserById(id) {
      return users.get(id) ?? null;
    },

    async findUserByHandle(handle) {
      return [...users.values()].find((row) => row.handle === handle) ?? null;
    },

    async findUserByIgUserId(igUserId) {
      return [...users.values()].find((row) => row.ig_user_id === igUserId) ?? null;
    },

    async setIgAppScopedId(userId, appScopedId) {
      if (!hasAppScopedColumn) return false;
      for (const row of users.values()) {
        if (row.id !== userId && row.ig_app_scoped_id === appScopedId) row.ig_app_scoped_id = null;
      }
      const row = users.get(userId);
      if (row) row.ig_app_scoped_id = appScopedId;
      return true;
    },

    async findUserByIgAppScopedId(appScopedId) {
      if (!hasAppScopedColumn) return null;
      return [...users.values()].find((row) => row.ig_app_scoped_id === appScopedId) ?? null;
    },

    async listHandles() {
      return [...users.values()].map((row) => row.handle);
    },

    async replaceUserMedia(userId, rows) {
      const existing = [...media.values()].filter((row) => row.user_id === userId);
      const byIg = new Map(existing.map((row) => [row.ig_media_id, row]));
      const keep = new Set<string>();
      for (const row of rows) {
        const previous = byIg.get(row.ig_media_id);
        const id = previous?.id ?? (isUuid(row.id) ? row.id : crypto.randomUUID());
        keep.add(id);
        media.set(id, {
          ...row,
          id,
          hidden_from_kit_at: previous?.hidden_from_kit_at ?? row.hidden_from_kit_at ?? null,
        });
      }
      const oldest = oldestPostedAt(rows);
      for (const row of existing) {
        if (!keep.has(row.id) && oldest != null && row.posted_at >= oldest) {
          media.delete(row.id);
        }
      }
      return true;
    },

    async listMediaByUserId(userId) {
      return [...media.values()].filter((row) => row.user_id === userId);
    },

    async findMediaById(id) {
      return media.get(id) ?? null;
    },

    async setHiddenFromKitAt(mediaId, at) {
      const row = media.get(mediaId);
      if (!row) {
        return false;
      }
      if (at == null) {
        media.set(mediaId, { ...row, hidden_from_kit_at: null });
        return null;
      }
      const hiddenFromKitAt = row.hidden_from_kit_at ?? at;
      media.set(mediaId, { ...row, hidden_from_kit_at: hiddenFromKitAt });
      return hiddenFromKitAt;
    },

    async disconnectUser(userId, at) {
      const user = users.get(userId);
      if (!user) {
        return false;
      }
      users.set(userId, {
        ...user,
        disconnected_at: at,
        token_encrypted: null,
        refresh_encrypted: null,
        token_expires_at: null,
      });
      return true;
    },

    async deleteUser(userId) {
      users.delete(userId);
      for (const row of [...media.values()]) {
        if (row.user_id === userId) {
          media.delete(row.id);
        }
      }
      kitProfiles.delete(userId);
      rateCards.delete(userId);
      for (const [table, ids] of other) {
        other.set(
          table,
          ids.filter((id) => id !== userId),
        );
      }
      return true;
    },

    async readKitProfile(userId) {
      const row = kitProfiles.get(userId);
      return row
        ? { ...row, past_brands: [...row.past_brands], details: { ...row.details, topics: [...row.details.topics] } }
        : null;
    },

    async upsertKitProfile(userId, profile) {
      kitProfiles.set(
        userId,
        kitProfileFromUnknown(profile.intro, profile.past_brands, profile.theme, profile.details),
      );
      return true;
    },

    async readRateCard(userId) {
      const card = rateCards.get(userId);
      return card && card.rows.length > 0 ? normalizeRateCard(JSON.parse(JSON.stringify(card))) : null;
    },

    async replaceRateCard(userId, card) {
      rateCards.set(userId, normalizeRateCard(JSON.parse(JSON.stringify(card))));
      return true;
    },

    async upsertInstagramConnection(user) {
      const rows = (other.get("connections") ?? []).filter((id) => id !== user.id);
      other.set("connections", [...rows, user.id]);
      return true;
    },

    async switchInstagram({ accountId, parkedId, restoreUserId, claimUserId }) {
      const account = users.get(accountId);
      const restore = restoreUserId ? users.get(restoreUserId) : undefined;
      const claim = claimUserId ? users.get(claimUserId) : undefined;
      if (account?.parked_by) return false;
      if (account && !account.disconnected_at) return false;
      if (restoreUserId && restore?.parked_by !== accountId) return false;
      if (claimUserId && (restoreUserId || !claim || claim.parked_by)) return false;
      const move = (to: string, from: string) => {
        for (const row of [...media.values()]) {
          if (row.user_id === from) media.set(row.id, { ...row, user_id: to });
        }
        for (const map of [kitProfiles, rateCards] as Map<string, unknown>[]) {
          if (map.has(from)) {
            map.set(to, map.get(from));
            map.delete(from);
          }
        }
        for (const [table, ids] of other) other.set(table, ids.map((id) => (id === from ? to : id)));
      };
      if (account) {
        // The memory store keeps only kit rows, so the account row "clears" by leaving.
        users.delete(accountId);
        // Like SQL, `ig_app_scoped_id` is not a kit column: the parked row starts without it.
        const { ig_app_scoped_id: _app, ...kit } = account;
        void _app;
        users.set(parkedId, { ...kit, id: parkedId, parked_by: accountId });
        move(parkedId, accountId);
      }
      if (restore && restoreUserId) {
        users.delete(restoreUserId);
        const { parked_by: _parked, ...rest } = restore;
        void _parked;
        users.set(accountId, { ...rest, id: accountId });
        move(accountId, restoreUserId);
      }
      if (claim && claimUserId) {
        users.delete(claimUserId);
        users.set(accountId, { ...claim, id: accountId });
        move(accountId, claimUserId);
      }
      return true;
    },

    async listParkedUserIds(accountId) {
      return [...users.values()].filter((row) => row.parked_by === accountId).map((row) => row.id);
    },

    countRowsForUser(userId) {
      const count = (table: CreatorTable) =>
        (other.get(table) ?? []).filter((id) => id === userId).length;
      return {
        users: users.has(userId) ? 1 : 0,
        media: [...media.values()].filter((row) => row.user_id === userId).length,
        kit_profile: kitProfiles.has(userId) ? 1 : 0,
        rate_cards: rateCards.get(userId)?.rows.length ?? 0,
        connections: count("connections"),
        account_audience: count("account_audience"),
        account_daily: count("account_daily"),
        account_monthly: count("account_monthly"),
        pitches: count("pitches"),
        pitch_views: count("pitch_views"),
      };
    },

    insertCreatorRow(table, userId) {
      other.set(table, [...(other.get(table) ?? []), userId]);
    },
  };
}

export async function resolveSqlStore(
  access: HiddenKitAccess = "page",
): Promise<SqlStore | null> {
  if (injectedStore !== undefined) {
    return injectedStore;
  }
  if (!(await resolveHasHyperdrive(access))) {
    return null;
  }
  const binding = await readHyperdriveBinding(access);
  if (!binding) {
    return null;
  }
  return createSqlStore(createPostgresExecutor(binding.connectionString));
}

export async function sqlOwnsUser(
  userId: string,
  access: HiddenKitAccess = "page",
): Promise<boolean> {
  const sql = await resolveSqlStore(access);
  if (!sql) {
    return false;
  }
  return (await sql.findUserById(userId)) != null;
}
