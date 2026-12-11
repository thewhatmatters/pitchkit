import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asQueryRows } from "./postgres";
import {
  backfillMonthsToClose,
  backfillWindows,
  closeMonth,
  dailyRowsFromGraph,
  demographicsDue,
  insightsFinalAt,
  mediaInsightsDue,
  mergeDaily,
  monthsToClose,
  pollWindow,
  selectPollBatch,
  SELECT_POLL_BATCH_SQL,
  tokenDecision,
  type AccountDaily,
  type MonthMedia,
  type PollCandidate,
} from "./snapshots";

const U = "u1";
const at = (iso: string) => new Date(iso);

function daily(day: string, partial: Partial<AccountDaily> = {}): AccountDaily {
  return {
    user_id: U,
    day,
    source: "poll",
    fetched_at: "2026-12-01T00:00:00.000Z",
    followers: null,
    reach: null,
    views: null,
    accounts_engaged: null,
    total_interactions: null,
    likes: null,
    comments: null,
    saves: null,
    shares: null,
    profile_links_taps: null,
    ...partial,
  };
}

function fullMonth(month: string, days: number, skip: number[] = []): AccountDaily[] {
  const rows: AccountDaily[] = [];
  for (let d = 1; d <= days; d++) {
    if (skip.includes(d)) continue;
    const day = `${month.slice(0, 7)}-${String(d).padStart(2, "0")}`;
    rows.push(daily(day, { followers: 1000 + d, reach: 100, views: 200 }));
  }
  return rows;
}

describe("backfill on connect", () => {
  it("covers the last 90 full UTC days in ≤30-day Graph windows", () => {
    const windows = backfillWindows(at("2026-12-10T15:30:00Z"));
    assert.equal(windows.length, 3);
    assert.equal(windows[0]!.since.toISOString(), "2026-09-11T00:00:00.000Z");
    assert.equal(windows[2]!.until.toISOString(), "2026-12-10T00:00:00.000Z");
    for (const w of windows) assert.ok(w.until.getTime() - w.since.getTime() <= 30 * 86400000);
  });

  it("maps Graph daily series onto account_daily rows without zero-filling", () => {
    const rows = dailyRowsFromGraph({
      userId: U,
      source: "backfill",
      fetchedAt: "2026-12-10T00:00:00Z",
      series: [
        {
          name: "reach",
          values: [
            { value: 120, end_time: "2026-12-02T08:00:00+0000" },
            { value: null, end_time: "2026-12-03T08:00:00+0000" },
          ],
        },
        { name: "follower_count", values: [{ value: 990, end_time: "2026-12-02T08:00:00+0000" }] },
        { name: "unknown_metric", values: [{ value: 5, end_time: "2026-12-02T08:00:00+0000" }] },
      ],
    });
    assert.deepEqual(
      rows.map((r) => [r.day, r.reach, r.followers, r.source]),
      [
        ["2026-12-02", 120, 990, "backfill"],
        ["2026-12-03", null, null, "backfill"],
      ],
    );
  });

  it("closes every past month the backfill reached, from the first backfilled day", () => {
    const rows = [daily("2026-09-11", { reach: 1 }), daily("2026-12-09", { reach: 1 })];
    assert.deepEqual(backfillMonthsToClose(at("2026-12-10T00:00:00Z"), rows), [
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
    ]);
  });
});

