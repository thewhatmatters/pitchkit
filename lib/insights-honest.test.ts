import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import * as copy from "./copy";
import { percentChange } from "./insights-briefing";
import { rangeReachChange, rangeReachFigure } from "./insights-reach";
import { guardedPercent, PERCENT_MIN_BASE } from "./percent";
import { buildInsightsHistory, dailyPoints, rangeSummary, type RangeSummary } from "./week-rows";
import { lowPreviewDaily, lowPreviewPosts, PREVIEW_LOW_FOLLOWERS } from "./preview-low-insights";
import { typicalFromPosts } from "./engagement";
import { seedOwnerMedia } from "./seed";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const summary = (reach: number | null, previousReach: number | null): RangeSummary => ({
  days: 30,
  reach,
  previousReach,
  reachChangePercent: guardedPercent(reach, previousReach),
  newFollowers: null,
  posts: 0,
  missingDays: 0,
  partial: null,
  mostMissing: false,
});

describe("percent floor (one constant, reach and typical reach)", () => {
  it("no percent when the earlier value is under 30", () => {
    assert.equal(PERCENT_MIN_BASE, 30);
    assert.equal(guardedPercent(9, 6), null);
    assert.equal(guardedPercent(45, 29), null);
    assert.equal(guardedPercent(45, 30), 50);
    assert.equal(guardedPercent(null, 40), null);
    assert.equal(percentChange(9, 6), null, "typical reach uses the same floor");
    assert.equal(percentChange(120, 100), 20);
  });
  it("the range summary applies it to reach", () => {
    const daily = Array.from({ length: 60 }, (_, i) => ({
      day: new Date(Date.UTC(2026, 9, 15 + i)).toISOString().slice(0, 10),
      reach: i < 30 ? (i % 5 === 0 ? 1 : 0) : (i % 10 === 0 ? 3 : 0),
      followers: null,
    }));
    const s = rangeSummary({ daily, media: [], today: daily.at(-1)!.day, days: 30 });
    assert.equal(s.previousReach, 6);
    assert.equal(s.reach, 9);
    assert.equal(s.reachChangePercent, null);
  });
});

describe("the reach figure and its comparison (option 2b, ready for a unique figure)", () => {
  it("is a sum today, with the range's days", () => {
    assert.deepEqual(rangeReachFigure(summary(9, 6), "30d"), { kind: "sum", value: 9, days: 30 });
    assert.equal(rangeReachFigure(summary(null, 6), "30d"), null);
  });
  it("percent above the floor; absolute up/down/same below it; nothing when the earlier window is zero or missing", () => {
    assert.deepEqual(rangeReachChange(summary(140, 100)), { kind: "percent", percent: 40 });
    assert.deepEqual(rangeReachChange(summary(9, 6)), { kind: "absolute", direction: "up", previous: 6 });
    assert.deepEqual(rangeReachChange(summary(3, 12)), { kind: "absolute", direction: "down", previous: 12 });
    assert.deepEqual(rangeReachChange(summary(6, 6)), { kind: "absolute", direction: "same", previous: 6 });
    assert.equal(rangeReachChange(summary(9, 0)), null);
    assert.equal(rangeReachChange(summary(9, null)), null);
  });
});

