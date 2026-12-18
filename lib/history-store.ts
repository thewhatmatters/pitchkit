/**
 * Storage for the stats-history cron: account_daily, account_monthly,
 * account_audience, media history columns, token state on connections/users.
 * SQL (postgres.js over Hyperdrive) + an in-memory twin for tests.
 */

import type { HiddenKitAccess } from "./hidden-kit-kv";
import { readHyperdriveBinding, resolveHasHyperdrive } from "./hyperdrive";
import { createPostgresExecutor, type SqlExecutor, type SqlQueryRow } from "./postgres";
import type { Media } from "./schema";
import { RELEASE_IG_APP_SCOPED_ID_SQL, SET_IG_APP_SCOPED_ID_SQL } from "./sql-store";
import { DAILY_METRICS, type AccountDaily, type AccountMonthly } from "./snapshots";

export type TokenStatus = "ok" | "expiring" | "dead";

export type HistoryCreator = {
  id: string;
  ig_user_id: string;
  handle: string;
  followers: number;
  token_encrypted: string | null;
  token_expires_at: string | null;
  token_refreshed_at: string | null;
  token_status: TokenStatus;
  last_snapshot_at: string | null;
  history_started_at: string | null;
  disconnected_at: string | null;
};

export type HistoryMedia = Media & { views: number | null; insights_final_at: string | null };

export type AudienceCapture = { captured_on: string; audience: unknown; fetched_at: string };

export type HistoryStore = {
  /**
   * Creators due a poll: last snapshot before `cutoff`, or (with `retry`) last snapshot before
   * `retry.cutoff` while `retry.day` (yesterday, Instagram's day) has no reach yet but the day before
   * it does: yesterday is retried through the morning instead of waiting ~20h for the next poll.
   */
  pollBatch(cutoff: string, limit: number, retry?: PollRetry): Promise<HistoryCreator[]>;
  dailyRows(userId: string, fromDay: string, toDayExclusive: string): Promise<AccountDaily[]>;
  upsertDaily(rows: readonly AccountDaily[]): Promise<void>;
  mediaForUser(userId: string): Promise<HistoryMedia[]>;
  upsertMedia(rows: readonly HistoryMedia[]): Promise<void>;
  lastAudience(userId: string): Promise<AudienceCapture | null>;
  /** Last capture inside `[month, nextMonth)`. */
  audienceInMonth(userId: string, month: string, nextMonth: string): Promise<unknown | null>;
  insertAudience(userId: string, capture: AudienceCapture): Promise<void>;
  closedMonths(userId: string): Promise<{ month: string; closed_at: string }[]>;
  upsertMonthly(row: AccountMonthly): Promise<void>;
  saveToken(
    userId: string,
    token: { token_encrypted: string; token_expires_at: string | null; token_refreshed_at: string },
  ): Promise<void>;
  setTokenStatus(userId: string, status: TokenStatus): Promise<void>;
  markSnapshot(userId: string, at: string, historyStartedAt: string | null): Promise<void>;
  /** Owner History view: every closed month, oldest first. */
  monthlyRows(userId: string): Promise<AccountMonthly[]>;
  /** `users.token_status` (+ last snapshot clock) for the owner banner. Null when no row. */
  ownerState(userId: string): Promise<{ token_status: TokenStatus; last_snapshot_at: string | null; history_started_at: string | null } | null>;
  /**
   * db/023 backfill. `undefined` = the column is missing (before db/023, or any error): the cron
   * then skips the `/me` call. `null` = column present, not stored yet.
   */
  igAppScopedId?(userId: string): Promise<string | null | undefined>;
  /** Tolerant like `SqlStore.setIgAppScopedId`: false before db/023, never throws. */
  setIgAppScopedId?(userId: string, appScopedId: string): Promise<boolean>;
};

export const SELECT_IG_APP_SCOPED_ID_SQL = `SELECT ig_app_scoped_id FROM users WHERE id = $1`;

export type PollRetry = { cutoff: string; day: string; dayBefore: string };

