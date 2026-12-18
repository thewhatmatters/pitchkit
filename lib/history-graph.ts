/**
 * The Graph calls the stats-history cron needs, behind one small interface so
 * tests use fakes (no calls to Meta). Live implementation: graph.instagram.com,
 * pinned version, Instagram Login token.
 *
 * Metric shapes (Instagram API with Instagram Login, account insights):
 * - `reach` and `follower_count`: `period=day` time series (`since`/`until`,
 *   ≤30 days per call; `follower_count` only covers the last 30 days).
 * - views, accounts_engaged, total_interactions, likes, comments, saves,
 *   shares, profile_links_taps: `metric_type=total_value` only, so we ask
 *   for one UTC day at a time (poll only — backfill leaves them null rather
 *   than estimating).
 */

import type { AudienceMixes } from "./graph-store";
import {
  appScopedIdFromMe,
  createGraphClient,
  fetchMe,
  fetchMediaInsights,
  graphGet,
  MEDIA_FIELDS,
  MEDIA_PAGE_LIMIT,
  type GraphClient,
  type GraphFetch,
  type GraphInsightsPayload,
  type GraphMedia,
  type GraphMediaPage,
  type GraphResult,
  type MediaInsights,
} from "./graph";
import { INSTAGRAM_REFRESH_URL } from "./instagram-oauth";
import { pollAudience } from "./poll";
import type { GraphDailySeries, TimeWindow } from "./snapshots";

export const DAY_TOTAL_METRICS = [
  "views",
  "accounts_engaged",
  "total_interactions",
  "likes",
  "comments",
  "saves",
  "shares",
  "profile_links_taps",
] as const;

export type MediaPageResult = { items: GraphMedia[]; after: string | null };

export type TokenRefreshResult =
  | { ok: true; accessToken: string; expiresAt: string | null }
  | { ok: false };

export type HistoryGraph = {
  /** `reach` + `follower_count` per day for one ≤30-day window. */
  dailySeries(igUserId: string, window: TimeWindow): Promise<GraphResult<GraphDailySeries[]>>;
  /** total_value metrics for one UTC day (`YYYY-MM-DD`), as one-point series. */
  dayTotals(igUserId: string, day: string): Promise<GraphResult<GraphDailySeries[]>>;
  /** One page of media, newest first. `after` is the next-page cursor. */
  mediaPage(igUserId: string, after: string | null): Promise<GraphResult<MediaPageResult>>;
  mediaInsights(igMediaId: string): Promise<GraphResult<MediaInsights>>;
  /** Current demographics; null when nothing usable came back. */
  demographics(igUserId: string, followers: number): Promise<AudienceMixes | null>;
  refreshToken(): Promise<TokenRefreshResult>;
  /** `/me` `id` (app-scoped ID) for the db/023 backfill; null on any failure. Optional for fakes. */
  appScopedId?(): Promise<string | null>;
};

/** Token revoked / expired / password changed: stop polling (token_status dead). */
export function isAuthError(error: { status: number; code?: number }): boolean {
  return error.code === 190 || error.status === 401;
}

function unix(date: Date): string {
  return String(Math.floor(date.getTime() / 1000));
}

function seriesFrom(payload: GraphInsightsPayload | null | undefined): GraphDailySeries[] {
  return (payload?.data ?? [])
    .filter((row) => typeof row.name === "string")
    .map((row) => ({
      name: row.name!,
      values: (row.values ?? [])
        .filter((v) => typeof v.end_time === "string")
        .map((v) => ({ value: v.value ?? null, end_time: v.end_time! })),
    }));
}

function afterCursor(next: string | undefined): string | null {
  if (!next) return null;
  try {
    return new URL(next).searchParams.get("after");
  } catch {
    return null;
  }
}

export function createLiveHistoryGraph(input: {
  token: string;
  version: string;
  fetch?: GraphFetch;
}): HistoryGraph {
  const client: GraphClient = createGraphClient(input);
  return {
    async dailySeries(igUserId, window) {
      const range = { since: unix(window.since), until: unix(window.until) };
      const reach = await graphGet<GraphInsightsPayload>(client, `/${igUserId}/insights`, {
        metric: "reach",
        period: "day",
        metric_type: "time_series",
        ...range,
      });
      if (!reach.ok) return reach;
      const followers = await graphGet<GraphInsightsPayload>(client, `/${igUserId}/insights`, {
        metric: "follower_count",
        period: "day",
        ...range,
      });
      // follower_count refuses windows older than 30 days: keep reach, followers stay null.
      return {
        ok: true,
        data: [...seriesFrom(reach.data), ...(followers.ok ? seriesFrom(followers.data) : [])],
      };
    },

    async dayTotals(igUserId, day) {
      const since = new Date(`${day}T00:00:00.000Z`);
      const until = new Date(since.getTime() + 24 * 60 * 60 * 1000);
      const result = await graphGet<GraphInsightsPayload>(client, `/${igUserId}/insights`, {
        metric: DAY_TOTAL_METRICS.join(","),
        period: "day",
        metric_type: "total_value",
        since: unix(since),
        until: unix(until),
      });
      if (!result.ok) return result;
      return {
        ok: true,
        data: (result.data.data ?? [])
          .filter((row) => typeof row.name === "string")
          .map((row) => ({
            name: row.name!,
            values: [{ value: row.total_value?.value ?? null, end_time: until.toISOString() }],
          })),
      };
    },

    async mediaPage(igUserId, after) {
      const params: Record<string, string> = { fields: MEDIA_FIELDS, limit: String(MEDIA_PAGE_LIMIT) };
      if (after) params.after = after;
      const result = await graphGet<GraphMediaPage>(client, `/${igUserId}/media`, params);
      if (!result.ok) return result;
      return { ok: true, data: { items: result.data.data ?? [], after: afterCursor(result.data.paging?.next) } };
    },

    mediaInsights(igMediaId) {
      return fetchMediaInsights(client, igMediaId);
    },

    async demographics(igUserId, followers) {
      const mixes = await pollAudience(client, igUserId, followers);
      const any = mixes.country.length + mixes.city.length + mixes.age.length + mixes.gender.length;
      return any > 0 ? mixes : null;
    },

    async appScopedId() {
      const me = await fetchMe(client);
      return me.ok ? appScopedIdFromMe(me.data) : null;
    },

    async refreshToken() {
      try {
        const url = new URL(INSTAGRAM_REFRESH_URL);
        url.searchParams.set("grant_type", "ig_refresh_token");
        url.searchParams.set("access_token", client.token);
        const response = await client.fetch(url.toString(), { method: "GET" });
        const body = (await response.json()) as { access_token?: string; expires_in?: number };
        if (!response.ok || !body.access_token) return { ok: false };
        const expiresAt =
          typeof body.expires_in === "number" && body.expires_in > 0
            ? new Date(Date.now() + body.expires_in * 1000).toISOString()
            : null;
        return { ok: true, accessToken: body.access_token, expiresAt };
      } catch {
        return { ok: false };
      }
    },
  };
}