describe("honest words (accounts, your content; never people, posts)", () => {
  it("tile, sentence, chart, week table, kit sentence", () => {
    assert.equal(copy.statDailyReachFor("30 days"), "Daily reach, 30 days");
    assert.equal(copy.STAT_DAILY_REACH_SUM, "added up day by day");
    assert.equal(copy.reachUpFrom("6", 30), "Up from 6 the 30 days before");
    assert.equal(copy.reachDownFrom("12", 30), "Down from 12 the 30 days before");
    assert.equal(copy.reachSameAs(30), "Same as the 30 days before");
    assert.equal(copy.reachUpFrom("6", 365), "Up from 6 the year before");
    assert.equal(copy.insightsRangeSentence("9", 30, null), "Your daily reach added up to 9 over the last 30 days.");
    assert.equal(copy.insightsRangeSentence("140", 30, 40), "Your daily reach added up to 140 over the last 30 days, 40% more than the 30 days before.");
    assert.equal(copy.insightsRangeSentence("1,200", 365, -10), "Your daily reach added up to 1,200 over the last year, 10% less than the year before.");
    assert.equal(copy.todayReachSentence("26,100", 7), "Your daily reach added up to 26,100 over the last 7 days.");
    assert.equal(copy.RANGE_CHART_TITLES["30d"], "Daily reach, last 30 days");
    assert.equal(copy.RANGE_CHART_TITLES.year, "Daily reach, last year");
    assert.equal(copy.REACH_CHART_SUBTITLE, "Accounts that saw any of your content each day.");
    assert.equal(copy.WEEKS_COL_REACH, "Daily reach");
    assert.equal(copy.weekReachedCaption(null, 0), "daily reach");
    assert.equal(copy.WEEKS_REACH_NOTE, "Reach is each day’s count, added up.");
    assert.equal(copy.STAT_OF_PEOPLE_REACHED, "of accounts reached");
    assert.equal(copy.WHO_SAW_TITLE, "Who saw your content");
    assert.match(copy.DAILY_REACH_INFO, /an account that saw you on three days counts three times/);
    for (const s of [copy.insightsRangeSentence("9", 30, 40), copy.todayReachSentence("9", 7), copy.REACH_CHART_SUBTITLE, copy.STAT_DAILY_REACH_SUM]) {
      assert.doesNotMatch(s, /people|your posts/i);
    }
  });
  it("typical reach and under 100 followers", () => {
    assert.equal(copy.statMedianOfLast(2), "median of your last 2 posts");
    assert.equal(copy.statMedianOfLast(1), "median of your last 1 post");
    assert.equal(copy.STAT_FOLLOWERS_UNDER_100, "Instagram shares daily numbers at 100 followers.");
    assert.equal(copy.AUDIENCE_UNDER_100_BODY, "Instagram shares this at 100 followers.");
  });
  it("the views use them", () => {
    const view = read("components/shell/insights-view.tsx");
    assert.match(view, /statDailyReachFor\(RANGE_LABELS\[input\.range\]\)/);
    assert.match(view, /info: figure\?\.kind === "sum" \? "dailyReach" : undefined/);
    assert.match(view, /input\.kitTypicalBasis\.kind === "last"\s*\? statMedianOfLast\(input\.kitTypicalBasis\.posts\)\s*: statMedianOfNewest\(input\.kitTypicalBasis\.posts, utcMonthYear\(input\.kitTypicalBasis\.newest\)\)/);
    assert.match(view, /input\.under100\s*\? STAT_FOLLOWERS_UNDER_100/);
    assert.match(view, /return followers < 100 && !\(history\.followersDaily \?\? \[\]\)\.some\(\(p\) => p\.reach != null\);/);
    assert.match(read("components/shell/insights-briefing.tsx"), /under100 \? AUDIENCE_UNDER_100_BODY : AUDIENCE_NOT_AVAILABLE_BODY/);
    assert.match(read("components/shell/week-table.tsx"), /WEEKS_REACH_NOTE/);
    assert.match(read("components/shell/today-view.tsx"), /<DailyReachInfoTooltip \/>/);
  });
  it("chart labels whole numbers only (no repeated 1, 2 on a small axis)", async () => {
    const src = read("components/reach-chart.tsx");
    assert.match(src, /yTickFormat=\{integerTickLabel\}/);
  });
});

describe("?state=low demo (an account like Randy's)", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  it("97 followers, daily reach 9 over the last 30 days and 6 before, no follower days, six posts older than a year, two with reach about 91", () => {
    const daily = dailyPoints(lowPreviewDaily(now, "demo", "complete"));
    const h = buildInsightsHistory({ daily, media: [], reachSeries: null, today: "2026-12-14" });
    assert.equal(PREVIEW_LOW_FOLLOWERS, 97);
    assert.equal(h.summaries["30d"].reach, 9);
    assert.equal(h.summaries["30d"].previousReach, 6);
    assert.equal(h.summaries["30d"].reachChangePercent, null);
    assert.ok(!(h.followersDaily ?? []).some((p) => p.reach != null));
    const posts = lowPreviewPosts(seedOwnerMedia, now);
    assert.equal(posts.length, 6, "Randy's six real posts");
    assert.ok(posts.every((p) => now.getTime() - Date.parse(p.posted_at) > 365 * 86_400_000), "all older than a year");
    assert.equal(posts.filter((p) => p.reach != null).length, 2);
    assert.equal(typicalFromPosts(posts).typicalReach, 91);
    assert.match(read("app/insights/page.tsx"), /lowPreviewVariant\(stateParam\)/);
  });
});

describe("narrow round after QA (Engagement rate fallback words, under-100 week table)", () => {
  it("Engagement rate says which posts it falls back to; inside the range it stays as it was", () => {
    assert.equal(copy.statOfAccountsReachedLast(2), "of accounts reached, last 2 posts");
    assert.equal(copy.statOfAccountsReachedLast(1), "of accounts reached, last 1 post");
    const view = read("components/shell/insights-view.tsx");
    // Fallback: no rate for the range's own posts → the kit's posts, named; else "of accounts reached".
    // Named by Typical reach's rule (last N / N posts, newest Mon YYYY): lib/metric-tabs.test.ts.
    assert.match(view, /w\.engagementRate == null && input\.kitTypicalBasis != null\s*\? engagementBasisLine\(input\.kitTypicalBasis\)\s*: STAT_OF_PEOPLE_REACHED/);
  });
  it("under 100 followers the desktop week table leaves the New followers column out", () => {
    const table = read("components/shell/week-table.tsx");
    assert.match(table, /\{showFollowers \? <TableHead>\{WEEKS_COL_FOLLOWERS\}<\/TableHead> : null\}/);
    assert.match(table, /\{showFollowers \? <TableCell>\{followers\(row\)\}<\/TableCell> : null\}/);
    assert.match(table, /\{showFollowers \? <TableCell>\{dash\}<\/TableCell> : null\}/);
    assert.match(read("components/shell/insights-view.tsx"), /showFollowers=\{!under100\}/);
  });
});
