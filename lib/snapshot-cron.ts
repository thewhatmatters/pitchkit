/**
 * Hourly Workers cron (`worker.ts` → `scheduled`): stats history for the
 * ~50 creators with the oldest `last_snapshot_at` (>20h). Per creator:
 *
 * 1. Token: refresh when ≥24h old and within 20 days of expiry; expired or
 *    rejected by Graph → `token_status = dead` (polling stops; gaps stay gaps).
 * 2. First run after connect (no `history_started_at`) = backfill: ~90 days of
 *    daily reach/followers (`source = backfill`), every media page Meta
 *    returns. Otherwise: refetch the last 3 days (`source = poll`), including
 *    the per-day total_value metrics, and new posts.
 * 3. Post insights while a post is under 30 days old (then `insights_final_at`);
 *    backfilled posts get theirs a batch per run.
 * 4. Demographics weekly and on the last day of the month.
 * 5. Month close for every closable month (on/after the 3rd), recomputed only
 *    when late daily rows arrive. Partial months; never filled.
 * 6. `last_snapshot_at = now` (and `history_started_at` on backfill).
 *
 * Off (no-op) without Hyperdrive or `TOKEN_KEY`. Subrequests are budgeted per
 * run (Workers caps them), so a run stops starting creators near the budget.
 */

import { secretsFromRecord } from "./env";
import type { GraphFetch } from "./graph";
import {
  createLiveHistoryGraph,
  isAuthError,
  type HistoryGraph,
  type MediaPageResult,
} from "./history-graph";
import {
  createSqlHistoryStore,
  type HistoryCreator,
  type HistoryMedia,
  type HistoryStore,
  type PollRetry,
} from "./history-store";
import { snapshotToday } from "./week-rows";
import { hyperdriveFromEnv } from "./hyperdrive";
import { applyInsights, mapGraphMedia } from "./poll";
import { createPostgresExecutor } from "./postgres";
import {
  backfillWindows,
  closeMonth,
  dailyRowsFromGraph,
  demographicsDue,
  insightsFinalAt,
  mediaInsightsDue,
  mergeDaily,
  monthKey,
  monthsToClose,
  MEDIA_INSIGHTS_FRESH_DAYS,
  POLL_BATCH_SIZE,
  POLL_REFETCH_DAYS,
  POLL_RETRY_HOURS,
  POLL_STALE_HOURS,
  pollWindow,
  tokenDecision,
  utcDay,
  type AccountDaily,
} from "./snapshots";
import { decryptToken, encryptToken } from "./token-crypto";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Workers paid plan allows 1000 subrequests per invocation; keep headroom. */
export const RUN_SUBREQUEST_BUDGET = 900;
/** Do not start another creator with fewer calls than this left. */
export const PER_CREATOR_RESERVE = 120;
export const INSIGHTS_PER_CREATOR_RUN = 25;
export const BACKFILL_MAX_MEDIA_PAGES = 40;
export const POLL_MAX_MEDIA_PAGES = 4;

export type CronDeps = {
  store: HistoryStore;
  graphFor(token: string): HistoryGraph;
  tokenKey: string;
  /** Calls made so far this run (shared counter). */
  calls(): number;
  budget?: number;
  batchSize?: number;
};

export type CreatorOutcome =
  | "polled"
  | "backfilled"
  | "dead"
  | "skipped_budget"
  | "error";

export type CronResult = {
  ran: boolean;
  selected: number;
  outcomes: Record<string, CreatorOutcome>;
};

export function pollCutoff(now: Date, staleHours = POLL_STALE_HOURS): string {
  return new Date(now.getTime() - staleHours * 60 * 60 * 1000).toISOString();
}

/**
 * Yesterday's retry. A creator is polled about every 20h, so a poll just after midnight Pacific (when
 * Instagram has not sent the day that just closed) left yesterday empty until the evening. While
 * yesterday (Instagram's day, `snapshotToday`) has no reach and the day before has, the creator is due
 * again once its last snapshot is `POLL_RETRY_HOURS` old. The cron schedule itself is unchanged.
 */