// ── SQL ──────────────────────────────────────────────────────────────────

export const SELECT_HISTORY_BATCH_SQL = `
SELECT u.id, u.ig_user_id, u.handle, u.followers, u.token_status, u.last_snapshot_at,
       u.history_started_at, u.disconnected_at,
       c.token_encrypted, c.token_expires_at, c.token_refreshed_at
FROM users u
JOIN connections c ON c.user_id = u.id AND c.platform = 'instagram'
WHERE u.disconnected_at IS NULL
  AND u.token_status <> 'dead'
  AND c.status <> 'disconnected'
  AND c.token_encrypted IS NOT NULL
  AND (
    u.last_snapshot_at IS NULL
    OR u.last_snapshot_at < $1::timestamptz
    OR (
      $3::timestamptz IS NOT NULL
      AND u.last_snapshot_at < $3::timestamptz
      AND NOT EXISTS (SELECT 1 FROM account_daily d WHERE d.user_id = u.id AND d.day = $4::date AND d.reach IS NOT NULL)
      AND EXISTS (SELECT 1 FROM account_daily d WHERE d.user_id = u.id AND d.day = $5::date AND d.reach IS NOT NULL)
    )
  )
ORDER BY u.last_snapshot_at ASC NULLS FIRST, u.id
LIMIT $2
`.trim();

const DAILY_COLUMNS = ["user_id", "day", ...DAILY_METRICS, "source", "fetched_at"] as const;

export const UPSERT_DAILY_SQL = `
INSERT INTO account_daily (${DAILY_COLUMNS.join(", ")})
VALUES (${DAILY_COLUMNS.map((_, i) => `$${i + 1}`).join(", ")})
ON CONFLICT (user_id, day) DO UPDATE SET
${DAILY_METRICS.map((m) => `  ${m} = COALESCE(EXCLUDED.${m}, account_daily.${m})`).join(",\n")},
  source = EXCLUDED.source,
  fetched_at = EXCLUDED.fetched_at
`.trim();

export const SELECT_DAILY_SQL = `
SELECT * FROM account_daily
WHERE user_id = $1 AND day >= $2::date AND day < $3::date
ORDER BY day
`.trim();

export const SELECT_HISTORY_MEDIA_SQL = `SELECT * FROM media WHERE user_id = $1`;

export const UPSERT_HISTORY_MEDIA_SQL = `
INSERT INTO media (
  id, user_id, ig_media_id, permalink, posted_at, media_type, product_type,
  caption, r2_key, like_count, comments_count, reach, saves, shares, impressions,
  fetched_at, insights_fetched_at, hidden_from_kit_at, views, insights_final_at
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NULL, $18, $19
)
ON CONFLICT (ig_media_id) DO UPDATE SET
  permalink = EXCLUDED.permalink,
  product_type = EXCLUDED.product_type,
  caption = EXCLUDED.caption,
  r2_key = EXCLUDED.r2_key,
  like_count = EXCLUDED.like_count,
  comments_count = EXCLUDED.comments_count,
  reach = EXCLUDED.reach,
  saves = EXCLUDED.saves,
  shares = EXCLUDED.shares,
  impressions = EXCLUDED.impressions,
  views = EXCLUDED.views,
  fetched_at = EXCLUDED.fetched_at,
  insights_fetched_at = EXCLUDED.insights_fetched_at,
  insights_final_at = COALESCE(media.insights_final_at, EXCLUDED.insights_final_at)
`.trim();

export const SELECT_LAST_AUDIENCE_SQL = `
SELECT captured_on, audience, fetched_at FROM account_audience
WHERE user_id = $1 ORDER BY captured_on DESC LIMIT 1
`.trim();

export const SELECT_MONTH_AUDIENCE_SQL = `
SELECT audience FROM account_audience
WHERE user_id = $1 AND captured_on >= $2::date AND captured_on < $3::date
ORDER BY captured_on DESC LIMIT 1
`.trim();

