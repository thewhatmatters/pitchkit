/**
 * Persist Graph poll snapshots.
 * Hyperdrive bound → SQL is preferred SoT for users / media (DATA.md columns).
 * If SQL write fails or the SQL store is missing, fall back to KV `HIDDEN_KIT`
 * under `graph:` keys (same as pre-Hyperdrive). Never refuse KV solely because
 * Hyperdrive is bound. False only when both writes fail / KV is missing.
 * `reach_series` + audience stay on the kit payload, not SQL — stored as
 * `graph:payload:` extras when SQL owns the rows. Kit profile (intro, past
 * brands, theme) lives in SQL `kit_profile` when SQL owns the user; KV-only
 * creators move to SQL on their first read once Hyperdrive is bound.
 */

import type { RankedShare } from "./audience";
import {
  hiddenKitKey,
  readHiddenKitBinding,
  resolveHiddenKitStore,
  type HiddenKitAccess,
  type HiddenKitNamespace,
} from "./hidden-kit-kv";
import {
  EMPTY_KIT_PROFILE,
  kitProfileFromUnknown,
  normalizeIntro,
  normalizePastBrands,
  applyKitProfilePatch,
  normalizeKitDetails,
  normalizeTheme,
  SEED_INTRO,
  SEED_PAST_BRANDS,
  type KitDetails,
  type KitProfile,
  type KitProfilePatch,
  type PastBrand,
  type PitchKitTheme,
} from "./kit-profile";
import type { ReachFollowType } from "./reach-follow-type";
import { normalizeRateCard, type RateCard } from "./rate-card";
import { readStoredReachSeries, REACH_SERIES_KEYS, type ReachPoint, type ReachSeriesKeys } from "./reach-series";
import type { Media, User } from "./schema";
import { DEMO_HANDLE, seedOwnerMedia, seedReachSeries, seedUsers } from "./seed";
import { resolveSqlStore, type SqlStore } from "./sql-store";

export const GRAPH_USER_PREFIX = "graph:id:";
export const GRAPH_HANDLE_PREFIX = "graph:handle:";
export const GRAPH_IG_PREFIX = "graph:ig:";
export const GRAPH_PAYLOAD_PREFIX = "graph:payload:";
/** Switch Instagram: `graph:parked:<accountId>` → JSON array of parked kit user ids (KV twin of `users.parked_by`). */
export const GRAPH_PARKED_PREFIX = "graph:parked:";
/**
 * Instagram app-scoped ID aliases (Meta review 5.4). `graph:igapp:<appScopedId>` →
 * the professional-account ID (`ig_user_id`); `graph:igapp-of:<igUserId>` → the
 * app-scoped ID, so erase can find the alias from the ID it knows. The pair never
 * changes for one Instagram account in this app, so a Switch Instagram needs no
 * move. Written on every snapshot write that knows the ID (SQL or KV path);
 * SQL `users.ig_app_scoped_id` (db/023) is the durable twin once applied.
 */
export const GRAPH_IG_APP_PREFIX = "graph:igapp:";
export const GRAPH_IG_APP_OF_PREFIX = "graph:igapp-of:";

export type AudienceMixes = {
  country: RankedShare[];
  city: RankedShare[];
  age: RankedShare[];
  gender: RankedShare[];
};

export const EMPTY_AUDIENCE: AudienceMixes = {
  country: [],
  city: [],
  age: [],
  gender: [],
};

export type GraphSnapshot = {
  user: User;
  media: Media[];
  reach_series: ReachPoint[];
  /** How `reach_series` days are keyed (`measured_day`); absent on series stored before the fix. */
  reach_series_keys?: ReachSeriesKeys;
  audience: AudienceMixes;
  polled_at: string;
  /** Pitchkit-owned intro. Optional on disk — parse stays tolerant. */
  intro?: string | null;
  /** Ordered `{ id, name, logo_key?, result_label? }`. Optional on disk — parse stays tolerant. */
  past_brands?: PastBrand[];
  /** Public kit appearance. Optional on disk — parse stays tolerant. */
  theme?: PitchKitTheme;
  /** Contact email, topics, city, reply note. Optional on disk — parse stays tolerant. */
  details?: KitDetails;
  /** Creator rates (KV-only creators; SQL owners keep `rate_cards`). */
  rate_card?: RateCard | null;
  /** Account reach by follow type (Insights `breakdown=follow_type`). Payload extra. */
  reach_follow_type?: ReachFollowType | null;
};

function snapshotKey(userId: string): string {
  return `${GRAPH_USER_PREFIX}${userId}`;
}

function handleKey(handle: string): string {
  return `${GRAPH_HANDLE_PREFIX}${handle}`;
}

