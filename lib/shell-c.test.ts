import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { INSIGHTS_RANGES, RANGE_DAYS, rangeOpen, rangeShowsProLock } from "./insights-range";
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

describe("Insights range: every range open, no lock shown; free keeps saving", () => {
  it("every range is open for every plan (the plan helper stays, unused by the display)", () => {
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
  });
});

describe("week rows", () => {
  it("labels", () => {
    assert.equal(weekLabel("2026-08-28", "2026-09-03"), "Aug 28 to Sep 3");
    assert.equal(weekLabel("2026-08-21", "2026-08-27"), "Aug 21 to 27");
  });
  it("rolling weeks ending today; a gap is counted, never invented, and never wipes the week", () => {
    const daily = days("2026-12-13", 21, (i) => (i === 3 ? { reach: null } : {}));
    const rows = buildWeekRows({ daily, media: [post("2026-12-12T10:00:00Z", 500)], today: "2026-12-13", days: 365 });
    assert.equal(rows.length, 3, "stops before the first stored day");
    assert.deepEqual([rows[0]!.from, rows[0]!.to], ["2026-12-07", "2026-12-13"]);
    assert.equal(rows[0]!.reach, 700);
    assert.equal(rows[0]!.posts, 1);
    // New followers = the sum of the days' new followers (Instagram follower_count), never end − start.
    assert.equal(rows[0]!.newFollowers, 1014 + 1015 + 1016 + 1017 + 1018 + 1019 + 1020);
    assert.equal(rows[0]!.engagementRate, 10 / 500);
    assert.equal(rows[2]!.reach, 600, "the week with the missing day: the six days we have");
    assert.equal(rows[2]!.missingDays, 1);
    assert.equal(rows[2]!.through, null);
    assert.equal(rows[2]!.newFollowers, 1000 + 1001 + 1002 + 1003 + 1004 + 1005 + 1006);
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
      todaySentence({ variant: "returning", firstName: "Noor", posts: [reel], typicalReach: 1000, typicalPosts: 5, reach30: null, reach7: null, now }),
      "Tuesday’s Reel is already at twice your typical reach. It’s a good week to send your kit.",
    );
    // Typical from fewer than 5 posts: no comparison, so no hot-post sentence (the next sentence instead).
    assert.equal(
      todaySentence({ variant: "returning", firstName: "Noor", posts: [reel], typicalReach: 1000, typicalPosts: 4, reach30: null, reach7: 26100, now }),
      "Your daily reach added up to 26,100 over the last 7 days.",
    );
    assert.equal(
      todaySentence({ variant: "returning", firstName: "Noor", posts: [], typicalReach: 1000, typicalPosts: 6, reach30: null, reach7: 26100, now }),
      "Your daily reach added up to 26,100 over the last 7 days.",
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
  it("ends yesterday, or today once today's reach is stored (pending days move the coverage, not the window)", async () => {
    const { windowEnd } = await import("./week-rows");
    assert.equal(windowEnd(days("2026-12-11", 3), null, "2026-12-13"), "2026-12-12");
    assert.equal(windowEnd([], [{ day: "2026-12-12", reach: 1 }], "2026-12-13"), "2026-12-12");
    assert.equal(windowEnd([], null, "2026-12-13"), "2026-12-12");
    assert.equal(windowEnd(days("2026-12-13", 3), null, "2026-12-13"), "2026-12-13");
  });
});

describe("reach chart plots what exists for the selected range", () => {
  it("stored days cover the range → the range; a shorter history plots what exists, still titled by the range", async () => {
    const { chartSeriesForRange } = await import("./week-rows");
    const daily = days("2026-12-12", 100).map((d) => ({ day: d.day, reach: d.reach }));
    const graph = days("2026-12-12", 30).map((d) => ({ day: d.day, reach: 5 }));
    assert.equal(chartSeriesForRange({ range: "90d", reachDaily: daily, graphSeries: graph }).series.length, 90);
    assert.equal(chartSeriesForRange({ range: "90d", reachDaily: daily, graphSeries: graph }).covers, "90d");
    assert.deepEqual(chartSeriesForRange({ range: "year", reachDaily: daily, graphSeries: graph }).covers, "year");
    assert.equal(chartSeriesForRange({ range: "year", reachDaily: daily, graphSeries: graph }).series.length, 100);
    assert.equal(chartSeriesForRange({ range: "year", reachDaily: [], graphSeries: graph }).series.length, 30);
    assert.equal(chartSeriesForRange({ range: "7d", reachDaily: [], graphSeries: graph }).series.length, 7);
    assert.equal(chartSeriesForRange({ range: "7d", reachDaily: [], graphSeries: graph }).covers, "7d");
  });
});

describe("missing days inside a window", () => {
  it("counts days without reach only when stored days reach back to the window start", async () => {
    const { missingInWindow, rangeSummary } = await import("./week-rows");
    const gap = days("2026-12-12", 100, (i) => (i >= 58 && i <= 60 ? { reach: null } : {}));
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 90 }).missingDays, 3);
    // One gap never wipes the total: the days we have, with the gap named.
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 90 }).reach, 8700);
    assert.equal(rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 30 }).missingDays, 0);
    // History shorter than the range: the days we have, from the first stored day (days before it are not gaps).
    const year = rangeSummary({ daily: gap, media: [], today: "2026-12-12", days: 365 });
    assert.equal(year.reach, 9700);
    assert.equal(year.missingDays, 3);
    assert.equal(year.partial?.start, gap[0]!.day);
    assert.equal(rangeSummary({ daily: [], media: [], today: "2026-12-12", days: 365 }).missingDays, null, "no days at all");
    // The window's last day without reach is pending (inside the reporting delay), not missing.
    const one = days("2026-12-12", 10, (i) => (i === 9 ? { reach: null } : {}));
    assert.equal(rangeSummary({ daily: one, media: [], today: "2026-12-12", days: 7 }).missingDays, 0);
    assert.equal(rangeSummary({ daily: one, media: [], today: "2026-12-12", days: 7 }).partial?.end, "2026-12-11");
    // Past the delay it is a gap.
    assert.equal(rangeSummary({ daily: one, media: [], today: "2026-12-12", instagramToday: "2026-12-15", days: 7 }).missingDays, 1);
    assert.equal(missingInWindow([], "2026-12-01", "2026-12-07"), null);
  });
  it("wording: gaps over half the range have no total (one template per range)", async () => {
    const { insightsMostMissingSentence, INSIGHTS_RANGE_EMPTY_SENTENCE } = await import("./copy");
    assert.equal(insightsMostMissingSentence(30), "Instagram sent no numbers for most of the last 30 days, so there is no total.");
    assert.equal(insightsMostMissingSentence(7), "Instagram sent no numbers for most of the last 7 days, so there is no total.");
    assert.equal(insightsMostMissingSentence(365), "Instagram sent no numbers for most of the last year, so there is no total.");
    assert.equal(INSIGHTS_RANGE_EMPTY_SENTENCE, "Pitchkit shows your reach here once Instagram has sent a full window of days.");
  });
});

