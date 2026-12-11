import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GraphMedia, GraphResult, MediaInsights } from "./graph";
import type { HistoryGraph, MediaPageResult } from "./history-graph";
import { createMemoryHistoryStore, type HistoryCreator, type MemoryHistoryStore } from "./history-store";
import { runSnapshotBatch, snapshotCreator, type CronDeps } from "./snapshot-cron";
import type { GraphDailySeries, TimeWindow } from "./snapshots";
import { decryptToken, encryptToken } from "./token-crypto";

const KEY = "test-only-token-key";
const DAY = 86400000;

type FakeOptions = {
  posts?: { id: string; daysAgo: number; type?: string }[];
  authError?: boolean;
  refreshOk?: boolean;
  demographics?: boolean;
  /** Days (YYYY-MM-DD) Meta returns nothing for (a gap). */
  missingDays?: string[];
};

function fakeGraph(now: Date, opts: FakeOptions = {}) {
  const calls: string[] = [];
  const posts = (opts.posts ?? []).map((p) => ({
    id: p.id,
    media_type: p.type ?? "IMAGE",
    media_product_type: p.type === "VIDEO" ? "REELS" : "FEED",
    timestamp: new Date(now.getTime() - p.daysAgo * DAY).toISOString(),
    like_count: 10,
    comments_count: 1,
    permalink: `https://instagram.com/p/${p.id}`,
    media_url: `https://cdn/${p.id}.jpg`,
  })) as GraphMedia[];
  const authFail = <T>(): GraphResult<T> => ({ ok: false, error: { status: 400, code: 190, message: "expired" } });
  const graph: HistoryGraph = {
    async dailySeries(_ig, window: TimeWindow) {
      calls.push(`series ${window.since.toISOString().slice(0, 10)}`);
      if (opts.authError) return authFail();
      const reach: GraphDailySeries = { name: "reach", values: [] };
      const followers: GraphDailySeries = { name: "follower_count", values: [] };
      for (let t = window.since.getTime(); t < window.until.getTime(); t += DAY) {
        const day = new Date(t).toISOString().slice(0, 10);
        if (opts.missingDays?.includes(day)) continue;
        const end = new Date(t + DAY + 8 * 3600000).toISOString();
        reach.values.push({ value: 100, end_time: end });
        followers.values.push({ value: 1000, end_time: end });
      }
      return { ok: true, data: [reach, followers] };
    },
    async dayTotals(_ig, day) {
      calls.push(`totals ${day}`);
      const end = new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString();
      return { ok: true, data: [{ name: "views", values: [{ value: 500, end_time: end }] }] };
    },
    async mediaPage(_ig, after): Promise<GraphResult<MediaPageResult>> {
      calls.push(`media ${after ?? "first"}`);
      const start = after ? Number(after) : 0;
      const items = posts.slice(start, start + 2);
      const next = start + 2 < posts.length ? String(start + 2) : null;
      return { ok: true, data: { items, after: next } };
    },
    async mediaInsights(id): Promise<GraphResult<MediaInsights>> {
      calls.push(`insights ${id}`);
      return { ok: true, data: { reach: 400, saves: 4, shares: 2, views: 900, skipped: false } };
    },
    async demographics() {
      calls.push("demographics");
      return opts.demographics === false ? null : { country: [{ label: "US", share: 0.6 }], city: [], age: [], gender: [] } as never;
    },
    async refreshToken() {
      calls.push("refresh");
      return opts.refreshOk === false
        ? { ok: false }
        : { ok: true, accessToken: "new-token", expiresAt: new Date(now.getTime() + 60 * DAY).toISOString() };
    },
  };
  return { graph, calls };
}

async function creator(partial: Partial<HistoryCreator> = {}): Promise<HistoryCreator> {
  return {
    id: "u1",
    ig_user_id: "ig1",
    handle: "creator",
    followers: 1000,
    token_encrypted: await encryptToken("old-token", KEY),
    token_expires_at: "2027-02-01T00:00:00.000Z",
    token_refreshed_at: "2026-12-01T00:00:00.000Z",
    token_status: "ok",
    last_snapshot_at: "2026-12-09T00:00:00.000Z",
    history_started_at: "2026-09-12T00:00:00.000Z",
    disconnected_at: null,
    ...partial,
  };
}