export function pollRetry(now: Date, retryHours = POLL_RETRY_HOURS): PollRetry {
  const yesterday = addDays(snapshotToday(now), -1);
  return { cutoff: pollCutoff(now, retryHours), day: yesterday, dayBefore: addDays(yesterday, -1) };
}

function addDays(day: string, n: number): string {
  return utcDay(new Date(Date.parse(`${day}T00:00:00.000Z`) + n * DAY_MS));
}

function nextMonth(month: string): string {
  const d = new Date(`${month}T00:00:00.000Z`);
  return monthKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)));
}

class AuthFailure extends Error {}

function unwrap<T>(result: { ok: true; data: T } | { ok: false; error: { status: number; code?: number } }): T | null {
  if (result.ok) return result.data;
  if (isAuthError(result.error)) throw new AuthFailure();
  return null;
}

async function collectDaily(
  graph: HistoryGraph,
  creator: HistoryCreator,
  now: Date,
  backfill: boolean,
): Promise<AccountDaily[]> {
  const fetchedAt = now.toISOString();
  const source = backfill ? "backfill" : "poll";
  const windows = backfill ? backfillWindows(now) : [pollWindow(now)];
  const rows = new Map<string, AccountDaily>();
  const add = (next: AccountDaily[]) => {
    for (const row of next) rows.set(row.day, mergeDaily(rows.get(row.day), row));
  };
  for (const window of windows) {
    const series = unwrap(await graph.dailySeries(creator.ig_user_id, window));
    if (series) add(dailyRowsFromGraph({ userId: creator.id, series, source, fetchedAt }));
  }
  if (!backfill) {
    const today = utcDay(now);
    for (let i = POLL_REFETCH_DAYS - 1; i >= 0; i--) {
      const day = addDays(today, -i);
      const totals = unwrap(await graph.dayTotals(creator.ig_user_id, day));
      if (totals) add(dailyRowsFromGraph({ userId: creator.id, series: totals, source, fetchedAt }));
    }
  }
  return [...rows.values()];
}

async function collectMedia(
  graph: HistoryGraph,
  creator: HistoryCreator,
  existing: HistoryMedia[],
  now: Date,
  backfill: boolean,
): Promise<HistoryMedia[]> {
  const fetchedAt = now.toISOString();
  const byIg = new Map(existing.map((m) => [m.ig_media_id, m]));
  const changed = new Map<string, HistoryMedia>();
  const maxPages = backfill ? BACKFILL_MAX_MEDIA_PAGES : POLL_MAX_MEDIA_PAGES;
  const freshCutoff = now.getTime() - MEDIA_INSIGHTS_FRESH_DAYS * DAY_MS;
  let after: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const result: MediaPageResult | null = unwrap(await graph.mediaPage(creator.ig_user_id, after));
    if (!result) break;
    let oldest = Infinity;
    for (const item of result.items) {
      const previous = byIg.get(item.id ?? "");
      const mapped = mapGraphMedia(item, creator.id, fetchedAt, previous);
      if (!mapped) continue;
      oldest = Math.min(oldest, Date.parse(mapped.posted_at));
      const row: HistoryMedia = {
        ...mapped,
        views: previous?.views ?? null,
        insights_final_at: previous?.insights_final_at ?? null,
      };
      changed.set(row.ig_media_id, row);
      byIg.set(row.ig_media_id, row);
    }
    after = result.after;
    // Poll: stop once a page reaches posts past the 30-day insights window.
    if (!after || (!backfill && oldest < freshCutoff)) break;
  }

  // Insights: young posts every run; older posts without insights yet
  // (backfill) a batch per run, newest first.
  const due = [...byIg.values()]
    .filter(
      (m) =>
        mediaInsightsDue(m, now) ||
        (m.insights_fetched_at == null && m.insights_final_at == null),
    )
    .sort((a, b) => b.posted_at.localeCompare(a.posted_at))
    .slice(0, INSIGHTS_PER_CREATOR_RUN);
  for (const row of due) {
    const insights = unwrap(await graph.mediaInsights(row.ig_media_id));
    if (!insights) continue;
    const applied = applyInsights(row, insights, fetchedAt);
    changed.set(row.ig_media_id, {
      ...applied,
      views: insights.skipped ? null : insights.views,
      // Pre-Professional media never get insights: final now.
      insights_final_at: insights.skipped ? fetchedAt : insightsFinalAt(row.posted_at, now),
    });
  }
  return [...changed.values()];
}