describe("hourly cron", () => {
  const now = at("2026-12-10T12:00:00Z");
  const row = (id: string, last: string | null, extra: Partial<PollCandidate> = {}): PollCandidate => ({
    id,
    last_snapshot_at: last,
    disconnected_at: null,
    token_status: "ok",
    has_token: true,
    ...extra,
  });

  it("takes creators >20h stale, oldest first (never-polled first), capped at 50", () => {
    const picked = selectPollBatch(
      [
        row("fresh", "2026-12-10T00:00:00Z"),
        row("old", "2026-12-08T00:00:00Z"),
        row("never", null),
        row("stale", "2026-12-09T15:00:00Z"),
        row("dead", null, { token_status: "dead" }),
        row("gone", null, { disconnected_at: "2026-12-01T00:00:00Z" }),
        row("notoken", null, { has_token: false }),
      ],
      now,
    );
    assert.deepEqual(picked.map((r) => r.id), ["never", "old", "stale"]);
    const many = Array.from({ length: 80 }, (_, i) => row(`u${String(i).padStart(2, "0")}`, null));
    assert.equal(selectPollBatch(many, now).length, 50);
  });

  it("refetches the last 3 UTC days", () => {
    const w = pollWindow(now);
    assert.equal(w.since.toISOString(), "2026-12-08T00:00:00.000Z");
    assert.equal(w.until.toISOString(), now.toISOString());
  });

  it("a late null never wipes a stored value; a refetched value wins", () => {
    const prev = daily("2026-12-08", { reach: 100, followers: 50, source: "backfill" });
    const next = daily("2026-12-08", { reach: 140, followers: null });
    const merged = mergeDaily(prev, next);
    assert.equal(merged.reach, 140);
    assert.equal(merged.followers, 50);
    assert.equal(merged.source, "poll");
  });

  it("SQL selection mirrors the rule (oldest first, stale cutoff, limit)", () => {
    assert.match(SELECT_POLL_BATCH_SQL, /ORDER BY u\.last_snapshot_at ASC NULLS FIRST/);
    assert.match(SELECT_POLL_BATCH_SQL, /last_snapshot_at < \$1::timestamptz/);
    assert.match(SELECT_POLL_BATCH_SQL, /LIMIT \$2/);
    assert.match(SELECT_POLL_BATCH_SQL, /token_status <> 'dead'/);
  });

  it("refreshes post insights under 30 days, then marks them final", () => {
    assert.equal(mediaInsightsDue({ posted_at: "2026-11-20T00:00:00Z" }, now), true);
    assert.equal(mediaInsightsDue({ posted_at: "2026-11-01T00:00:00Z" }, now), false);
    assert.equal(mediaInsightsDue({ posted_at: "2026-12-01T00:00:00Z", insights_final_at: "x" }, now), false);
    assert.equal(insightsFinalAt("2026-11-01T00:00:00Z", now), now.toISOString());
    assert.equal(insightsFinalAt("2026-12-01T00:00:00Z", now), null);
  });

  it("saves demographics weekly and on the last day of the month", () => {
    assert.equal(demographicsDue(null, now), true);
    assert.equal(demographicsDue("2026-12-05T00:00:00Z", now), false);
    assert.equal(demographicsDue("2026-12-03T00:00:00Z", now), true);
    assert.equal(demographicsDue("2026-12-28T00:00:00Z", at("2026-12-31T05:00:00Z")), true);
    assert.equal(demographicsDue("2026-12-31T01:00:00Z", at("2026-12-31T05:00:00Z")), false);
  });
});

describe("token refresh rule", () => {
  const now = at("2026-12-10T00:00:00Z");
  it("refreshes once ≥24h old and within 20 days of expiry", () => {
    assert.deepEqual(
      tokenDecision({ now, expiresAt: "2026-12-25T00:00:00Z", refreshedAt: "2026-10-26T00:00:00Z" }),
      { action: "refresh", status: "expiring" },
    );
  });
  it("leaves a token with more than 20 days left", () => {
    assert.deepEqual(
      tokenDecision({ now, expiresAt: "2027-01-20T00:00:00Z", refreshedAt: "2026-11-21T00:00:00Z" }),
      { action: "none", status: "ok" },
    );
  });
  it("waits until the token is 24h old", () => {
    assert.deepEqual(
      tokenDecision({ now, expiresAt: "2026-12-20T00:00:00Z", refreshedAt: "2026-12-09T12:00:00Z" }),
      { action: "none", status: "expiring" },
    );
  });
  it("an expired token is dead (polling stops)", () => {
    assert.deepEqual(
      tokenDecision({ now, expiresAt: "2026-12-09T00:00:00Z", refreshedAt: null }),
      { action: "dead", status: "dead" },
    );
  });
});