function deps(store: MemoryHistoryStore, graph: HistoryGraph, extra: Partial<CronDeps> = {}): CronDeps & { tokens: string[] } {
  const tokens: string[] = [];
  return {
    store,
    tokenKey: KEY,
    graphFor: (token) => {
      tokens.push(token);
      return graph;
    },
    calls: () => 0,
    tokens,
    ...extra,
  };
}

describe("cron: hourly poll (step 1)", () => {
  it("refetches the last 3 days into account_daily, new posts + young insights, weekly demographics, last_snapshot_at", async () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const c = await creator();
    const store = createMemoryHistoryStore([c]);
    await store.insertAudience(c.id, { captured_on: "2026-12-01", audience: {}, fetched_at: "2026-12-01T00:00:00.000Z" });
    // An older backfilled post with final insights stays untouched.
    await store.upsertMedia([
      {
        id: "m-old", user_id: c.id, ig_media_id: "old", permalink: "p", posted_at: "2026-10-01T00:00:00.000Z",
        media_type: "IMAGE", product_type: "FEED", caption: null, r2_key: "", like_count: 1, comments_count: 0,
        reach: 50, saves: 0, shares: 0, impressions: 0, fetched_at: "x", insights_fetched_at: "x",
        hidden_from_kit_at: null, views: 60, insights_final_at: "2026-11-01T00:00:00.000Z",
      },
    ]);
    const { graph, calls } = fakeGraph(now, {
      posts: [
        { id: "new1", daysAgo: 1, type: "VIDEO" },
        { id: "new2", daysAgo: 10 },
        { id: "aged", daysAgo: 40 },
        { id: "older", daysAgo: 80 },
      ],
    });
    const d = deps(store, graph);
    assert.equal(await snapshotCreator(c, d, now), "polled");

    const days = [...store.daily.values()].map((r) => [r.day, r.reach, r.views, r.source]);
    assert.deepEqual(days, [
      ["2026-12-08", 100, 500, "poll"],
      ["2026-12-09", 100, 500, "poll"],
      ["2026-12-10", 100, 500, "poll"],
    ]);
    assert.deepEqual(calls.filter((x) => x.startsWith("media")), ["media first", "media 2"], "stops past 30 days");
    assert.ok(calls.includes("insights new1") && calls.includes("insights new2") && calls.includes("insights aged"));
    assert.ok(!calls.includes("insights old"), "final posts are not refreshed");
    assert.equal(store.media.get("new1")?.views, 900);
    assert.equal(store.media.get("new1")?.insights_final_at, null, "young post stays live");
    assert.ok(store.media.get("aged")?.insights_final_at, "a post past 30 days becomes final");
    assert.ok(calls.includes("demographics"), "weekly capture due (last was 9 days ago)");
    assert.equal(store.audience.size, 2);
    assert.equal(store.creators.get(c.id)?.last_snapshot_at, now.toISOString());
    assert.deepEqual(d.tokens, ["old-token"]);
  });

  it("a late null never wipes a stored day; batch order and budget are respected", async () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const a = await creator({ id: "a", last_snapshot_at: null });
    const b = await creator({ id: "b", last_snapshot_at: "2026-12-08T00:00:00.000Z" });
    const fresh = await creator({ id: "fresh", last_snapshot_at: "2026-12-10T06:00:00.000Z" });
    const store = createMemoryHistoryStore([b, a, fresh]);
    await store.upsertDaily([
      { user_id: "b", day: "2026-12-08", source: "poll", fetched_at: "x", followers: 1, reach: 77, views: null,
        accounts_engaged: null, total_interactions: null, likes: null, comments: null, saves: null, shares: null, profile_links_taps: null },
    ]);
    const { graph } = fakeGraph(now, { missingDays: ["2026-12-08"] });
    let used = 0;
    const result = await runSnapshotBatch(
      deps(store, graph, { calls: () => used, budget: 1000 }),
      now,
    );
    assert.deepEqual(Object.keys(result.outcomes), ["a", "b"], "never-polled first, fresh skipped");
    assert.equal(store.daily.get("b:2026-12-08")?.reach, 77, "kept");
    used = 950;
    const second = await runSnapshotBatch(
      deps(createMemoryHistoryStore([await creator({ id: "z", last_snapshot_at: null })]), graph, { calls: () => used, budget: 1000 }),
      now,
    );
    assert.deepEqual(second.outcomes, { z: "skipped_budget" });
  });
});