function igKey(igUserId: string): string {
  return `${GRAPH_IG_PREFIX}${igUserId}`;
}

export function igAppKey(appScopedId: string): string {
  return `${GRAPH_IG_APP_PREFIX}${appScopedId}`;
}

export function igAppOfKey(igUserId: string): string {
  return `${GRAPH_IG_APP_OF_PREFIX}${igUserId}`;
}

/** Best effort; never throws. Same KV binding as the snapshot. */
export async function writeIgAppScopedAlias(
  igUserId: string,
  appScopedId: string,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  try {
    const ns = await readHiddenKitBinding(access);
    if (!ns) return false;
    if ((await ns.get(igAppKey(appScopedId))) !== igUserId) await ns.put(igAppKey(appScopedId), igUserId);
    if ((await ns.get(igAppOfKey(igUserId))) !== appScopedId) await ns.put(igAppOfKey(igUserId), appScopedId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Store the app-scoped ID for a creator: SQL column (db/023; tolerant, false before
 * it is applied) and the KV alias. Never throws and never fails the caller's write.
 */
export async function recordIgAppScopedId(
  user: Pick<User, "id" | "ig_user_id">,
  appScopedId: string,
  access: HiddenKitAccess = "route",
  sql?: SqlStore | null,
): Promise<{ sql: boolean; kv: boolean }> {
  let sqlOk = false;
  try {
    const store = sql === undefined ? await resolveSqlStore(access) : sql;
    if (store && (await store.findUserById(user.id))) sqlOk = await store.setIgAppScopedId(user.id, appScopedId);
  } catch {
    sqlOk = false;
  }
  const kv = await writeIgAppScopedAlias(user.ig_user_id, appScopedId, access);
  return { sql: sqlOk, kv };
}

function payloadKey(userId: string): string {
  return `${GRAPH_PAYLOAD_PREFIX}${userId}`;
}

export type GraphPayloadExtras = {
  reach_series: ReachPoint[];
  reach_series_keys?: ReachSeriesKeys;
  audience: AudienceMixes;
  polled_at: string;
  intro?: string | null;
  past_brands?: PastBrand[];
  theme?: PitchKitTheme;
  details?: KitDetails;
  reach_follow_type?: ReachFollowType | null;
};

function extrasFromSnapshot(snapshot: GraphSnapshot): GraphPayloadExtras {
  const profile = kitProfileFromUnknown(snapshot.intro, snapshot.past_brands, snapshot.theme, snapshot.details);
  return {
    reach_series: snapshot.reach_series,
    reach_series_keys: REACH_SERIES_KEYS,
    audience: snapshot.audience,
    polled_at: snapshot.polled_at,
    ...(snapshot.reach_follow_type ? { reach_follow_type: snapshot.reach_follow_type } : {}),
    intro: profile.intro,
    past_brands: profile.past_brands,
    theme: profile.theme,
    details: profile.details,
  };
}

function emptyExtras(polledAt = ""): GraphPayloadExtras {
  return {
    reach_series: [],
    audience: EMPTY_AUDIENCE,
    polled_at: polledAt,
    intro: null,
    past_brands: [],
    theme: EMPTY_KIT_PROFILE.theme,
    details: EMPTY_KIT_PROFILE.details,
  };
}

function isPayloadExtras(value: unknown): value is GraphPayloadExtras {
  if (!value || typeof value !== "object") {
    return false;
  }
  const row = value as GraphPayloadExtras;
  return (
    Array.isArray(row.reach_series) &&
    row.audience != null &&
    typeof row.polled_at === "string"
  );
}

function parsePayloadExtras(raw: string | null): GraphPayloadExtras | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPayloadExtras(parsed)) return null;
    // Read-side only: an unmarked (older) series is keyed one day late; nothing in storage changes here.
    return { ...parsed, reach_series: readStoredReachSeries(parsed.reach_series, parsed.reach_series_keys), reach_series_keys: REACH_SERIES_KEYS };
  } catch {
    return null;
  }
}

async function readPayloadExtras(
  userId: string,
  access: HiddenKitAccess,
  fallbackPolledAt: string,
): Promise<GraphPayloadExtras> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return emptyExtras(fallbackPolledAt);
  }
  return parsePayloadExtras(await ns.get(payloadKey(userId))) ?? emptyExtras(fallbackPolledAt);
}

async function writePayloadExtras(
  userId: string,
  extras: GraphPayloadExtras,
  access: HiddenKitAccess,
): Promise<void> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return;
  }
  try {
    await ns.put(payloadKey(userId), JSON.stringify(extras));
  } catch {
    // Payload extras are not SQL. Kit still loads users/media.
  }
}