export const UPSERT_AUDIENCE_SQL = `
INSERT INTO account_audience (user_id, captured_on, audience, fetched_at)
VALUES ($1, $2::date, $3::text::jsonb, $4)
ON CONFLICT (user_id, captured_on) DO UPDATE SET audience = EXCLUDED.audience, fetched_at = EXCLUDED.fetched_at
`.trim();

export const SELECT_CLOSED_MONTHS_SQL = `SELECT month, closed_at FROM account_monthly WHERE user_id = $1`;

const MONTHLY_COLUMNS = [
  "user_id",
  "month",
  "followers_start",
  "followers_end",
  "reach_total",
  "views_total",
  "posts",
  "median_reach_reel",
  "median_reach_feed",
  "median_reach_carousel",
  "median_story_views",
  "engagement_rate",
  "audience",
  "days_with_data",
  "partial",
  "closed_at",
] as const;

export const UPSERT_MONTHLY_SQL = `
INSERT INTO account_monthly (${MONTHLY_COLUMNS.join(", ")})
VALUES (${MONTHLY_COLUMNS.map((c, i) => (c === "audience" ? `$${i + 1}::text::jsonb` : `$${i + 1}`)).join(", ")})
ON CONFLICT (user_id, month) DO UPDATE SET
${MONTHLY_COLUMNS.slice(2).map((c) => `  ${c} = EXCLUDED.${c}`).join(",\n")}
`.trim();

export const SAVE_CONNECTION_TOKEN_SQL = `
UPDATE connections SET token_encrypted = $2, token_expires_at = $3, token_refreshed_at = $4, status = 'ok'
WHERE user_id = $1 AND platform = 'instagram'
`.trim();

/** users keeps a token copy for the Insights-load poll (`lib/poll.ts`). */
export const SAVE_USER_TOKEN_SQL = `
UPDATE users SET token_encrypted = $2, token_expires_at = $3, token_status = 'ok'
WHERE id = $1
`.trim();

export const SET_TOKEN_STATUS_SQL = `UPDATE users SET token_status = $2 WHERE id = $1`;
export const SET_CONNECTION_STATUS_SQL = `
UPDATE connections SET status = $2 WHERE user_id = $1 AND platform = 'instagram'
`.trim();

export const SELECT_MONTHLY_SQL = `SELECT * FROM account_monthly WHERE user_id = $1 ORDER BY month`;
export const SELECT_OWNER_STATE_SQL = `
SELECT token_status, last_snapshot_at, history_started_at FROM users WHERE id = $1 LIMIT 1
`.trim();

export const MARK_SNAPSHOT_SQL = `
UPDATE users
SET last_snapshot_at = $2::timestamptz,
    history_started_at = COALESCE(history_started_at, $3::timestamptz)
WHERE id = $1
`.trim();