describe("cron: token refresh and status (step 2)", () => {
  const now = new Date("2026-12-10T12:00:00Z");

  it("refreshes a token ≥24h old within 20 days of expiry, stores it encrypted, status ok", async () => {
    const c = await creator({ token_expires_at: "2026-12-20T00:00:00.000Z", token_refreshed_at: "2026-10-21T00:00:00.000Z" });
    const store = createMemoryHistoryStore([c]);
    const { graph, calls } = fakeGraph(now);
    const d = deps(store, graph);
    assert.equal(await snapshotCreator(c, d, now), "polled");
    assert.ok(calls.includes("refresh"));
    const saved = store.creators.get(c.id)!;
    assert.equal(await decryptToken(saved.token_encrypted, KEY), "new-token");
    assert.equal(saved.token_status, "ok");
    assert.equal(saved.token_refreshed_at, now.toISOString());
    assert.deepEqual(d.tokens, ["old-token", "new-token"], "polls with the refreshed token");
  });

  it("a failed refresh leaves the token in place with status expiring", async () => {
    const c = await creator({ token_expires_at: "2026-12-20T00:00:00.000Z", token_refreshed_at: null });
    const store = createMemoryHistoryStore([c]);
    const { graph } = fakeGraph(now, { refreshOk: false });
    assert.equal(await snapshotCreator(c, deps(store, graph), now), "polled");
    assert.equal(store.creators.get(c.id)?.token_status, "expiring");
  });

  it("expired token or a Graph auth error → dead; polling stops, nothing written", async () => {
    const expired = await creator({ token_expires_at: "2026-12-09T00:00:00.000Z" });
    const store = createMemoryHistoryStore([expired]);
    const { graph, calls } = fakeGraph(now);
    assert.equal(await snapshotCreator(expired, deps(store, graph), now), "dead");
    assert.equal(store.creators.get(expired.id)?.token_status, "dead");
    assert.equal(calls.length, 0);
    assert.deepEqual(await store.pollBatch(now.toISOString(), 50), [], "dead creators are not selected");

    const revoked = await creator({ id: "r" });
    const store2 = createMemoryHistoryStore([revoked]);
    const { graph: g2 } = fakeGraph(now, { authError: true });
    assert.equal(await snapshotCreator(revoked, deps(store2, g2), now), "dead");
    assert.equal(store2.creators.get("r")?.token_status, "dead");
    assert.equal(store2.creators.get("r")?.last_snapshot_at, revoked.last_snapshot_at);
  });
});