describe("today is pending, not missing (Randy, 2026-12-14)", () => {
  const TODAY = "2026-12-14";
  const media: Media[] = [];
  const pastOnly = (n: number) => days("2026-12-13", n);

  it("today is Instagram's day (the Pacific date: Graph days end at midnight Pacific), across the day boundary", async () => {
    const { snapshotToday } = await import("./week-rows");
    // Winter: Instagram's day ends at 08:00 UTC.
    assert.equal(snapshotToday(new Date("2026-12-15T07:59:59.999Z")), "2026-12-14");
    assert.equal(snapshotToday(new Date("2026-12-15T08:00:00.000Z")), "2026-12-15");
    // A Los Angeles evening is already the next UTC day, but Instagram is still counting the same day.
    assert.equal(snapshotToday(new Date("2026-12-14T17:00:00-08:00")), "2026-12-14");
    // Summer: the boundary is 07:00 UTC.
    assert.equal(snapshotToday(new Date("2026-07-15T06:59:00Z")), "2026-07-14");
    assert.equal(snapshotToday(new Date("2026-07-15T07:00:00Z")), "2026-07-15");
  });

  it("first sync: no stored days → today pending, no totals, no missing days, no week rows", async () => {
    const { buildInsightsHistory } = await import("./week-rows");
    const h = buildInsightsHistory({ daily: [], media, reachSeries: null, today: TODAY });
    assert.equal(h.today.reachPending, true);
    assert.equal(h.today.day, TODAY);
    for (const r of INSIGHTS_RANGES) {
      assert.equal(h.summaries[r].reach, null);
      assert.equal(h.summaries[r].missingDays, null);
    }
    assert.deepEqual(h.weeks, []);
    assert.deepEqual(h.reachDaily, []);
  });

  it("today pending with every past day present: totals and deltas stay complete at 7, 30, 90 days and Year", async () => {
    const { buildInsightsHistory, chartSeriesForRange } = await import("./week-rows");
    // 730 past days, plus a today row Meta sent followers for but no reach yet.
    const daily = [...pastOnly(730), { day: TODAY, reach: null, followers: 2000 }];
    const h = buildInsightsHistory({ daily, media, reachSeries: null, today: TODAY });
    assert.equal(h.today.reachPending, true);
    assert.equal(h.today.followersPending, false);
    for (const r of INSIGHTS_RANGES) {
      const s = h.summaries[r];
      assert.equal(s.reach, 100 * RANGE_DAYS[r], r);
      assert.equal(s.missingDays, 0, r);
      assert.equal(s.reachChangePercent, 0, r);
      assert.notEqual(s.newFollowers, null, r);
      const chart = chartSeriesForRange({ range: r, reachDaily: h.reachDaily, graphSeries: null, today: TODAY });
      assert.equal(chart.series.length, RANGE_DAYS[r], r);
      assert.equal(chart.series.at(-1)?.day, "2026-12-13", r);
      assert.ok(chart.series.every((p) => p.reach != null), `${r}: no gap drawn for today`);
    }
    assert.equal(h.weeks[0]?.to, "2026-12-13");
    assert.equal(h.weeks[0]?.reach, 700);
    // The followers series keeps today: its value is stored.
    assert.equal(h.followersDaily?.at(-1)?.day, TODAY);
  });

  it("today pending plus a real past gap: only the past day counts as missing", async () => {
    const { buildInsightsHistory, chartSeriesForRange } = await import("./week-rows");
    const daily = [...pastOnly(100).map((d) => (d.day === "2026-12-10" ? { ...d, reach: null } : d)), { day: TODAY, reach: null, followers: null }];
    const h = buildInsightsHistory({ daily, media, reachSeries: null, today: TODAY });
    assert.equal(h.today.reachPending, true);
    assert.equal(h.today.followersPending, true);
    assert.equal(h.summaries["7d"].reach, 600);
    assert.equal(h.summaries["7d"].missingDays, 1);
    assert.deepEqual(h.summaries["7d"].partial?.gapDays, ["2026-12-10"]);
    assert.equal(h.summaries["30d"].missingDays, 1);
    assert.equal(h.summaries["90d"].missingDays, 1);
    const chart = chartSeriesForRange({ range: "7d", reachDaily: h.reachDaily, graphSeries: null, today: TODAY });
    assert.deepEqual(chart.series.filter((p) => p.reach == null).map((p) => p.day), ["2026-12-10"]);
    assert.equal(chart.series.at(-1)?.day, "2026-12-13");
  });

  it("today collected: a normal point that ends every window", async () => {
    const { buildInsightsHistory, chartSeriesForRange } = await import("./week-rows");
    const daily = days(TODAY, 100);
    const h = buildInsightsHistory({ daily, media, reachSeries: null, today: TODAY });
    assert.equal(h.today.reachPending, false);
    assert.equal(h.summaries["7d"].reach, 700);
    assert.equal(h.summaries["7d"].missingDays, 0);
    assert.equal(h.weeks[0]?.to, TODAY);
    assert.equal(chartSeriesForRange({ range: "30d", reachDaily: h.reachDaily, graphSeries: null, today: TODAY }).series.at(-1)?.day, TODAY);
  });

  it("the Graph 30-day series: a null today is dropped, a stored one is drawn", async () => {
    const { chartSeriesForRange, windowEnd } = await import("./week-rows");
    const graph = [...days("2026-12-13", 30).map((d) => ({ day: d.day, reach: 5 })), { day: TODAY, reach: null }];
    const pending = chartSeriesForRange({ range: "30d", reachDaily: [], graphSeries: graph, today: TODAY });
    assert.equal(pending.series.length, 30);
    assert.equal(pending.series.at(-1)?.day, "2026-12-13");
    assert.equal(windowEnd([], graph, TODAY), "2026-12-13");
    const collected = [...graph.slice(0, -1), { day: TODAY, reach: 7 }];
    assert.equal(chartSeriesForRange({ range: "30d", reachDaily: [], graphSeries: collected, today: TODAY }).series.at(-1)?.day, TODAY);
    assert.equal(windowEnd([], collected, TODAY), TODAY);
  });

  it("the day boundary: yesterday's late row is a past day; the new today starts pending", async () => {
    const { buildInsightsHistory, snapshotToday } = await import("./week-rows");
    const daily = [...days("2026-12-14", 10)];
    const before = buildInsightsHistory({ daily, media, reachSeries: null, today: snapshotToday(new Date("2026-12-15T07:59:00Z")) });
    assert.equal(before.today.reachPending, false);
    const after = buildInsightsHistory({ daily, media, reachSeries: null, today: snapshotToday(new Date("2026-12-15T08:01:00Z")) });
    assert.equal(after.today.day, "2026-12-15");
    assert.equal(after.today.reachPending, true);
    assert.equal(after.summaries["7d"].reach, 700);
    assert.equal(after.reachDaily.at(-1)?.day, "2026-12-14");
  });

  it("the UI words live in lib/copy.ts and are wired into the chart and the week table", () => {
    const copy = read("lib/copy.ts");
    assert.match(copy, /TODAY_PENDING_LABEL = "Gathering data"/);
    assert.match(copy, /TODAY_PENDING_CAPTION = "Today’s numbers are still coming in\."/);
    assert.match(read("components/reach-chart.tsx"), /chartTodayPendingLabel\(coverage, pendingNote\)/);
    assert.match(read("components/shell/week-table.tsx"), /TODAY_PENDING_LABEL/);
    // Never a "no data" gap for today: the chart's hatch label is only for past days.
    assert.doesNotMatch(read("components/reach-chart.tsx"), /noData=\{\{ label: TODAY_PENDING_LABEL/);
  });
});

describe("range picker is size sm at every width (Product Designer, 2026-12-14)", () => {
  it("one size, sm; no lock icons and no ', Pro' names (Randy, 2026-12-15: open until Pro exists)", () => {
    const src = read("components/shell/insights-view.tsx");
    assert.match(src, /aria-label=\{RANGE_CONTROL_LABEL\}\s+size="sm"/);
    assert.doesNotMatch(src, /size=\{phone \? "lg"/);
    assert.doesNotMatch(src, /RANGE_PRO_SUFFIX|<Lock|rangeShowsProLock/);
    assert.doesNotMatch(read("components/shell/week-table.tsx"), /RANGE_LOCK_NOTE|RANGE_LOCK_OPEN_NOTE/);
  });
});

describe("New followers is Instagram's follower_count: new follows per day, summed, never a net change", () => {
  it("a window's new followers is the sum of its days; a missing day leaves it empty", async () => {
    const { rangeSummary, windowNewFollowers } = await import("./week-rows");
    const daily = days("2026-12-13", 14, (i) => ({ followers: i === 2 ? null : 5 }));
    const map = new Map(daily.map((p) => [p.day, p]));
    assert.equal(windowNewFollowers(map, "2026-12-07", "2026-12-13"), 35);
    assert.equal(windowNewFollowers(map, "2026-11-30", "2026-12-06"), null, "Dec 2 has no value");
    // A day with 0 new followers is a value, not a gap.
    const zero = new Map(days("2026-12-13", 7, () => ({ followers: 0 })).map((p) => [p.day, p]));
    assert.equal(windowNewFollowers(zero, "2026-12-07", "2026-12-13"), 0);
    assert.equal(rangeSummary({ daily, media: [], today: "2026-12-13", days: 7 }).newFollowers, 35);
  });
  it("the words say new followers, never growth or a signed change", async () => {
    const copy = await import("./copy");
    assert.equal(copy.METRIC_FOLLOWERS, "New followers");
    assert.equal(copy.CHART_SERIES_NEW_FOLLOWERS, "New followers");
    assert.equal(copy.statNewFollowers("345"), "345 new in this period");
    // Phones leave out a part with no value (Product Designer): no "— new followers".
    assert.equal(copy.weeksRowMeta(1, "100", "19.5%"), "1 post · 100 new followers · 19.5%");
    assert.equal(copy.weeksRowMeta(0, null, null), "0 posts");
    assert.equal(copy.weeksRowMeta(2, null, "4.1%"), "2 posts · 4.1%");
    assert.equal(copy.weeksRowMeta(3, "84", null), "3 posts · 84 new followers");
    const table = read("components/shell/week-table.tsx");
    assert.match(table, /weeksRowMeta\(pending\.posts, null, null\)/);
    assert.match(table, /weeksRowMeta\(row\.posts, followersOrNull\(row\), rateOrNull\(row\)\)/);
    // The Today row keeps its "Gathering data" badge (#113); the desktop table keeps its dashes.
    assert.match(table, /data-today-pending=""[\s\S]*?TODAY_PENDING_LABEL[\s\S]*?data-today-pending=""[\s\S]*?TODAY_PENDING_LABEL/);
    assert.match(table, /<TableCell>\{dash\}<\/TableCell>/);
    for (const title of Object.values(copy.METRIC_FOLLOWERS_TITLES)) assert.match(title, /^New followers, last /);
    assert.doesNotMatch(copy.NEW_FOLLOWERS_CHART_SUBTITLE, /grow|net|gain/i);
    const view = read("components/shell/insights-view.tsx");
    assert.match(view, /statNewFollowers\(formatCount\(s\.newFollowers\)\)/);
    assert.match(view, /subtitle: NEW_FOLLOWERS_CHART_SUBTITLE, seriesLabel: CHART_SERIES_NEW_FOLLOWERS/);
    assert.doesNotMatch(read("components/shell/week-table.tsx"), /signed\(row\.newFollowers\)/);
  });
  it("the chart card takes its subtitle and series name from props (no hardcoded Reach words)", () => {
    const chart = read("components/reach-chart.tsx");
    assert.doesNotMatch(chart, /"Daily reach"|"Typical reach"|Typical performance with/);
    assert.match(chart, /reach: \{ label: seriesLabel, color: chartSeriesColor\(0\), missingLabel \}/);
  });
});

describe("the running Instagram day is never a \"No data\" gap (Randy, #116, 2026-12-14)", () => {
  // Randy, evening of Dec 14 in the US = 03:00 UTC on Dec 15. Instagram still counts Dec 14.
  const NOW = new Date("2026-12-15T03:00:00Z");
  const media: Media[] = [];
  const week = (to: string, last: number | null) =>
    days(to, 100, (i) => (i === 99 ? { reach: last, followers: null } : { reach: 1 + (i % 3), followers: null }));

  it("new-key series: Dec 14 (still counting, null) is pending, not a gap; the line ends Dec 13", async () => {
    const { buildInsightsHistory, chartSeriesForRange, snapshotToday } = await import("./week-rows");
    const today = snapshotToday(NOW);
    assert.equal(today, "2026-12-14");
    const daily = week("2026-12-14", null);
    const h = buildInsightsHistory({ daily, media, reachSeries: null, today });
    assert.equal(h.today.reachPending, true);
    for (const range of ["7d", "30d", "90d"] as const) {
      const { series } = chartSeriesForRange({ range, reachDaily: h.reachDaily, graphSeries: null, today });
      assert.equal(series.at(-1)?.day, "2026-12-13", range);
      assert.ok(!series.some((p) => p.day === "2026-12-14"), `${range}: no slot for the running day`);
    }
  });

  it("Graph series, new key and legacy (shifted on read): the running day is dropped, never hatched", async () => {
    const { chartSeriesForRange, snapshotToday } = await import("./week-rows");
    const { parseReachTimeSeries } = await import("./graph");
    const { readStoredReachSeries } = await import("./reach-series");
    const today = snapshotToday(NOW);
    // Instagram's answer at 03:00 UTC Dec 15: days ending Dec 6..Dec 14, the last (Dec 14) still running.
    const values = Array.from({ length: 9 }, (_, i) => ({
      value: i === 8 ? null : 1 + (i % 2),
      end_time: `2026-12-${String(7 + i).padStart(2, "0")}T08:00:00+0000`,
    }));
    const fresh = parseReachTimeSeries({ data: [{ name: "reach", values }] });
    assert.equal(fresh.at(-1)?.day, "2026-12-14");
    // The same answer stored before the marker existed: keyed by end_time's own date, shifted back on read.
    const legacyStored = values.map((v) => ({ day: v.end_time.slice(0, 10), reach: v.value }));
    const legacy = readStoredReachSeries(legacyStored, undefined);
    assert.deepEqual(legacy, fresh);
    for (const graph of [fresh, legacy]) {
      const { series } = chartSeriesForRange({ range: "7d", reachDaily: [], graphSeries: graph, today });
      assert.equal(series.at(-1)?.day, "2026-12-13");
      assert.ok(series.every((p) => p.reach != null), "no gap anywhere in this week");
    }
  });

  it("a real gap inside the range, and a missing yesterday, are still gaps", async () => {
    const { buildInsightsHistory, chartSeriesForRange, snapshotToday } = await import("./week-rows");
    const today = snapshotToday(NOW);
    const daily = days("2026-12-14", 10, (i) => ({ reach: i === 5 || i === 8 ? null : 2, followers: null })).map((p, i) =>
      i === 9 ? { ...p, reach: null } : p,
    );
    const h = buildInsightsHistory({ daily, media, reachSeries: null, today });
    const { series } = chartSeriesForRange({ range: "7d", reachDaily: h.reachDaily, graphSeries: null, today });
    assert.deepEqual(series.filter((p) => p.reach == null).map((p) => p.day), ["2026-12-10", "2026-12-13"]);
    assert.ok(!series.some((p) => p.day === "2026-12-14"));
  });
});
