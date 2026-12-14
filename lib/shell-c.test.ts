import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RANGE_LOCK_NOTE } from "./copy";
import { INSIGHTS_RANGES, rangeOpen, rangeShowsProLock } from "./insights-range";
import { SELECT_HISTORY_BATCH_SQL } from "./history-store";
import { SHELL_TABS, shellViewFromQuery } from "./shell-tabs";
import { doNextRows, hotPost, railSentence, todaySentence, todayVariant } from "./shell-today";
import { buildWeekRows, rangeSummary, weekLabel, weeksForRange, type DailyPoint } from "./week-rows";
import type { Media } from "./schema";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function days(to: string, n: number, f: (i: number) => Partial<DailyPoint> = () => ({})): DailyPoint[] {
  const end = Date.parse(`${to}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => {
    const day = new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    return { day, reach: 100, followers: 1000 + i, ...f(i) };
  });
}

function post(posted_at: string, reach: number | null, extra: Partial<Media> = {}): Media {
  return {
    id: posted_at, user_id: "u", ig_media_id: posted_at, permalink: "", posted_at, media_type: "IMAGE",
    product_type: null, caption: null, r2_key: "k", like_count: 10, comments_count: 0, reach, saves: 0, shares: 0,
    impressions: null, fetched_at: posted_at, insights_fetched_at: null, hidden_from_kit_at: null, ...extra,
  };
}

describe("Shell C tabs (one config; History is an Insights range)", () => {
  it("tabs are Insights, Kit, Pitches; Pitches carries the display-only Pro tag", () => {
    assert.deepEqual(SHELL_TABS.map((t) => t.id), ["insights", "kit", "pitches"]);
    assert.equal(SHELL_TABS.find((t) => t.id === "pitches")?.proTag, true);
  });
  it("old links keep working", () => {
    const o = { pitches: true, kitFirst: false };
    assert.deepEqual(shellViewFromQuery("history", undefined, o), { view: "insights", range: "year", editing: false });
    assert.deepEqual(shellViewFromQuery("pitchkit", undefined, o), { view: "kit", range: "30d", editing: true });
    assert.deepEqual(shellViewFromQuery("edit", undefined, o), { view: "kit", range: "30d", editing: true });
    assert.deepEqual(shellViewFromQuery("today", undefined, o), { view: "kit", range: "30d", editing: false });
    assert.deepEqual(shellViewFromQuery("pitches", undefined, { pitches: false, kitFirst: false }).view, "insights");
    assert.deepEqual(shellViewFromQuery("insights", "90d", o), { view: "insights", range: "90d", editing: false });
    assert.deepEqual(shellViewFromQuery("account", undefined, o).view, "account");
  });
  it("default tab is Insights; Kit during first sync and offline", () => {
    assert.equal(shellViewFromQuery(undefined, "nope", { pitches: false, kitFirst: false }).view, "insights");
    assert.equal(shellViewFromQuery(undefined, undefined, { pitches: false, kitFirst: true }).view, "kit");
  });
});

describe("Insights range: Pro lock is display only; free keeps saving", () => {
  it("90 days and Year show the lock, every range is open for every plan", () => {
    assert.deepEqual(INSIGHTS_RANGES.filter(rangeShowsProLock), ["90d", "year"]);
    for (const r of INSIGHTS_RANGES) {
      assert.equal(rangeOpen(r, "free"), true);
      assert.equal(rangeOpen(r, null), true);
    }
  });
  it("the snapshot cron never filters on plan or age; snapshots are only deleted by the full erase", () => {
    assert.doesNotMatch(SELECT_HISTORY_BATCH_SQL, /plan/);
    assert.doesNotMatch(SELECT_HISTORY_BATCH_SQL, /history_started_at\s*[<>]/);
    for (const file of ["lib/history-store.ts", "lib/snapshot-cron.ts", "lib/sql-store.ts", "worker.ts"]) {
      const src = read(file);
      assert.doesNotMatch(src, /DELETE FROM account_(daily|monthly)/, `${file} prunes snapshots`);
      assert.doesNotMatch(src, /\bplan\b\s*(===|!==|=|<>)\s*['"](free|paid)['"]/, `${file} branches on plan`);
    }
    assert.match(RANGE_LOCK_NOTE, /keeps saving/);
  });
});

describe("week rows", () => {
  it("labels", () => {
    assert.equal(weekLabel("2026-08-28", "2026-09-03"), "Aug 28 to Sep 3");
    assert.equal(weekLabel("2026-08-21", "2026-08-27"), "Aug 21 to 27");
  });
  it("rolling weeks ending today; a gap leaves reach empty instead of inventing it", () => {
    const daily = days("2026-12-13", 21, (i) => (i === 3 ? { reach: null } : {}));
    const rows = buildWeekRows({ daily, media: [post("2026-12-12T10:00:00Z", 500)], today: "2026-12-13", days: 365 });
    assert.equal(rows.length, 3, "stops before the first stored day");
    assert.deepEqual([rows[0]!.from, rows[0]!.to], ["2026-12-07", "2026-12-13"]);
    assert.equal(rows[0]!.reach, 700);
    assert.equal(rows[0]!.posts, 1);
    assert.equal(rows[0]!.newFollowers, 7);
    assert.equal(rows[0]!.engagementRate, 10 / 500);
    assert.equal(rows[2]!.reach, null, "the week with the missing day");
    assert.equal(rows[2]!.newFollowers, null, "no day before the first stored day");
    assert.equal(weeksForRange(rows, "7d").length, 1);
  });
  it("range summary compares only complete windows; falls back to the Graph series", () => {
    const daily = days("2026-12-13", 14);
    const s = rangeSummary({ daily, media: [], today: "2026-12-13", days: 7 });
    assert.equal(s.reach, 700);
    assert.equal(s.reachChangePercent, 0);
    const none = rangeSummary({ daily: [], media: [], today: "2026-12-13", days: 30 });
    assert.equal(none.reach, null);
    const series = days("2026-12-13", 30).map((d) => ({ day: d.day, reach: 10 }));
    assert.equal(rangeSummary({ daily: [], media: [], reachSeries: series, today: "2026-12-13", days: 30 }).reach, 300);
    assert.equal(rangeSummary({ daily: [], media: [], reachSeries: series, today: "2026-12-13", days: 30 }).reachChangePercent, null);
  });
});

describe("Today", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("variant: reading while the grid pulls, first week after connect, then returning", () => {
    assert.equal(todayVariant({ gridReady: false, connectedAt: null, now }), "reading");
    assert.equal(todayVariant({ gridReady: true, connectedAt: "2026-12-10T00:00:00Z", now }), "first");
    assert.equal(todayVariant({ gridReady: true, connectedAt: "2026-11-01T00:00:00Z", now }), "returning");
  });
  it("hot post needs 2x typical reach this week; otherwise reach or a quiet line", () => {
    const reel = post("2026-12-08T10:00:00Z", 2400, { media_type: "VIDEO", product_type: "REELS" });
    assert.equal(hotPost([reel], 1000, now)?.ratio, 2.4);
    assert.equal(hotPost([reel], 1300, now), null);
    assert.equal(
      todaySentence({ variant: "returning", firstName: "Noor", posts: [reel], typicalReach: 1000, reach30: null, reach7: null, now }),
      "Tuesday’s Reel is already at twice your typical reach. It’s a good week to send your kit.",
    );
    assert.equal(
      todaySentence({ variant: "returning", firstName: "Noor", posts: [], typicalReach: 1000, reach30: null, reach7: 26100, now }),
      "Your posts reached 26,100 people in the last 7 days.",
    );
  });
  it("Do next: no notifications or waiting-on-you rows; intro and rates only when missing", () => {
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    assert.deepEqual(ids(doNextRows({ variant: "first", hasIntro: false, hasRates: false, typicalReach: 11200 })), ["intro", "copy", "rates"]);
    assert.deepEqual(ids(doNextRows({ variant: "returning", hasIntro: true, hasRates: true, typicalReach: 11200 })), ["copy"]);
    assert.deepEqual(ids(doNextRows({ variant: "reading", hasIntro: false, hasRates: false, typicalReach: null })), ["intro", "look"]);
    assert.doesNotMatch(read("lib/shell-today.ts"), /follow up|waiting|notif/i);
  });
  it("rail sentence", () => {
    assert.equal(
      railSentence({ typicalReach: 11200, nonFollowerReachPercent: 71, followers: 18400 }),
      "A typical post reaches 11.2K people, and 71% of them don’t follow yet.",
    );
  });
});

describe("window end", () => {
  it("ends on the latest stored day, not today (Meta is up to 48h late)", async () => {
    const { windowEnd } = await import("./week-rows");
    assert.equal(windowEnd(days("2026-12-11", 3), null, "2026-12-13"), "2026-12-11");
    assert.equal(windowEnd([], [{ day: "2026-12-12", reach: 1 }], "2026-12-13"), "2026-12-12");
    assert.equal(windowEnd([], null, "2026-12-13"), "2026-12-12");
  });
});

describe("reach chart follows the range only as far as stored days go", () => {
  it("stored days cover the range → the range; otherwise the Graph 30 days, labelled as 30 days", async () => {
    const { chartSeriesForRange } = await import("./week-rows");
    const daily = days("2026-12-12", 100).map((d) => ({ day: d.day, reach: d.reach }));
    const graph = days("2026-12-12", 30).map((d) => ({ day: d.day, reach: 5 }));
    assert.equal(chartSeriesForRange({ range: "90d", reachDaily: daily, graphSeries: graph }).series.length, 90);
    assert.equal(chartSeriesForRange({ range: "90d", reachDaily: daily, graphSeries: graph }).covers, "90d");
    assert.deepEqual(chartSeriesForRange({ range: "year", reachDaily: daily, graphSeries: graph }).covers, "30d");
    assert.equal(chartSeriesForRange({ range: "year", reachDaily: daily, graphSeries: graph }).series.length, 30);
    assert.equal(chartSeriesForRange({ range: "7d", reachDaily: [], graphSeries: graph }).series.length, 7);
    assert.equal(chartSeriesForRange({ range: "7d", reachDaily: [], graphSeries: graph }).covers, "7d");
  });
});

describe("missing days inside a window", () => {
  it("counts days without reach only when stored days reach back to the window start", async () => {
    const { missingInWindow, rangeSummary } = await import("./week-rows");
    const gap = days("2026-12-12", 100, (i) => (i >= 58 && i <= 60 ? { reach: null } : {}));
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 90 }).missingDays, 3);
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 90 }).reach, null);
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 30 }).missingDays, 0);
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 365 }).missingDays, null, "not enough days yet");
    const one = days("2026-12-12", 10, (i) => (i === 9 ? { reach: null } : {}));
    assert.equal(rangeSummary({ daily: one, media: [], today: "2026-12-12", days: 7 }).missingDays, 1);
    assert.equal(missingInWindow([], "2026-12-01", "2026-12-07"), null);
  });
  it("wording per range, singular and plural", async () => {
    const { insightsMissingDaysSentence, INSIGHTS_RANGE_EMPTY_SENTENCE } = await import("./copy");
    assert.equal(insightsMissingDaysSentence(1, 90), "Instagram sent no numbers for 1 of the last 90 days, so there is no 90-day total.");
    assert.equal(insightsMissingDaysSentence(3, 30), "Instagram sent no numbers for 3 of the last 30 days, so there is no 30-day total.");
    assert.equal(insightsMissingDaysSentence(1, 7), "Instagram sent no numbers for 1 of the last 7 days, so there is no 7-day total.");
    assert.equal(insightsMissingDaysSentence(2, 365), "Instagram sent no numbers for 2 days of the last year, so there is no total for the year.");
    assert.equal(insightsMissingDaysSentence(1, 365), "Instagram sent no numbers for 1 day of the last year, so there is no total for the year.");
    assert.equal(INSIGHTS_RANGE_EMPTY_SENTENCE, "Pitchkit shows your reach here once Instagram has sent a full window of days.");
  });
});