describe("cron: backfill on connect (step 3) and month close (step 4)", () => {
  it("first run backfills ~90 days (source=backfill), every media page, closes past months as partial where gappy", async () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const c = await creator({ history_started_at: null, last_snapshot_at: null });
    const store = createMemoryHistoryStore([c]);
    const { graph, calls } = fakeGraph(now, {
      posts: [
        { id: "p1", daysAgo: 2 },
        { id: "p2", daysAgo: 45, type: "VIDEO" },
        { id: "p3", daysAgo: 70, type: "CAROUSEL" },
        { id: "p4", daysAgo: 400 },
        { id: "p5", daysAgo: 700 },
      ],
      missingDays: ["2026-10-15"],
    });
    assert.equal(await snapshotCreator(c, deps(store, graph), now), "backfilled");

    const rows = [...store.daily.values()];
    assert.equal(rows.length, 89, "90 days minus the one Meta did not return");
    assert.ok(rows.every((r) => r.source === "backfill"));
    assert.equal(rows[0]?.day, "2026-09-11");
    assert.equal(store.daily.get("u1:2026-10-15"), undefined, "gap stays a gap");
    assert.equal(calls.filter((x) => x.startsWith("series")).length, 3, "≤30-day windows");
    assert.equal(calls.filter((x) => x.startsWith("totals")).length, 0, "no per-day totals on backfill");
    assert.equal(calls.filter((x) => x.startsWith("media")).length, 3, "every page Meta returns");
    assert.equal(store.media.size, 5);
    assert.ok(store.media.get("p5")?.insights_final_at, "old posts get insights once, then final");

    const saved = store.creators.get(c.id)!;
    assert.equal(saved.history_started_at, "2026-09-11T00:00:00.000Z");
    const months = [...store.monthly.values()].sort((a, b) => a.month.localeCompare(b.month));
    assert.deepEqual(
      months.map((m) => [m.month, m.partial, m.days_with_data]),
      [
        ["2026-09-01", true, 20],
        ["2026-10-01", true, 30],
        ["2026-11-01", false, 30],
      ],
    );
    assert.equal(months[2]?.reach_total, 3000);
    assert.equal(months[1]?.reach_total, 3000, "30 days we have, the missing day is not estimated");
  });

  it("month close runs on the 3rd and recomputes a closed month only when late data arrives", async () => {
    const c = await creator({ history_started_at: "2026-10-01T00:00:00.000Z", last_snapshot_at: "2026-12-01T00:00:00Z" });
    const store = createMemoryHistoryStore([c]);
    const { graph } = fakeGraph(new Date("2026-12-02T12:00:00Z"));
    await snapshotCreator(c, deps(store, graph), new Date("2026-12-02T12:00:00Z"));
    assert.deepEqual([...store.monthly.keys()], ["u1:2026-10-01"], "November waits for the 3rd");

    await snapshotCreator(c, deps(store, graph), new Date("2026-12-03T01:00:00Z"));
    assert.deepEqual([...store.monthly.keys()].sort(), ["u1:2026-10-01", "u1:2026-11-01"]);
    const closedAt = store.monthly.get("u1:2026-11-01")!.closed_at;

    // Next hour: November gets no new rows → not recomputed.
    await snapshotCreator(c, deps(store, graph), new Date("2026-12-03T02:00:00Z"));
    assert.equal(store.monthly.get("u1:2026-11-01")!.closed_at, closedAt);
    // Dec 3 poll refetched Dec 1–3 only; October/November closes keep their stamps.
    assert.equal(store.monthly.get("u1:2026-10-01")!.partial, true, "first history month is partial");
  });
});

describe("history store SQL", () => {
  it("is parameterized; daily upsert never wipes a stored value with a late null", async () => {
    const hs = await import("./history-store");
    assert.match(hs.UPSERT_DAILY_SQL, /reach = COALESCE\(EXCLUDED\.reach, account_daily\.reach\)/);
    assert.match(hs.UPSERT_HISTORY_MEDIA_SQL, /insights_final_at = COALESCE\(media\.insights_final_at/);
    assert.doesNotMatch(hs.UPSERT_HISTORY_MEDIA_SQL, /hidden_from_kit_at = /, "never touches hide state");
    assert.match(hs.SELECT_HISTORY_BATCH_SQL, /ORDER BY u\.last_snapshot_at ASC NULLS FIRST/);
    assert.match(hs.SAVE_USER_TOKEN_SQL, /token_status = 'ok'/);
    const seen: { text: string; values: readonly unknown[] }[] = [];
    const store = hs.createSqlHistoryStore({
      async query(text, values = []) {
        seen.push({ text, values });
        return [];
      },
    });
    await store.setTokenStatus("u1", "dead");
    await store.markSnapshot("u1", "2026-12-10T00:00:00.000Z", null);
    assert.deepEqual(seen.map((q) => q.values[0]), ["u1", "u1", "u1"]);
    assert.ok(seen.every((q) => !q.text.includes("u1")));
  });
});

describe("reconnect revives a dead token", () => {
  it("users upsert resets token_status to ok when a new token arrives", async () => {
    const { UPSERT_USER_SQL, UPSERT_INSTAGRAM_CONNECTION_SQL } = await import("./sql-store");
    assert.match(UPSERT_USER_SQL, /IS DISTINCT FROM users\.token_encrypted THEN 'ok'/);
    assert.match(UPSERT_INSTAGRAM_CONNECTION_SQL, /IS DISTINCT FROM connections\.token_encrypted THEN 'ok'/);
  });
});