describe("month close", () => {
  it("closes last month only on/after the 3rd", () => {
    const base = { historyStartedAt: "2026-10-15T00:00:00Z", closed: [] as string[] };
    assert.deepEqual(monthsToClose({ ...base, now: at("2026-12-02T23:00:00Z") }), ["2026-10-01"]);
    assert.deepEqual(monthsToClose({ ...base, now: at("2026-12-03T00:00:00Z") }), [
      "2026-10-01",
      "2026-11-01",
    ]);
    assert.deepEqual(
      monthsToClose({ ...base, now: at("2026-12-03T00:00:00Z"), closed: ["2026-10-01", "2026-11-01"] }),
      [],
    );
    assert.deepEqual(
      monthsToClose({
        ...base,
        now: at("2026-12-03T00:00:00Z"),
        closed: ["2026-10-01", "2026-11-01"],
        lateDataMonths: ["2026-11-01"],
      }),
      ["2026-11-01"],
      "recomputed only when late data arrives",
    );
    assert.deepEqual(monthsToClose({ ...base, historyStartedAt: null, now: at("2026-12-03T00:00:00Z") }), []);
  });

  const media: MonthMedia[] = [
    { posted_at: "2026-11-03T10:00:00Z", media_type: "VIDEO", product_type: "REELS", like_count: 10, comments_count: 2, reach: 1000, saves: 5, shares: 3 },
    { posted_at: "2026-11-10T10:00:00Z", media_type: "VIDEO", product_type: "REELS", like_count: 20, comments_count: 0, reach: 3000, saves: 0, shares: 0 },
    { posted_at: "2026-11-12T10:00:00Z", media_type: "IMAGE", product_type: "FEED", like_count: 5, comments_count: 1, reach: 400, saves: 0, shares: 0 },
    { posted_at: "2026-11-20T10:00:00Z", media_type: "CAROUSEL", product_type: "FEED", like_count: 5, comments_count: 0, reach: null, saves: null, shares: null },
    { posted_at: "2026-10-30T10:00:00Z", media_type: "IMAGE", product_type: "FEED", like_count: 99, comments_count: 0, reach: 99, saves: 0, shares: 0 },
  ];

  it("a full month: followers start/end, totals, medians per format, Engagement rate sum÷sum", () => {
    const row = closeMonth({
      userId: U,
      month: "2026-11-01",
      daily: fullMonth("2026-11-01", 30),
      media,
      historyStartedAt: "2026-09-11T00:00:00Z",
      now: at("2026-12-03T01:00:00Z"),
    });
    assert.equal(row.followers_start, 1001);
    assert.equal(row.followers_end, 1030);
    assert.equal(row.reach_total, 3000);
    assert.equal(row.views_total, 6000);
    assert.equal(row.posts, 4);
    assert.equal(row.median_reach_reel, 2000);
    assert.equal(row.median_reach_feed, 400);
    assert.equal(row.median_reach_carousel, null, "no reach → null, not 0");
    assert.equal(row.engagement_rate, (12 + 8 + 20 + 6) / (1000 + 3000 + 400));
    assert.equal(row.days_with_data, 30);
    assert.equal(row.partial, false);
    assert.equal(row.closed_at, "2026-12-03T01:00:00.000Z");
  });

  it("a gap makes the month partial and is never filled", () => {
    const row = closeMonth({
      userId: U,
      month: "2026-11-01",
      daily: fullMonth("2026-11-01", 30, [14, 15, 16]),
      media: [],
      historyStartedAt: "2026-09-11T00:00:00Z",
      now: at("2026-12-03T01:00:00Z"),
    });
    assert.equal(row.partial, true);
    assert.equal(row.days_with_data, 27);
    assert.equal(row.reach_total, 2700, "sum of days we have only");
    assert.equal(row.engagement_rate, null);
  });

  it("the first history month is partial; a month with no data has null totals", () => {
    const first = closeMonth({
      userId: U,
      month: "2026-10-01",
      daily: fullMonth("2026-10-01", 31),
      media: [],
      historyStartedAt: "2026-10-01T00:00:00Z",
      now: at("2026-11-03T00:00:00Z"),
    });
    assert.equal(first.partial, true);
    const empty = closeMonth({
      userId: U,
      month: "2026-08-01",
      daily: [],
      media: [],
      historyStartedAt: "2026-06-01T00:00:00Z",
      now: at("2026-09-03T00:00:00Z"),
    });
    assert.equal(empty.reach_total, null);
    assert.equal(empty.followers_start, null);
    assert.equal(empty.partial, true);
  });
});

describe("cron runner", () => {
  it("no Hyperdrive → no-op; with SQL → selects with the 20h cutoff and batch of 50", async () => {
    const { runSnapshotCron, pollCutoff } = await import("./snapshot-cron");
    assert.deepEqual(await runSnapshotCron({}, at("2026-12-10T12:00:00Z")), { ran: false, selected: 0 });
    const seen: unknown[][] = [];
    const result = await runSnapshotCron({}, at("2026-12-10T12:00:00Z"), {
      async query(text, values = []) {
        assert.equal(text, SELECT_POLL_BATCH_SQL);
        seen.push([...values]);
        return asQueryRows([{ id: "a" }, { id: "b" }]);
      },
    });
    assert.deepEqual(result, { ran: true, selected: 2 });
    assert.deepEqual(seen[0], ["2026-12-09T16:00:00.000Z", 50]);
    assert.equal(pollCutoff(at("2026-12-10T12:00:00Z")), "2026-12-09T16:00:00.000Z");
  });
});