function snapshotFromSql(
  user: User,
  media: Media[],
  extras: GraphPayloadExtras,
  sqlProfile: KitProfile | null,
  rateCard: RateCard | null = null,
): GraphSnapshot {
  // SQL `kit_profile` is the SoT. KV extras only cover rows written before db/008.
  const profile =
    sqlProfile ?? kitProfileFromUnknown(extras.intro, extras.past_brands, extras.theme, extras.details);
  return {
    user,
    media,
    reach_series: extras.reach_series,
    ...(extras.reach_series_keys ? { reach_series_keys: extras.reach_series_keys } : {}),
    audience: extras.audience,
    polled_at: extras.polled_at,
    ...(extras.reach_follow_type ? { reach_follow_type: extras.reach_follow_type } : {}),
    intro: profile.intro,
    past_brands: profile.past_brands,
    theme: profile.theme,
    details: profile.details,
    ...(rateCard ? { rate_card: rateCard } : {}),
  };
}

/**
 * Load one SQL-owned creator. When `kit_profile` has no row yet but the KV
 * payload carries intro / past brands / theme (written before db/008), copy
 * them into SQL once — the one-off KV → SQL move for kit profile data.
 */
async function loadSqlSnapshot(
  sql: SqlStore,
  user: User,
  access: HiddenKitAccess,
): Promise<GraphSnapshot> {
  const media = await sql.listMediaByUserId(user.id);
  const extras = await readPayloadExtras(user.id, access, user.connected_at);
  let profile = await sql.readKitProfile(user.id);
  if (!profile && hasProfileFields(extras)) {
    const fromKv = kitProfileFromUnknown(extras.intro, extras.past_brands, extras.theme, extras.details);
    if (await sql.upsertKitProfile(user.id, fromKv)) {
      profile = fromKv;
    }
  }
  // Missing `rate_cards` (pre-db/018) must not break the kit: no rates.
  const rateCard = await sql.readRateCard(user.id).catch(() => null);
  return snapshotFromSql(user, media, extras, profile, rateCard);
}

function hasProfileFields(value: {
  intro?: unknown;
  past_brands?: unknown;
  theme?: unknown;
  details?: unknown;
}): boolean {
  return (
    value.intro !== undefined ||
    value.past_brands !== undefined ||
    value.theme !== undefined ||
    value.details !== undefined
  );
}

/**
 * One-off KV → SQL move for a creator who only has a KV `graph:` snapshot
 * (every live creator while Hyperdrive was parked). Writes users + media
 * (with the KV hidden overlay) + kit_profile into SQL. Runs lazily on the
 * first read once Hyperdrive is bound; also callable directly. The KV keys
 * stay until erase so a failed SQL write never loses data.
 */
export async function migrateKvSnapshotToSql(
  snapshot: GraphSnapshot,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  let sql: SqlStore | null = null;
  let existed = true;
  try {
    sql = await resolveSqlStore(access);
    if (!sql) return false;
    existed = (await sql.findUserById(snapshot.user.id)) != null;
    if (await writeSqlSnapshot(snapshot, access)) return true;
  } catch {
    // fall through to compensation
  }
  // All or nothing: the `users` row is what makes SQL authoritative on later
  // reads, so a half-written move (user but missing posts / profile) is
  // rolled back and the full KV snapshot keeps serving until the next try.
  if (sql && !existed) {
    try {
      await sql.deleteUser(snapshot.user.id);
    } catch {
      // Best effort.
    }
  }
  return false;
}

async function kvSnapshotMigratingToSql(
  snapshot: GraphSnapshot | null,
  access: HiddenKitAccess,
): Promise<GraphSnapshot | null> {
  if (!snapshot) {
    return null;
  }
  if (snapshot.user.parked_by) {
    // A parked kit stays where it is until it is restored (the SQL upsert
    // does not write `parked_by`, so moving it would lose the link).
    return snapshot;
  }
  try {
    const sql = await resolveSqlStore(access);
    if (sql && !(await sql.findUserById(snapshot.user.id))) {
      await migrateKvSnapshotToSql(snapshot, access);
    }
  } catch {
    // Migration is best-effort; the KV snapshot still serves this read.
  }
  return snapshot;
}

async function applyHiddenOverlayFromKv(
  userId: string,
  media: Media[],
  access: HiddenKitAccess,
): Promise<Media[]> {
  const store = await resolveHiddenKitStore(access);
  if (!store) {
    return media;
  }
  const hidden = await store.get(userId);
  if (!hidden) {
    return media;
  }
  return media.map((row) => ({
    ...row,
    hidden_from_kit_at: row.hidden_from_kit_at ?? hidden[row.id] ?? null,
  }));
}

