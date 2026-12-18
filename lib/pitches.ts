/**
 * Pitch links (V1-PLAN-2026-12 §8): one link per brand pitch at
 * `/k/[handle]/[slug]`. Slug = brand name + 13 random base32 characters (65 bits), unique and
 * unguessable. SQL only (postgres.js over Hyperdrive) — with no Hyperdrive
 * binding `resolvePitchStore` is null and every pitch surface stays off.
 */

import type { HiddenKitAccess } from "./hidden-kit-kv";
import { readHyperdriveBinding, resolveHasHyperdrive } from "./hyperdrive";
import { createPostgresExecutor, type SqlExecutor, type SqlQueryRow } from "./postgres";
import { kitPath } from "./kit";
import { normalizePitchQuote, parseQuoteInput, type PitchQuote } from "./pitch-quote";

export type Pitch = {
  id: string;
  user_id: string;
  brand_name: string;
  slug: string;
  note: string | null;
  /** `YYYY-MM-DD` or null. */
  valid_until: string | null;
  created_at: string;
  archived_at: string | null;
  /** Prices for this brand (db/019). Null → the kit's rates. */
  quote: PitchQuote | null;
};

export type PitchViewRow = {
  id: string;
  pitch_id: string;
  user_id: string;
  started_at: string;
  last_seen_at: string;
  dwell_ms: number;
  sections: string[];
  country: string | null;
  device: string | null;
  referrer_host: string | null;
  /** Null once the visit is past the 30-minute merge window. */
  visitor_hash: string | null;
  counted: boolean;
  filtered_reason: string | null;
};

export const BRAND_NAME_MAX = 80;
export const NOTE_MAX = 500;
/** 13 base32 chars = 65 bits: not guessable even with the brand name known. */
export const SLUG_SUFFIX_LENGTH = 13;
const SLUG_BASE_MAX = 40;
/** Base32 without look-alikes (no l, o, 0, 1). 32 symbols → 5 bits each, no bias. */
const SLUG_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

// ── Slugs ────────────────────────────────────────────────────────────────

/** `Glossier & Co.` → `glossier-co`. Empty when nothing usable is left. */
export function slugBase(brandName: string): string {
  return brandName
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_BASE_MAX)
    .replace(/-+$/g, "");
}

/** Uniform random `[a-z0-9]{n}` from crypto.getRandomValues (rejection sampling, no modulo bias). */
export function randomSuffix(n: number = SLUG_SUFFIX_LENGTH): string {
  const out: string[] = [];
  const limit = 256 - (256 % SLUG_ALPHABET.length);
  while (out.length < n) {
    const bytes = crypto.getRandomValues(new Uint8Array(n * 2));
    for (const b of bytes) {
      if (b < limit && out.length < n) out.push(SLUG_ALPHABET[b % SLUG_ALPHABET.length]!);
    }
  }
  return out.join("");
}

export function makePitchSlug(brandName: string, suffix: string = randomSuffix()): string {
  const base = slugBase(brandName) || "pitch";
  return `${base}-${suffix}`;
}

export const PITCH_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-km-np-z2-9]{13}$/;

export function isPitchSlug(value: string): boolean {
  return value.length <= SLUG_BASE_MAX + 1 + SLUG_SUFFIX_LENGTH && PITCH_SLUG_PATTERN.test(value);
}

// ── Create input ─────────────────────────────────────────────────────────

export type PitchInput = {
  brand_name: string;
  note: string | null;
  valid_until: string | null;
  /** Undefined on update = keep the stored quote; null = clear it. */
  quote?: PitchQuote | null;
};

export type PitchInputError =
  | "invalid_body"
  | "brand_required"
  | "brand_too_long"
  | "note_too_long"
  | "invalid_valid_until"
  | "invalid_quote";

/** Valid-until day 00:00 UTC → the moment the link expires: 12:00 UTC the next day (36 hours). */
const PITCH_EXPIRES_AFTER_DAY_START_MS = 36 * 60 * 60 * 1000;