function iso(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function day(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * A jsonb column. Rows written before the `$n::text::jsonb` fix (2026-12-14) hold a jsonb
 * string of the JSON instead of the object; parse those so old and new rows read the same.
 */
function jsonValue(value: unknown): unknown {
  if (typeof value !== "string") return value ?? null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapDaily(row: SqlQueryRow): AccountDaily {
  const out = {
    user_id: String(row.user_id),
    day: day(row.day),
    source: row.source === "backfill" ? "backfill" : "poll",
    fetched_at: iso(row.fetched_at) ?? "",
  } as AccountDaily;
  for (const metric of DAILY_METRICS) out[metric] = num(row[metric]);
  return out;
}

function mapMonthly(row: SqlQueryRow): AccountMonthly {
  return {
    user_id: String(row.user_id),
    month: day(row.month),
    followers_start: num(row.followers_start),
    followers_end: num(row.followers_end),
    reach_total: num(row.reach_total),
    views_total: num(row.views_total),
    posts: num(row.posts) ?? 0,
    median_reach_reel: num(row.median_reach_reel),
    median_reach_feed: num(row.median_reach_feed),
    median_reach_carousel: num(row.median_reach_carousel),
    median_story_views: num(row.median_story_views),
    engagement_rate: num(row.engagement_rate),
    audience: jsonValue(row.audience),
    days_with_data: num(row.days_with_data) ?? 0,
    partial: row.partial === true || row.partial === "t",
    closed_at: iso(row.closed_at) ?? "",
  };
}

function tokenStatusOf(value: unknown): TokenStatus {
  return value === "expiring" || value === "dead" ? value : "ok";
}

function mapHistoryMedia(row: SqlQueryRow): HistoryMedia {
  const type = row.media_type === "VIDEO" || row.media_type === "CAROUSEL" ? row.media_type : "IMAGE";
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    ig_media_id: String(row.ig_media_id),
    permalink: String(row.permalink),
    posted_at: iso(row.posted_at) ?? "",
    media_type: type,
    product_type: row.product_type == null ? null : String(row.product_type),
    caption: row.caption == null ? null : String(row.caption),
    r2_key: String(row.r2_key ?? ""),
    like_count: num(row.like_count) ?? 0,
    comments_count: num(row.comments_count) ?? 0,
    reach: num(row.reach),
    saves: num(row.saves),
    shares: num(row.shares),
    impressions: num(row.impressions),
    fetched_at: iso(row.fetched_at) ?? "",
    insights_fetched_at: iso(row.insights_fetched_at),
    hidden_from_kit_at: iso(row.hidden_from_kit_at),
    views: num(row.views),
    insights_final_at: iso(row.insights_final_at),
  };
}

function mapCreator(row: SqlQueryRow): HistoryCreator {
  const status = row.token_status === "expiring" || row.token_status === "dead" ? row.token_status : "ok";
  return {
    id: String(row.id),
    ig_user_id: String(row.ig_user_id),
    handle: String(row.handle),
    followers: num(row.followers) ?? 0,
    token_encrypted: row.token_encrypted == null ? null : String(row.token_encrypted),
    token_expires_at: iso(row.token_expires_at),
    token_refreshed_at: iso(row.token_refreshed_at),
    token_status: status,
    last_snapshot_at: iso(row.last_snapshot_at),
    history_started_at: iso(row.history_started_at),
    disconnected_at: iso(row.disconnected_at),
  };
}

export function createSqlHistoryStore(sql: SqlExecutor): HistoryStore {
  return {
    async pollBatch(cutoff, limit, retry) {
      return (
        await sql.query(SELECT_HISTORY_BATCH_SQL, [cutoff, limit, retry?.cutoff ?? null, retry?.day ?? null, retry?.dayBefore ?? null])
      ).map(mapCreator);
    },
    async dailyRows(userId, from, to) {
      return (await sql.query(SELECT_DAILY_SQL, [userId, from, to])).map(mapDaily);
    },
    async upsertDaily(rows) {
      for (const row of rows) {
        await sql.query(
          UPSERT_DAILY_SQL,
          DAILY_COLUMNS.map((c) => row[c as keyof AccountDaily]),
        );
      }
    },
    async mediaForUser(userId) {
      return (await sql.query(SELECT_HISTORY_MEDIA_SQL, [userId])).map(mapHistoryMedia);
    },
    async upsertMedia(rows) {
      for (const r of rows) {
        await sql.query(UPSERT_HISTORY_MEDIA_SQL, [
          r.id, r.user_id, r.ig_media_id, r.permalink, r.posted_at, r.media_type, r.product_type,
          r.caption, r.r2_key, r.like_count, r.comments_count, r.reach, r.saves, r.shares,
          r.impressions, r.fetched_at, r.insights_fetched_at, r.views, r.insights_final_at,
        ]);
      }
    },
    async lastAudience(userId) {
      const row = (await sql.query(SELECT_LAST_AUDIENCE_SQL, [userId]))[0];
      return row
        ? { captured_on: day(row.captured_on), audience: jsonValue(row.audience), fetched_at: iso(row.fetched_at) ?? "" }
        : null;
    },
    async audienceInMonth(userId, month, next) {
      const row = (await sql.query(SELECT_MONTH_AUDIENCE_SQL, [userId, month, next]))[0];
      return row ? jsonValue(row.audience) : null;
    },
    async insertAudience(userId, capture) {
      await sql.query(UPSERT_AUDIENCE_SQL, [
        userId,
        capture.captured_on,
        JSON.stringify(capture.audience),
        capture.fetched_at,
      ]);
    },
    async closedMonths(userId) {
      return (await sql.query(SELECT_CLOSED_MONTHS_SQL, [userId])).map((row) => ({
        month: day(row.month),
        closed_at: iso(row.closed_at) ?? "",
      }));
    },
    async upsertMonthly(row) {
      await sql.query(
        UPSERT_MONTHLY_SQL,
        MONTHLY_COLUMNS.map((c) => (c === "audience" ? (row.audience == null ? null : JSON.stringify(row.audience)) : row[c])),
      );
    },
    async saveToken(userId, token) {
      await sql.query(SAVE_CONNECTION_TOKEN_SQL, [
        userId,
        token.token_encrypted,
        token.token_expires_at,
        token.token_refreshed_at,
      ]);
      await sql.query(SAVE_USER_TOKEN_SQL, [userId, token.token_encrypted, token.token_expires_at]);
    },
    async igAppScopedId(userId) {
      try {
        const rows = await sql.query(SELECT_IG_APP_SCOPED_ID_SQL, [userId]);
        const value = rows[0]?.ig_app_scoped_id;
        return value == null ? null : String(value);
      } catch {
        return undefined;
      }
    },

    async setIgAppScopedId(userId, appScopedId) {
      try {
        await sql.query(RELEASE_IG_APP_SCOPED_ID_SQL, [userId, appScopedId]);
        await sql.query(SET_IG_APP_SCOPED_ID_SQL, [userId, appScopedId]);
        return true;
      } catch {
        return false;
      }
    },

    async setTokenStatus(userId, status) {
      await sql.query(SET_TOKEN_STATUS_SQL, [userId, status]);
      if (status === "dead") await sql.query(SET_CONNECTION_STATUS_SQL, [userId, "dead"]);
    },
    async markSnapshot(userId, at, historyStartedAt) {
      await sql.query(MARK_SNAPSHOT_SQL, [userId, at, historyStartedAt]);
    },
    async monthlyRows(userId) {
      return (await sql.query(SELECT_MONTHLY_SQL, [userId])).map(mapMonthly);
    },
    async ownerState(userId) {
      const row = (await sql.query(SELECT_OWNER_STATE_SQL, [userId]))[0];
      return row
        ? {
            token_status: tokenStatusOf(row.token_status),
            last_snapshot_at: iso(row.last_snapshot_at),
            history_started_at: iso(row.history_started_at),
          }
        : null;
    },
  };
}

// ── Memory twin (tests) ──────────────────────────────────────────────────

export type MemoryHistoryStore = HistoryStore & {
  creators: Map<string, HistoryCreator>;
  daily: Map<string, AccountDaily>;
  media: Map<string, HistoryMedia>;
  audience: Map<string, AudienceCapture & { user_id: string }>;
  monthly: Map<string, AccountMonthly>;
};

export function createMemoryHistoryStore(creators: HistoryCreator[] = []): MemoryHistoryStore {
  const store: MemoryHistoryStore = {
    creators: new Map(creators.map((c) => [c.id, { ...c }])),
    daily: new Map(),
    media: new Map(),
    audience: new Map(),
    monthly: new Map(),
    async pollBatch(cutoff, limit, retry) {
      const at = (c: HistoryCreator) => (c.last_snapshot_at ? Date.parse(c.last_snapshot_at) : -Infinity);
      const reachOn = (c: HistoryCreator, day: string) => store.daily.get(`${c.id}:${day}`)?.reach != null;
      const retrying = (c: HistoryCreator) =>
        retry != null && at(c) < Date.parse(retry.cutoff) && !reachOn(c, retry.day) && reachOn(c, retry.dayBefore);
      return [...store.creators.values()]
        .filter(
          (c) =>
            c.disconnected_at == null &&
            c.token_status !== "dead" &&
            c.token_encrypted != null &&
            (at(c) < Date.parse(cutoff) || retrying(c)),
        )
        .sort((a, b) => at(a) - at(b) || a.id.localeCompare(b.id))
        .slice(0, limit)
        .map((c) => ({ ...c }));
    },
    async dailyRows(userId, from, to) {
      return [...store.daily.values()]
        .filter((r) => r.user_id === userId && r.day >= from && r.day < to)
        .sort((a, b) => a.day.localeCompare(b.day));
    },
    async upsertDaily(rows) {
      for (const row of rows) {
        const key = `${row.user_id}:${row.day}`;
        const prev = store.daily.get(key);
        const next = { ...row };
        for (const m of DAILY_METRICS) if (next[m] == null && prev) next[m] = prev[m];
        store.daily.set(key, next);
      }
    },
    async mediaForUser(userId) {
      return [...store.media.values()].filter((m) => m.user_id === userId).map((m) => ({ ...m }));
    },
    async upsertMedia(rows) {
      for (const row of rows) {
        const prev = store.media.get(row.ig_media_id);
        store.media.set(row.ig_media_id, {
          ...row,
          id: prev?.id ?? row.id,
          hidden_from_kit_at: prev?.hidden_from_kit_at ?? null,
          insights_final_at: prev?.insights_final_at ?? row.insights_final_at,
        });
      }
    },
    async lastAudience(userId) {
      const rows = [...store.audience.values()]
        .filter((a) => a.user_id === userId)
        .sort((a, b) => b.captured_on.localeCompare(a.captured_on));
      return rows[0] ?? null;
    },
    async audienceInMonth(userId, month, next) {
      const rows = [...store.audience.values()]
        .filter((a) => a.user_id === userId && a.captured_on >= month && a.captured_on < next)
        .sort((a, b) => b.captured_on.localeCompare(a.captured_on));
      return rows[0]?.audience ?? null;
    },
    async insertAudience(userId, capture) {
      store.audience.set(`${userId}:${capture.captured_on}`, { ...capture, user_id: userId });
    },
    async closedMonths(userId) {
      return [...store.monthly.values()]
        .filter((m) => m.user_id === userId)
        .map((m) => ({ month: m.month, closed_at: m.closed_at }));
    },
    async upsertMonthly(row) {
      store.monthly.set(`${row.user_id}:${row.month}`, { ...row });
    },
    async saveToken(userId, token) {
      const c = store.creators.get(userId);
      if (c) {
        Object.assign(c, token, { token_status: "ok" });
      }
    },
    async setTokenStatus(userId, status) {
      const c = store.creators.get(userId);
      if (c) c.token_status = status;
    },
    async markSnapshot(userId, at, historyStartedAt) {
      const c = store.creators.get(userId);
      if (c) {
        c.last_snapshot_at = at;
        c.history_started_at = c.history_started_at ?? historyStartedAt;
      }
    },
    async monthlyRows(userId) {
      return [...store.monthly.values()]
        .filter((m) => m.user_id === userId)
        .sort((a, b) => a.month.localeCompare(b.month));
    },
    async ownerState(userId) {
      const c = store.creators.get(userId);
      return c
        ? { token_status: c.token_status, last_snapshot_at: c.last_snapshot_at, history_started_at: c.history_started_at }
        : null;
    },
  };
  return store;
}

let injectedHistory: HistoryStore | null | undefined;

export function setHistoryStoreForTests(store: HistoryStore | null | undefined): void {
  injectedHistory = store;
}

/** Pages / routes: SQL history store when Hyperdrive is bound, else null. */
export async function resolveHistoryStore(access: HiddenKitAccess = "page"): Promise<HistoryStore | null> {
  if (injectedHistory !== undefined) return injectedHistory;
  if (!(await resolveHasHyperdrive(access))) return null;
  const binding = await readHyperdriveBinding(access);
  return binding ? createSqlHistoryStore(createPostgresExecutor(binding.connectionString)) : null;
}