async function writeSqlSnapshot(
  snapshot: GraphSnapshot,
  access: HiddenKitAccess,
): Promise<boolean> {
  try {
    const sql = await resolveSqlStore(access);
    if (!sql) {
      return false;
    }
    const media = await applyHiddenOverlayFromKv(snapshot.user.id, snapshot.media, access);
    if (!(await sql.upsertUser(snapshot.user))) {
      return false;
    }
    if (!(await sql.replaceUserMedia(snapshot.user.id, media))) {
      return false;
    }
    // Kit profile → SQL `kit_profile`. A poll snapshot without profile fields
    // leaves the stored row alone; partial fields merge onto it.
    if (hasProfileFields(snapshot)) {
      const previous = await sql.readKitProfile(snapshot.user.id);
      const profile = kitProfileFromUnknown(
        snapshot.intro !== undefined ? snapshot.intro : previous?.intro,
        snapshot.past_brands !== undefined ? snapshot.past_brands : previous?.past_brands,
        snapshot.theme !== undefined ? snapshot.theme : previous?.theme,
        snapshot.details !== undefined ? snapshot.details : previous?.details,
      );
      if (!(await sql.upsertKitProfile(snapshot.user.id, profile))) {
        return false;
      }
    }
    if (snapshot.rate_card !== undefined) {
      if (!(await sql.replaceRateCard(snapshot.user.id, normalizeRateCard(snapshot.rate_card)))) {
        return false;
      }
    }
    // Best effort: a missing `connections` table (pre-db/007) must not push
    // the kit to the KV fallback.
    await sql.upsertInstagramConnection(snapshot.user);
    // Best effort, its own statement: before db/023 the column is missing and this is a no-op.
    if (snapshot.user.ig_app_scoped_id) {
      await sql.setIgAppScopedId(snapshot.user.id, snapshot.user.ig_app_scoped_id);
      await writeIgAppScopedAlias(snapshot.user.ig_user_id, snapshot.user.ig_app_scoped_id, access);
    }
    // KV payload keeps only reach_series / audience / polled_at now.
    const { intro: _intro, past_brands: _brands, theme: _theme, details: _details, ...extras } =
      extrasFromSnapshot(snapshot);
    void _intro;
    void _brands;
    void _theme;
    void _details;
    await writePayloadExtras(snapshot.user.id, extras, access);
    return true;
  } catch {
    // Thrown DB / overlay errors must not escape writeGraphSnapshot.
    return false;
  }
}

async function readSqlSnapshotByUserId(
  userId: string,
  access: HiddenKitAccess,
): Promise<GraphSnapshot | null> {
  try {
    const sql = await resolveSqlStore(access);
    if (!sql) {
      return null;
    }
    const user = await sql.findUserById(userId);
    if (!user) {
      return null;
    }
    return await loadSqlSnapshot(sql, user, access);
  } catch {
    return null;
  }
}

function isSnapshot(value: unknown): value is GraphSnapshot {
  if (!value || typeof value !== "object") {
    return false;
  }
  const row = value as GraphSnapshot;
  return (
    row.user != null &&
    typeof row.user === "object" &&
    Array.isArray(row.media) &&
    Array.isArray(row.reach_series) &&
    row.audience != null &&
    typeof row.polled_at === "string"
  );
}

function parseSnapshot(raw: string | null): GraphSnapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isSnapshot(parsed)) {
      return null;
    }
    const profile = kitProfileFromUnknown(parsed.intro, parsed.past_brands, parsed.theme, parsed.details);
    return {
      ...parsed,
      // Read-side only: an unmarked (older) series is keyed one day late.
      reach_series: readStoredReachSeries(parsed.reach_series, parsed.reach_series_keys),
      reach_series_keys: REACH_SERIES_KEYS,
      intro: profile.intro,
      past_brands: profile.past_brands,
      theme: profile.theme,
      details: profile.details,
    };
  } catch {
    return null;
  }
}

function mergeKitProfile(
  next: GraphSnapshot,
  previous: GraphSnapshot | null,
): GraphSnapshot {
  const profile = kitProfileFromUnknown(
    next.intro !== undefined ? next.intro : previous?.intro,
    next.past_brands !== undefined ? next.past_brands : previous?.past_brands,
    next.theme !== undefined ? next.theme : previous?.theme,
    next.details !== undefined ? next.details : previous?.details,
  );
  const rateCard = next.rate_card !== undefined ? next.rate_card : previous?.rate_card;
  return {
    ...next,
    ...(rateCard ? { rate_card: rateCard } : {}),
    intro: profile.intro,
    past_brands: profile.past_brands,
    theme: profile.theme,
    details: profile.details,
  };
}