/**
 * Past its date. `valid_until` is a calendar day (`YYYY-MM-DD`, no time). A pitch valid through a day
 * must work for that whole day wherever the brand is, so the link expires at **12:00 UTC on the day
 * after**, when that day has ended in every time zone (UTC−12 ends it at 12:00 UTC the next day).
 * Product Designer, 2026-12-18 (was 00:00 UTC the day after). No date, or not a real day → never past it.
 * One rule for the pitch page (`loadPitchPage`) and the view beacon (`recordBeacon`, opens and
 * heartbeats alike): a link that shows "This link has expired" never records a view.
 */
export function pitchPastValidUntil(validUntil: string | null, now: Date): boolean {
  if (!validUntil) return false;
  const dayStart = Date.parse(`${validUntil}T00:00:00.000Z`);
  if (Number.isNaN(dayStart)) return false;
  return now.getTime() >= dayStart + PITCH_EXPIRES_AFTER_DAY_START_MS;
}

function isIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parsePitchInput(body: unknown): { ok: true; input: PitchInput } | { ok: false; error: PitchInputError } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "invalid_body" };
  const rec = body as Record<string, unknown>;
  if (typeof rec.brand_name !== "string") return { ok: false, error: "brand_required" };
  const brand = rec.brand_name.replace(/\s+/g, " ").trim();
  if (!brand) return { ok: false, error: "brand_required" };
  if (brand.length > BRAND_NAME_MAX) return { ok: false, error: "brand_too_long" };

  let note: string | null = null;
  if (rec.note != null) {
    if (typeof rec.note !== "string") return { ok: false, error: "invalid_body" };
    note = rec.note.trim() || null;
    if (note && note.length > NOTE_MAX) return { ok: false, error: "note_too_long" };
  }

  let validUntil: string | null = null;
  if (rec.valid_until != null && rec.valid_until !== "") {
    if (typeof rec.valid_until !== "string" || !isIsoDay(rec.valid_until)) {
      return { ok: false, error: "invalid_valid_until" };
    }
    validUntil = rec.valid_until;
  }
  const quote = parseQuoteInput(rec.quote);
  if (!quote.ok) return { ok: false, error: quote.error };
  return {
    ok: true,
    input: { brand_name: brand, note, valid_until: validUntil, ...(quote.quote !== undefined ? { quote: quote.quote } : {}) },
  };
}

// ── Store ────────────────────────────────────────────────────────────────

export type NewPitchView = Omit<PitchViewRow, "id">;

export type PitchStore = {
  /** Inserts with a fresh slug; null when `slug` is already taken (caller retries). */
  insertPitch(userId: string, input: PitchInput, slug: string, now: string): Promise<Pitch | null>;
  listPitches(userId: string): Promise<Pitch[]>;
  findBySlug(slug: string): Promise<Pitch | null>;
  /** Owner-scoped: false when the pitch is not this user's. Idempotent. */
  archivePitch(userId: string, pitchId: string, now: string): Promise<Pitch | null>;
  /** Owner-scoped undo of archive. Null when not this user's. */
  unarchivePitch(userId: string, pitchId: string): Promise<Pitch | null>;
  /** Owner-scoped edit of brand, note, valid-until and (when given) the quote. Slug never changes. */
  updatePitch(userId: string, pitchId: string, input: PitchInput): Promise<Pitch | null>;
  /** Latest view row for this visitor on this pitch with `last_seen_at >= since`. */
  /** Latest visit with any of `visitorHashes` (today's and, near midnight, yesterday's). */
  findRecentVisit(pitchId: string, visitorHashes: readonly string[], since: string): Promise<PitchViewRow | null>;
  /**
   * Insert a visit, or merge into the live one with the same (pitch_id,
   * visitor_hash) — one statement over a partial unique index, so concurrent
   * opens cannot create two visits. `inserted` is false on a merge.
   */
  insertView(row: NewPitchView): Promise<{ view: PitchViewRow; inserted: boolean }>;
  /** Atomic: dwell is added in SQL and sections are unioned in SQL. */
  touchVisit(id: string, patch: { last_seen_at: string; add_dwell_ms: number; sections: string[] }): Promise<void>;
  /** Null `visitor_hash` on this pitch's visits idle since before `before`. */
  scrubVisitorHashes(pitchId: string, before: string): Promise<void>;
  /** Rows (counted or filtered) for this pitch started at or after `since`. */
  countViewsSince(pitchId: string, since: string): Promise<number>;
  /** Every view row for the owner's pitches, newest first. */
  viewsForUser(userId: string): Promise<PitchViewRow[]>;
};