async function closeMonths(
  store: HistoryStore,
  creator: HistoryCreator,
  historyStartedAt: string | null,
  media: HistoryMedia[],
  now: Date,
): Promise<number> {
  if (!historyStartedAt) return 0;
  const closed = await store.closedMonths(creator.id);
  const from = monthKey(new Date(historyStartedAt));
  const daily = await store.dailyRows(creator.id, from, utcDay(now));
  const late = closed
    .filter((c) =>
      daily.some(
        (d) => d.day >= c.month && d.day < nextMonth(c.month) && d.fetched_at > c.closed_at,
      ),
    )
    .map((c) => c.month);
  const months = monthsToClose({
    now,
    historyStartedAt,
    closed: closed.map((c) => c.month),
    lateDataMonths: late,
  });
  for (const month of months) {
    const audience = await store.audienceInMonth(creator.id, month, nextMonth(month));
    await store.upsertMonthly(
      closeMonth({ userId: creator.id, month, daily, media, audience, historyStartedAt, now }),
    );
  }
  return months.length;
}

/** One creator. Exported for tests. */
/**
 * db/023 backfill for creators connected before the app-scoped ID was stored. One `/me` call, only
 * when the column exists and is empty; before db/023 the store answers `undefined` and nothing is
 * called. Never throws and never changes the creator's outcome.
 */
export async function backfillAppScopedId(userId: string, graph: HistoryGraph, store: HistoryStore): Promise<void> {
  try {
    if (!graph.appScopedId || !store.igAppScopedId || !store.setIgAppScopedId) return;
    if ((await store.igAppScopedId(userId)) !== null) return;
    const appScopedId = await graph.appScopedId();
    if (appScopedId) await store.setIgAppScopedId(userId, appScopedId);
  } catch {
    // Best effort.
  }
}