export async function readGraphSnapshot(
  userId: string,
  access: HiddenKitAccess = "page",
): Promise<GraphSnapshot | null> {
  const fromSql = await readSqlSnapshotByUserId(userId, access);
  if (fromSql) {
    return fromSql;
  }
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return null;
  }
  return kvSnapshotMigratingToSql(parseSnapshot(await ns.get(snapshotKey(userId))), access);
}

export async function readGraphSnapshotByHandle(
  handle: string,
  access: HiddenKitAccess = "page",
): Promise<GraphSnapshot | null> {
  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      const user = await sql.findUserByHandle(handle);
      if (user) {
        return await loadSqlSnapshot(sql, user, access);
      }
    }
  } catch {
    // SQL threw — fall through to KV so a KV persist is still resolvable.
  }
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return null;
  }
  const userId = await ns.get(handleKey(handle));
  if (!userId) {
    return null;
  }
  return kvSnapshotMigratingToSql(parseSnapshot(await ns.get(snapshotKey(userId))), access);
}

export async function readGraphSnapshotByIgUserId(
  igUserId: string,
  access: HiddenKitAccess = "page",
): Promise<GraphSnapshot | null> {
  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      const user = await sql.findUserByIgUserId(igUserId);
      if (user) {
        return await loadSqlSnapshot(sql, user, access);
      }
    }
  } catch {
    // SQL threw — fall through to KV.
  }
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return null;
  }
  const userId = await ns.get(igKey(igUserId));
  if (!userId) {
    return null;
  }
  return kvSnapshotMigratingToSql(parseSnapshot(await ns.get(snapshotKey(userId))), access);
}

/**
 * The creator Meta means by an app-scoped ID: SQL `users.ig_app_scoped_id`
 * (db/023), else the KV alias → professional-account ID → the usual lookup.
 */
export async function readGraphSnapshotByIgAppScopedId(
  appScopedId: string,
  access: HiddenKitAccess = "route",
): Promise<GraphSnapshot | null> {
  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      const user = await sql.findUserByIgAppScopedId(appScopedId);
      if (user) {
        return await loadSqlSnapshot(sql, user, access);
      }
    }
  } catch {
    // SQL threw — fall through to the KV alias.
  }
  try {
    const ns = await readHiddenKitBinding(access);
    const igUserId = ns ? await ns.get(igAppKey(appScopedId)) : null;
    return igUserId ? await readGraphSnapshotByIgUserId(igUserId, access) : null;
  } catch {
    return null;
  }
}

/** Meta callbacks: `user_id` may be the professional-account ID or the app-scoped ID. */
export async function readGraphSnapshotByAnyIgId(
  id: string,
  access: HiddenKitAccess = "route",
): Promise<GraphSnapshot | null> {
  return (await readGraphSnapshotByIgUserId(id, access)) ?? (await readGraphSnapshotByIgAppScopedId(id, access));
}

export async function listTakenHandles(access: HiddenKitAccess = "page"): Promise<Set<string>> {
  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      return new Set<string>(["demo", ...(await sql.listHandles())]);
    }
  } catch {
    // SQL threw — seed `demo` only (KV has no list).
  }
  // KV has no list in this binding surface. Taken set is the requested handle
  // plus any snapshot we can resolve — callers also pass seed `demo`.
  void access;
  return new Set<string>(["demo"]);
}

export async function writeGraphSnapshot(
  snapshot: GraphSnapshot,
  access: HiddenKitAccess = "page",
): Promise<boolean> {
  // Every series in memory is keyed by the day it describes (new polls parse that way; older stored
  // series are shifted on read), so each write records that.
  snapshot = { ...snapshot, reach_series_keys: REACH_SERIES_KEYS };
  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      try {
        if (await writeSqlSnapshot(snapshot, access)) {
          return true;
        }
      } catch {
        // SQL upsert threw — still try KV so OAuth can persist.
      }
    }
  } catch {
    // resolveSqlStore / Hyperdrive client threw — still try KV.
  }
  try {
    return await writeKvSnapshot(snapshot, access);
  } catch {
    return false;
  }
}

async function writeKvSnapshot(
  snapshot: GraphSnapshot,
  access: HiddenKitAccess,
): Promise<boolean> {
  const ns = await readHiddenKitBinding(access);
  if (!ns) {
    return false;
  }
  return putSnapshot(ns, snapshot);
}