const PITCH_COLUMNS = "id, user_id, brand_name, slug, note, valid_until, created_at, archived_at, quote";
const VIEW_COLUMNS =
  "id, pitch_id, user_id, started_at, last_seen_at, dwell_ms, sections, country, device, referrer_host, visitor_hash, counted, filtered_reason";

export const INSERT_PITCH_SQL = `
INSERT INTO pitches (id, user_id, brand_name, slug, note, valid_until, created_at, quote)
VALUES ($1, $2, $3, $4, $5, $6::date, $7::timestamptz, $8::text::jsonb)
ON CONFLICT (slug) DO NOTHING
RETURNING ${PITCH_COLUMNS}
`.trim();

export const LIST_PITCHES_SQL = `SELECT ${PITCH_COLUMNS} FROM pitches WHERE user_id = $1 ORDER BY created_at DESC`;
export const FIND_PITCH_SQL = `SELECT ${PITCH_COLUMNS} FROM pitches WHERE slug = $1`;
export const ARCHIVE_PITCH_SQL = `
UPDATE pitches SET archived_at = COALESCE(archived_at, $3::timestamptz)
WHERE id = $2 AND user_id = $1
RETURNING ${PITCH_COLUMNS}
`.trim();
export const UNARCHIVE_PITCH_SQL = `
UPDATE pitches SET archived_at = NULL
WHERE id = $2 AND user_id = $1
RETURNING ${PITCH_COLUMNS}
`.trim();
/** $6 = true: replace the quote with $7 (null clears it); false: keep it. */
export const UPDATE_PITCH_SQL = `
UPDATE pitches SET brand_name = $3, note = $4, valid_until = $5::date,
  quote = CASE WHEN $6::boolean THEN $7::text::jsonb ELSE quote END
WHERE id = $2 AND user_id = $1
RETURNING ${PITCH_COLUMNS}
`.trim();
export const FIND_RECENT_VISIT_SQL = `
SELECT ${VIEW_COLUMNS} FROM pitch_views
WHERE pitch_id = $1 AND visitor_hash = ANY($2::text[]) AND last_seen_at >= $3::timestamptz
ORDER BY last_seen_at DESC LIMIT 1
`.trim();
export const INSERT_VIEW_SQL = `
INSERT INTO pitch_views (id, pitch_id, user_id, started_at, last_seen_at, dwell_ms, sections, country, device, referrer_host, visitor_hash, counted, filtered_reason)
VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7::text::jsonb, $8, $9, $10, $11, $12, $13)
ON CONFLICT (pitch_id, visitor_hash) WHERE visitor_hash IS NOT NULL DO UPDATE SET
  last_seen_at = GREATEST(pitch_views.last_seen_at, EXCLUDED.last_seen_at),
  dwell_ms = pitch_views.dwell_ms + EXCLUDED.dwell_ms,
  sections = (
    SELECT COALESCE(jsonb_agg(DISTINCT s), '[]'::jsonb)
    FROM jsonb_array_elements_text(pitch_views.sections || EXCLUDED.sections) AS t(s)
  )
RETURNING ${VIEW_COLUMNS}, (xmax = 0) AS inserted
`.trim();
export const TOUCH_VISIT_SQL = `
UPDATE pitch_views SET
  last_seen_at = GREATEST(last_seen_at, $2::timestamptz),
  dwell_ms = dwell_ms + $3,
  sections = (
    SELECT COALESCE(jsonb_agg(DISTINCT s), '[]'::jsonb)
    FROM jsonb_array_elements_text(sections || $4::text::jsonb) AS t(s)
  )
WHERE id = $1
`.trim();
export const SCRUB_VISITOR_HASHES_SQL = `
UPDATE pitch_views SET visitor_hash = NULL
WHERE pitch_id = $1 AND visitor_hash IS NOT NULL AND last_seen_at < $2::timestamptz
`.trim();
export const COUNT_VIEWS_SINCE_SQL = `SELECT count(*)::int AS n FROM pitch_views WHERE pitch_id = $1 AND started_at >= $2::timestamptz`;
export const VIEWS_FOR_USER_SQL = `SELECT ${VIEW_COLUMNS} FROM pitch_views WHERE user_id = $1 ORDER BY started_at DESC`;