export async function snapshotCreator(
  creator: HistoryCreator,
  deps: CronDeps,
  now: Date,
): Promise<CreatorOutcome> {
  const { store } = deps;
  let token = await decryptToken(creator.token_encrypted, deps.tokenKey);
  if (!token) {
    await store.setTokenStatus(creator.id, "dead");
    return "dead";
  }

  const decision = tokenDecision({
    now,
    expiresAt: creator.token_expires_at,
    refreshedAt: creator.token_refreshed_at,
  });
  if (decision.action === "dead") {
    await store.setTokenStatus(creator.id, "dead");
    return "dead";
  }
  let status = decision.status;
  if (decision.action === "refresh") {
    const refreshed = await deps.graphFor(token).refreshToken();
    if (refreshed.ok) {
      token = refreshed.accessToken;
      await store.saveToken(creator.id, {
        token_encrypted: await encryptToken(token, deps.tokenKey),
        token_expires_at: refreshed.expiresAt,
        token_refreshed_at: now.toISOString(),
      });
      status = "ok";
    }
  }
  if (status !== creator.token_status) await store.setTokenStatus(creator.id, status);

  const graph = deps.graphFor(token);
  await backfillAppScopedId(creator.id, graph, store);
  const backfill = creator.history_started_at == null;
  try {
    const daily = await collectDaily(graph, creator, now, backfill);
    const days = daily.map((d) => d.day).sort();
    const previous = days.length
      ? await store.dailyRows(creator.id, days[0]!, addDays(days[days.length - 1]!, 1))
      : [];
    const prevByDay = new Map(previous.map((d) => [d.day, d]));
    await store.upsertDaily(daily.map((row) => mergeDaily(prevByDay.get(row.day), row)));

    const existingMedia = await store.mediaForUser(creator.id);
    const changedMedia = await collectMedia(graph, creator, existingMedia, now, backfill);
    await store.upsertMedia(changedMedia);

    const lastAudience = await store.lastAudience(creator.id);
    if (demographicsDue(lastAudience?.fetched_at ?? null, now)) {
      const audience = await graph.demographics(creator.ig_user_id, creator.followers);
      if (audience) {
        await store.insertAudience(creator.id, {
          captured_on: utcDay(now),
          audience,
          fetched_at: now.toISOString(),
        });
      }
    }

    const historyStartedAt =
      creator.history_started_at ?? (days[0] ? `${days[0]}T00:00:00.000Z` : now.toISOString());
    const allMedia = await store.mediaForUser(creator.id);
    await closeMonths(store, creator, historyStartedAt, allMedia, now);

    await store.markSnapshot(creator.id, now.toISOString(), backfill ? historyStartedAt : null);
    return backfill ? "backfilled" : "polled";
  } catch (error) {
    if (error instanceof AuthFailure) {
      await store.setTokenStatus(creator.id, "dead");
      return "dead";
    }
    console.warn("pitchkit.snapshot_creator_failed", error instanceof Error ? error.message : "error");
    return "error";
  }
}

export async function runSnapshotBatch(deps: CronDeps, now: Date): Promise<CronResult> {
  const budget = deps.budget ?? RUN_SUBREQUEST_BUDGET;
  const batch = await deps.store.pollBatch(pollCutoff(now), deps.batchSize ?? POLL_BATCH_SIZE, pollRetry(now));
  const outcomes: Record<string, CreatorOutcome> = {};
  for (const creator of batch) {
    if (budget - deps.calls() < PER_CREATOR_RESERVE) {
      outcomes[creator.id] = "skipped_budget";
      continue;
    }
    outcomes[creator.id] = await snapshotCreator(creator, deps, now);
  }
  return { ran: true, selected: batch.length, outcomes };
}

/** Production wiring: Hyperdrive + TOKEN_KEY from the Worker env, live Graph. */
export async function runSnapshotCron(
  env: unknown,
  now: Date,
  overrides: Partial<CronDeps> = {},
): Promise<CronResult> {
  const off: CronResult = { ran: false, selected: 0, outcomes: {} };
  const record = env && typeof env === "object" ? (env as Record<string, unknown>) : {};
  const secrets = secretsFromRecord(record);
  const tokenKey = overrides.tokenKey ?? secrets.TOKEN_KEY;
  let store = overrides.store;
  if (!store) {
    const binding = hyperdriveFromEnv(env);
    if (binding) store = createSqlHistoryStore(createPostgresExecutor(binding.connectionString));
  }
  if (!store || !tokenKey) return off;

  let count = 0;
  const counting: GraphFetch = (input, init) => {
    count += 1;
    return fetch(input, init);
  };
  const deps: CronDeps = {
    store,
    tokenKey,
    graphFor:
      overrides.graphFor ??
      ((token) => createLiveHistoryGraph({ token, version: secrets.GRAPH_API_VERSION, fetch: counting })),
    calls: overrides.calls ?? (() => count),
    budget: overrides.budget,
    batchSize: overrides.batchSize,
  };
  try {
    const result = await runSnapshotBatch(deps, now);
    console.log("pitchkit.snapshot_cron", { selected: result.selected, calls: deps.calls() });
    return result;
  } catch (error) {
    console.warn("pitchkit.snapshot_cron_failed", error instanceof Error ? error.message : "error");
    return off;
  }
}