async function putSnapshot(ns: HiddenKitNamespace, snapshot: GraphSnapshot): Promise<boolean> {
  try {
    const previous = parseSnapshot(await ns.get(snapshotKey(snapshot.user.id)));
    if (previous && previous.user.handle !== snapshot.user.handle) {
      await ns.put(handleKey(previous.user.handle), "");
    }
    const merged = mergeKitProfile(snapshot, previous);
    // A write without the app-scoped ID (e.g. a disconnect) keeps the one we had for the same Instagram.
    const appScopedId =
      merged.user.ig_app_scoped_id ??
      (previous?.user.ig_user_id === merged.user.ig_user_id ? previous?.user.ig_app_scoped_id : null) ??
      null;
    const stored = appScopedId ? { ...merged, user: { ...merged.user, ig_app_scoped_id: appScopedId } } : merged;
    await ns.put(snapshotKey(snapshot.user.id), JSON.stringify(stored));
    await ns.put(handleKey(snapshot.user.handle), snapshot.user.id);
    await ns.put(igKey(snapshot.user.ig_user_id), snapshot.user.id);
    if (appScopedId) {
      await ns.put(igAppKey(appScopedId), snapshot.user.ig_user_id);
      await ns.put(igAppOfKey(snapshot.user.ig_user_id), appScopedId);
    }
    return true;
  } catch {
    return false;
  }
}

/** Taken handles from seed + a candidate we already know about. */
export function takenHandlesWith(extra: Iterable<string>): Set<string> {
  return new Set(["demo", ...extra]);
}

/** Stamp disconnect on the user row and drop stored Graph tokens. */
export function markUserDisconnected(user: User, at: string): User {
  return {
    ...user,
    disconnected_at: at,
    token_encrypted: null,
    refresh_encrypted: null,
    token_expires_at: null,
  };
}

export function disconnectGraphSnapshot(snapshot: GraphSnapshot, at: string): GraphSnapshot {
  return {
    ...snapshot,
    user: markUserDisconnected(snapshot.user, at),
  };
}

export function snapshotKitProfile(snapshot: GraphSnapshot | null | undefined): KitProfile {
  if (!snapshot) {
    return { ...EMPTY_KIT_PROFILE };
  }
  return kitProfileFromUnknown(snapshot.intro, snapshot.past_brands, snapshot.theme, snapshot.details);
}

/**
 * Owner profile save as a patch: fields missing from `patch` keep their stored
 * value. SQL `kit_profile` when SQL owns the user; otherwise the KV Graph
 * snapshot. Demo without a snapshot starts from the frozen seed profile.
 * Returns the profile as written, or null when nothing could be stored.
 */
export async function patchOwnerKitProfile(
  session: { handle: string; userId: string },
  patch: KitProfilePatch,
  access: HiddenKitAccess = "route",
): Promise<KitProfile | null> {
  try {
    const sql = await resolveSqlStore(access);
    if (sql && (await sql.findUserById(session.userId))) {
      const stored = (await sql.readKitProfile(session.userId)) ?? { ...EMPTY_KIT_PROFILE };
      const next = applyKitProfilePatch(stored, patch);
      return (await sql.upsertKitProfile(session.userId, next)) ? next : null;
    }
  } catch {
    // SQL threw — fall through to the snapshot path (KV fallback).
  }
  const existing =
    (await readGraphSnapshot(session.userId, access)) ??
    (await readGraphSnapshotByHandle(session.handle, access));
  if (existing) {
    const next = applyKitProfilePatch(snapshotKitProfile(existing), patch);
    return (await writeGraphSnapshot({ ...existing, ...next }, access)) ? next : null;
  }
  if (session.handle !== DEMO_HANDLE) {
    return null;
  }
  const seedUser = seedUsers.find((row) => row.id === session.userId) ?? seedUsers[0];
  if (!seedUser) {
    return null;
  }
  const seedProfile: KitProfile = { ...EMPTY_KIT_PROFILE, intro: SEED_INTRO, past_brands: [...SEED_PAST_BRANDS] };
  const next = applyKitProfilePatch(seedProfile, patch);
  const written = await writeGraphSnapshot(
    {
      user: seedUser,
      media: seedOwnerMedia.filter((row) => row.user_id === seedUser.id),
      reach_series: seedReachSeries,
      audience: EMPTY_AUDIENCE,
      polled_at: "",
      ...next,
    },
    access,
  );
  return written ? next : null;
}

/** Full-profile save (every field given). */
export async function persistOwnerKitProfile(
  session: { handle: string; userId: string },
  profile: KitProfile,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  return (await patchOwnerKitProfile(session, profile, access)) != null;
}