function iso(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function day(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function mapPitch(row: SqlQueryRow): Pitch {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    brand_name: String(row.brand_name),
    slug: String(row.slug),
    note: row.note == null ? null : String(row.note),
    valid_until: day(row.valid_until),
    created_at: iso(row.created_at) ?? "",
    archived_at: iso(row.archived_at),
    quote: normalizePitchQuote(row.quote),
  };
}

function sectionsFrom(value: unknown): string[] {
  const parsed = typeof value === "string" ? safeJson(value) : value;
  return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : [];
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function mapView(row: SqlQueryRow): PitchViewRow {
  return {
    id: String(row.id),
    pitch_id: String(row.pitch_id),
    user_id: String(row.user_id),
    started_at: iso(row.started_at) ?? "",
    last_seen_at: iso(row.last_seen_at) ?? "",
    dwell_ms: Number(row.dwell_ms) || 0,
    sections: sectionsFrom(row.sections),
    country: row.country == null ? null : String(row.country),
    device: row.device == null ? null : String(row.device),
    referrer_host: row.referrer_host == null ? null : String(row.referrer_host),
    visitor_hash: row.visitor_hash == null ? null : String(row.visitor_hash),
    counted: row.counted === true,
    filtered_reason: row.filtered_reason == null ? null : String(row.filtered_reason),
  };
}

export function createSqlPitchStore(sql: SqlExecutor): PitchStore {
  return {
    async insertPitch(userId, input, slug, now) {
      const rows = await sql.query(INSERT_PITCH_SQL, [
        crypto.randomUUID(), userId, input.brand_name, slug, input.note, input.valid_until, now,
        input.quote ? JSON.stringify(input.quote) : null,
      ]);
      return rows[0] ? mapPitch(rows[0]) : null;
    },
    async listPitches(userId) {
      return (await sql.query(LIST_PITCHES_SQL, [userId])).map(mapPitch);
    },
    async findBySlug(slug) {
      const rows = await sql.query(FIND_PITCH_SQL, [slug]);
      return rows[0] ? mapPitch(rows[0]) : null;
    },
    async archivePitch(userId, pitchId, now) {
      const rows = await sql.query(ARCHIVE_PITCH_SQL, [userId, pitchId, now]);
      return rows[0] ? mapPitch(rows[0]) : null;
    },
    async unarchivePitch(userId, pitchId) {
      const rows = await sql.query(UNARCHIVE_PITCH_SQL, [userId, pitchId]);
      return rows[0] ? mapPitch(rows[0]) : null;
    },
    async updatePitch(userId, pitchId, input) {
      const rows = await sql.query(UPDATE_PITCH_SQL, [
        userId, pitchId, input.brand_name, input.note, input.valid_until,
        input.quote !== undefined, input.quote ? JSON.stringify(input.quote) : null,
      ]);
      return rows[0] ? mapPitch(rows[0]) : null;
    },
    async findRecentVisit(pitchId, visitorHashes, since) {
      const rows = await sql.query(FIND_RECENT_VISIT_SQL, [pitchId, [...visitorHashes], since]);
      return rows[0] ? mapView(rows[0]) : null;
    },
    async insertView(row) {
      const rows = await sql.query(INSERT_VIEW_SQL, [
        crypto.randomUUID(), row.pitch_id, row.user_id, row.started_at, row.last_seen_at, row.dwell_ms,
        JSON.stringify(row.sections), row.country, row.device, row.referrer_host, row.visitor_hash,
        row.counted, row.filtered_reason,
      ]);
      return { view: mapView(rows[0]!), inserted: rows[0]!.inserted === true };
    },
    async touchVisit(id, patch) {
      await sql.query(TOUCH_VISIT_SQL, [id, patch.last_seen_at, patch.add_dwell_ms, JSON.stringify(patch.sections)]);
    },
    async scrubVisitorHashes(pitchId, before) {
      await sql.query(SCRUB_VISITOR_HASHES_SQL, [pitchId, before]);
    },
    async countViewsSince(pitchId, since) {
      const rows = await sql.query(COUNT_VIEWS_SINCE_SQL, [pitchId, since]);
      return Number(rows[0]?.n ?? 0) || 0;
    },
    async viewsForUser(userId) {
      return (await sql.query(VIEWS_FOR_USER_SQL, [userId])).map(mapView);
    },
  };
}

// ── Memory twin (tests) ──────────────────────────────────────────────────

export type MemoryPitchStore = PitchStore & { pitches: Map<string, Pitch>; views: Map<string, PitchViewRow> };

export function createMemoryPitchStore(): MemoryPitchStore {
  const pitches = new Map<string, Pitch>();
  const views = new Map<string, PitchViewRow>();
  return {
    pitches,
    views,
    async insertPitch(userId, input, slug, now) {
      if ([...pitches.values()].some((p) => p.slug === slug)) return null;
      const pitch: Pitch = {
        id: crypto.randomUUID(),
        user_id: userId,
        brand_name: input.brand_name,
        note: input.note,
        valid_until: input.valid_until,
        quote: input.quote ?? null,
        slug,
        created_at: now,
        archived_at: null,
      };
      pitches.set(pitch.id, pitch);
      return { ...pitch };
    },
    async listPitches(userId) {
      return [...pitches.values()]
        .filter((p) => p.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((p) => ({ ...p }));
    },
    async findBySlug(slug) {
      const found = [...pitches.values()].find((p) => p.slug === slug);
      return found ? { ...found } : null;
    },
    async archivePitch(userId, pitchId, now) {
      const pitch = pitches.get(pitchId);
      if (!pitch || pitch.user_id !== userId) return null;
      pitch.archived_at ??= now;
      return { ...pitch };
    },
    async unarchivePitch(userId, pitchId) {
      const pitch = pitches.get(pitchId);
      if (!pitch || pitch.user_id !== userId) return null;
      pitch.archived_at = null;
      return { ...pitch };
    },
    async updatePitch(userId, pitchId, input) {
      const pitch = pitches.get(pitchId);
      if (!pitch || pitch.user_id !== userId) return null;
      pitch.brand_name = input.brand_name;
      pitch.note = input.note;
      pitch.valid_until = input.valid_until;
      if (input.quote !== undefined) pitch.quote = input.quote;
      return { ...pitch };
    },
    async findRecentVisit(pitchId, visitorHashes, since) {
      const rows = [...views.values()]
        .filter(
          (v) =>
            v.pitch_id === pitchId &&
            v.visitor_hash != null &&
            visitorHashes.includes(v.visitor_hash) &&
            v.last_seen_at >= since,
        )
        .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at));
      return rows[0] ? { ...rows[0], sections: [...rows[0].sections] } : null;
    },
    async insertView(row) {
      // Same contract as the partial unique index: one live row per (pitch, hash).
      const live = [...views.values()].find(
        (v) => row.visitor_hash != null && v.pitch_id === row.pitch_id && v.visitor_hash === row.visitor_hash,
      );
      if (live) {
        live.last_seen_at = live.last_seen_at > row.last_seen_at ? live.last_seen_at : row.last_seen_at;
        live.dwell_ms += row.dwell_ms;
        live.sections = [...new Set([...live.sections, ...row.sections])];
        return { view: { ...live, sections: [...live.sections] }, inserted: false };
      }
      const saved = { ...row, id: crypto.randomUUID(), sections: [...row.sections] };
      views.set(saved.id, saved);
      return { view: { ...saved }, inserted: true };
    },
    async touchVisit(id, patch) {
      const row = views.get(id);
      if (!row) return;
      row.last_seen_at = row.last_seen_at > patch.last_seen_at ? row.last_seen_at : patch.last_seen_at;
      row.dwell_ms += patch.add_dwell_ms;
      row.sections = [...new Set([...row.sections, ...patch.sections])];
    },
    async scrubVisitorHashes(pitchId, before) {
      for (const v of views.values()) {
        if (v.pitch_id === pitchId && v.visitor_hash != null && v.last_seen_at < before) v.visitor_hash = null;
      }
    },
    async countViewsSince(pitchId, since) {
      return [...views.values()].filter((v) => v.pitch_id === pitchId && v.started_at >= since).length;
    },
    async viewsForUser(userId) {
      return [...views.values()]
        .filter((v) => v.user_id === userId)
        .sort((a, b) => b.started_at.localeCompare(a.started_at))
        .map((v) => ({ ...v }));
    },
  };
}

let injected: PitchStore | null | undefined;

export function setPitchStoreForTests(store: PitchStore | null | undefined): void {
  injected = store;
}

/**
 * Local development only: `next dev` with PITCHKIT_DEV_MEMORY_PITCHES=1 and no
 * Hyperdrive gets one in-memory pitch store (lost on restart), so the Pitches
 * tab and pitch pages can be checked in a browser. Never in a production build.
 */
export function devMemoryPitchesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === "development" && env.PITCHKIT_DEV_MEMORY_PITCHES === "1";
}