/**
 * Disconnect Instagram (keep the account): stamp `disconnected_at` and drop the
 * stored token everywhere it lives, keep every history row.
 * - SQL (Hyperdrive owns the user): `users` token columns + `disconnected_at`,
 *   and the `connections` row (`status = disconnected`, token null) the cron reads.
 * - KV `graph:id:<userId>` snapshot: stamped too whenever it exists. A SQL-owned
 *   user can still have the pre-migration KV copy, which holds a token.
 * `graph:handle:` / `graph:ig:` pointers stay so a same-account reconnect finds
 * the row and resumes. Nothing stored → false (seed `demo` stays the public seed).
 */
export async function persistOwnerDisconnect(
  session: { handle: string; userId: string },
  access: HiddenKitAccess = "route",
  at: string = new Date().toISOString(),
): Promise<boolean> {
  let found = false;
  let ok = true;
  try {
    const sql = await resolveSqlStore(access);
    if (sql && (await sql.findUserById(session.userId))) {
      found = true;
      if (!(await sql.disconnectUser(session.userId, at))) ok = false;
    }
  } catch {
    ok = false;
  }
  const ns = await readHiddenKitBinding(access);
  if (ns) {
    try {
      let userId: string | null = session.userId;
      let raw = await ns.get(snapshotKey(userId));
      if (!parseSnapshot(raw)) {
        userId = await ns.get(handleKey(session.handle));
        raw = userId ? await ns.get(snapshotKey(userId)) : null;
      }
      const kv = parseSnapshot(raw);
      if (kv && kv.user.id === session.userId) {
        found = true;
        await ns.put(snapshotKey(kv.user.id), JSON.stringify(disconnectGraphSnapshot(kv, at)));
      }
    } catch {
      ok = false;
    }
  }
  return found && ok;
}

/**
 * Owner rates → SQL `rate_cards` when SQL owns the user; otherwise the KV Graph
 * snapshot's `rate_card`. Demo without a snapshot has nothing to attach to.
 */
export async function persistOwnerRateCard(
  session: { handle: string; userId: string },
  card: RateCard,
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  const clean = normalizeRateCard(card);
  try {
    const sql = await resolveSqlStore(access);
    if (sql && (await sql.findUserById(session.userId))) {
      return sql.replaceRateCard(session.userId, clean);
    }
  } catch {
    // SQL threw — fall through to the snapshot path (KV fallback).
  }
  const existing =
    (await readGraphSnapshot(session.userId, access)) ??
    (await readGraphSnapshotByHandle(session.handle, access));
  if (existing) {
    return writeGraphSnapshot({ ...existing, rate_card: clean }, access);
  }
  if (session.handle !== DEMO_HANDLE) {
    return false;
  }
  // Demo: create the snapshot the same way the profile save does, then attach rates.
  // Keep the demo's frozen intro and brands (what /k/demo shows before any snapshot).
  const seedProfile: KitProfile = { ...EMPTY_KIT_PROFILE, intro: SEED_INTRO, past_brands: [...SEED_PAST_BRANDS] };
  if (!(await persistOwnerKitProfile(session, seedProfile, access))) {
    return false;
  }
  const created = await readGraphSnapshot(session.userId, access);
  return created ? writeGraphSnapshot({ ...created, rate_card: clean }, access) : false;
}

function parkedKey(accountId: string): string {
  return `${GRAPH_PARKED_PREFIX}${accountId}`;
}

async function removeKvKey(ns: HiddenKitNamespace, key: string): Promise<void> {
  if (ns.delete) await ns.delete(key);
  else await ns.put(key, "");
}

function parseIdList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Parked kit user ids for this email account: SQL `users.parked_by` plus the KV
 * index `graph:parked:<accountId>`. Delete account erases each one.
 */
export async function readParkedUserIds(
  accountId: string,
  access: HiddenKitAccess = "route",
): Promise<string[]> {
  const ids = new Set<string>();
  try {
    const sql = await resolveSqlStore(access);
    if (sql) for (const id of await sql.listParkedUserIds(accountId)) ids.add(id);
  } catch {
    // KV index below still answers.
  }
  const ns = await readHiddenKitBinding(access);
  if (ns) {
    try {
      for (const id of parseIdList(await ns.get(parkedKey(accountId)))) ids.add(id);
    } catch {
      // Nothing more to add.
    }
  }
  ids.delete(accountId);
  return [...ids];
}

/**
 * Move one kit's KV keys from `from` to `to`: the `graph:id:` snapshot (user id,
 * media `user_id`, `parked_by` set or cleared), the `graph:handle:` /
 * `graph:ig:` pointers that point at `from`, `graph:payload:` and `hidden:`.
 */
async function moveKvKit(
  ns: HiddenKitNamespace,
  from: string,
  to: string,
  identity: { handle: string; ig_user_id: string } | null,
  parkedBy: string | null,
): Promise<void> {
  const snapshot = parseSnapshot(await ns.get(snapshotKey(from)));
  if (snapshot) {
    const { parked_by: _previous, ...user } = snapshot.user;
    void _previous;
    const moved: GraphSnapshot = {
      ...snapshot,
      user: { ...user, id: to, ...(parkedBy ? { parked_by: parkedBy } : {}) },
      media: snapshot.media.map((row) => ({ ...row, user_id: to })),
    };
    await ns.put(snapshotKey(to), JSON.stringify(moved));
    await removeKvKey(ns, snapshotKey(from));
  }
  const handles = new Set([identity?.handle, snapshot?.user.handle].filter((h): h is string => !!h));
  const igs = new Set([identity?.ig_user_id, snapshot?.user.ig_user_id].filter((i): i is string => !!i));
  for (const key of [...[...handles].map(handleKey), ...[...igs].map(igKey)]) {
    if ((await ns.get(key)) === from) await ns.put(key, to);
  }
  for (const key of [payloadKey, hiddenKitKey]) {
    const raw = await ns.get(key(from));
    if (raw) {
      await ns.put(key(to), raw);
      await removeKvKey(ns, key(from));
    }
  }
}

/**
 * Switch Instagram (keep the account). Called by the OAuth finish once
 * `resolveConnectTarget` allowed it, before the new snapshot is written:
 * - Park: the account's current Instagram — only when it is disconnected —
 *   moves with its whole kit (history, kit profile, rates, pitches, hidden
 *   posts, payload) to a new parked row linked by `parked_by`. Never shown
 *   (disconnected → `/k/<old>` 404s), never polled (no token), handle stays reserved.
 * - Restore: a parked kit of this account (`restoreUserId`) moves back onto the
 *   account row, so reconnecting that Instagram resumes its history.
 * - Claim: a no-login (pre-M1 / leftover seed-id) kit holding the incoming
 *   Instagram (`claimUserId`) moves onto the account row and its row goes, so
 *   the unique `ig_user_id` is free for the new snapshot.
 * SQL rows move in one transaction (`SqlStore.switchInstagram`); KV keys
 * (`graph:` snapshot + pointers, `graph:payload:`, `hidden:`) move too, so a
 * KV-only kit switches the same way. False = refused (still connected) or failed.
 */
export async function switchInstagram(
  input: { accountId: string; restoreUserId: string | null; claimUserId?: string | null },
  access: HiddenKitAccess = "route",
): Promise<boolean> {
  const { accountId, restoreUserId } = input;
  const claimUserId = input.claimUserId ?? null;
  const parkedId = crypto.randomUUID();
  const ns = await readHiddenKitBinding(access);
  const current = await readGraphSnapshot(accountId, access);
  if (current && !current.user.disconnected_at) {
    return false;
  }
  const restoring = restoreUserId ? await readGraphSnapshot(restoreUserId, access) : null;
  if (restoreUserId && restoring?.user.parked_by !== accountId) {
    return false;
  }
  const claiming = claimUserId ? await readGraphSnapshot(claimUserId, access) : null;
  if (claimUserId && (!claiming || claiming.user.parked_by || claimUserId === accountId)) {
    return false;
  }

  try {
    const sql = await resolveSqlStore(access);
    if (sql) {
      const sqlRestore = restoreUserId && (await sql.findUserById(restoreUserId)) ? restoreUserId : null;
      const sqlClaim = claimUserId && (await sql.findUserById(claimUserId)) ? claimUserId : null;
      const sqlHasKit = (await sql.findUserById(accountId)) != null;
      if (
        (sqlHasKit || sqlRestore || sqlClaim) &&
        !(await sql.switchInstagram({ accountId, parkedId, restoreUserId: sqlRestore, claimUserId: sqlClaim }))
      ) {
        return false;
      }
    }
  } catch {
    return false;
  }

  if (!ns) {
    // SQL moved (or there was nothing to move); no KV keys to follow.
    return true;
  }
  try {
    const parked = new Set(parseIdList(await ns.get(parkedKey(accountId))));
    if (current) {
      await moveKvKit(ns, accountId, parkedId, current.user, accountId);
      parked.add(parkedId);
    }
    if (restoreUserId && restoring) {
      await moveKvKit(ns, restoreUserId, accountId, restoring.user, null);
      parked.delete(restoreUserId);
    }
    if (claimUserId && claiming) {
      await moveKvKit(ns, claimUserId, accountId, claiming.user, null);
    }
    await ns.put(parkedKey(accountId), JSON.stringify([...parked]));
    return true;
  } catch {
    return false;
  }
}