function devMemoryPitchStore(): PitchStore {
  const g = globalThis as { __pitchkitDevPitches?: PitchStore };
  g.__pitchkitDevPitches ??= createMemoryPitchStore();
  return g.__pitchkitDevPitches;
}

/** SQL pitch store when Hyperdrive is bound, else null (pitch links off). */
export async function resolvePitchStore(access: HiddenKitAccess = "page"): Promise<PitchStore | null> {
  if (injected !== undefined) return injected;
  if (!(await resolveHasHyperdrive(access))) return devMemoryPitchesEnabled() ? devMemoryPitchStore() : null;
  const binding = await readHyperdriveBinding(access);
  return binding ? createSqlPitchStore(createPostgresExecutor(binding.connectionString)) : null;
}

// ── Owner actions ────────────────────────────────────────────────────────

const SLUG_ATTEMPTS = 5;

/** Creates a pitch with a fresh unguessable slug; retries on the (rare) collision. */
export async function createPitch(
  store: PitchStore,
  userId: string,
  input: PitchInput,
  now: Date = new Date(),
  suffix: () => string = randomSuffix,
): Promise<Pitch | null> {
  for (let i = 0; i < SLUG_ATTEMPTS; i++) {
    const pitch = await store.insertPitch(userId, input, makePitchSlug(input.brand_name, suffix()), now.toISOString());
    if (pitch) return pitch;
  }
  return null;
}

/** Public path for a pitch link. */
export function pitchPath(handle: string, slug: string): string {
  return `${kitPath(handle)}/${slug}`;
}
