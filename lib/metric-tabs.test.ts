// Insights piece 1 (WMDS 0.6.4): metric tabs, plus the ride-along honesty rules (Typical reach basis
// line, one × typical floor in the chart caption and the Kit page Today sentence).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { TYPICAL_MIN_POSTS } from "./engagement";
import { TYPICAL_MIN_POSTS as POSTER_FLOOR, TYPICAL_RECENT_DAYS, engagementBasisLine, typicalBasisLabel } from "./insights-briefing";
import { FOLLOWERS_INFO, FOLLOWERS_INFO_NO_LINE, TYPICAL_REACH_INFO, bestDayCaption, keepDatesTogether, statMedianOfNewest } from "./copy";
import { utcMonthYear } from "./date-format";
import { seriesCoversRange } from "./week-rows";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const now = new Date("2026-12-18T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const post = (id: string, d: number) => ({ id, posted_at: daysAgo(d) });

describe("metric tabs (Product Designer, Metric tabs 2026-12-18)", () => {
  const view = read("components/shell/insights-view.tsx");
  const row = read("components/shell/today-view.tsx");
  it("tile order: Daily reach, Followers, Typical reach, Engagement rate", () => {
    const at = (s: string) => view.indexOf(s, view.indexOf("function rangeNumbers"));
    const order = [at("label: statDailyReachFor"), at("label: STAT_FOLLOWERS,"), at("label: STAT_TYPICAL_REACH"), at("label: STAT_ENGAGEMENT")];
    assert.ok(order.every((i) => i > 0) && order.every((v, i) => i === 0 || v > order[i - 1]!), String(order));
  });
  it("Daily reach and Followers are WMDS Stat.Tab in one Stat.Group; the rest plain Stat; info buttons are actions", () => {
    assert.match(row, /<Stat\.Group\s+aria-label=\{INSIGHTS_NUMBERS_LABEL\}/);
    assert.match(row, /tabs && n\.tab \? \(\s*(\/\/[^\n]*\n\s*)?<Stat\.Tab key=\{n\.label\} \{\.\.\.common\}[^>]*tabValue=\{n\.tab\}[^>]*panelId=\{tabs\.panelId\} \/>\s*\) : \(\s*<Stat key=\{n\.label\} \{\.\.\.common\} \/>/);
    assert.match(row, /action: tileInfo\(n\)/);
    assert.match(view, /tab: input\.tabs \? "reach" : undefined,/);
    assert.match(view, /tab: input\.tabs \? "followers" : undefined,/);
  });
  it("the Reach / New followers control is gone; the chart is the tab panel", () => {
    assert.doesNotMatch(view, /METRIC_PICKER_LABEL|<SegmentedControl\.Item value="followers">/);
    assert.match(view, /id: METRIC_PANEL_ID, role: "tabpanel", "aria-labelledby": metricTabId\(shownMetric\)/);
  });
  it("tabs only at 100+ followers and when the new-followers series covers the range (Compare's rule)", () => {
    assert.match(view, /!under100 &&\s*followersChart\.series\.some\(\(p\) => p\.reach != null\) &&\s*seriesCoversRange\(followersChart\.series, history\.followersDaily \?\? \[\], RANGE_DAYS\[range\]\)/);
    assert.match(view, /const shownMetric: ChartMetric = metric === "followers" && followerTabs \? "followers" : "reach";/);
    // The Compare switch hides on Followers and keeps its state (held by the page).
    assert.match(view, /const showCompare = shownMetric === "reach" && previous != null;/);
  });
  it("seriesCoversRange: the first stored value on or before the window's first day", () => {
    const series = Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, reach: 1 }));
    assert.equal(seriesCoversRange(series, [{ day: "2026-11-01", reach: 3 }], 30), true);
    assert.equal(seriesCoversRange(series, [{ day: "2026-10-20", reach: 3 }], 30), true);
    assert.equal(seriesCoversRange(series, [{ day: "2026-11-01", reach: null }, { day: "2026-11-02", reach: 3 }], 30), false);
    assert.equal(seriesCoversRange(series.slice(5), [{ day: "2026-11-06", reach: 3 }], 30), false, "history shorter than the range");
    assert.equal(seriesCoversRange([], [], 30), false);
  });
  it("tile dates never split across lines", () => {
    assert.equal(keepDatesTogether("added up, Nov 15 to Dec 13"), "added up, Nov 15 to Dec 13");
    assert.equal(keepDatesTogether("newest Apr 2024"), "newest Apr 2024");
  });
});

describe("Typical reach basis line (as-built rules 2026-12-18)", () => {
  it("newest N and recent → your last N", () => {
    const all = [post("a", 3), post("b", 10), post("c", 40)];
    assert.deepEqual(typicalBasisLabel([all[0]!, all[1]!], all, now), { kind: "last", posts: 2 });
  });
  it("newest N but the newest is 90 days old or more → N posts, newest <month year>", () => {
    const all = [post("a", TYPICAL_RECENT_DAYS), post("b", 120)];
    const label = typicalBasisLabel(all, all, now);
    assert.deepEqual(label, { kind: "newest", posts: 2, newest: all[0]!.posted_at });
    assert.equal(typicalBasisLabel([post("x", 89)], [post("x", 89)], now)?.kind, "last");
  });
  it("not the newest N (a newer post has no reach) → N posts, newest <month year>", () => {
    const all = [post("new", 2), post("a", 5), post("b", 8)];
    assert.deepEqual(typicalBasisLabel([all[1]!, all[2]!], all, now), { kind: "newest", posts: 2, newest: all[1]!.posted_at });
  });
  it("Randy: six posts 2017 to Apr 2024, two with reach → median of 2 posts, newest Apr 2024", () => {
    const all = ["2024-04-28", "2022-12-17", "2019-07-27", "2018-10-09", "2018-10-08", "2017-06-27"].map((d, i) => ({ id: `r${i}`, posted_at: `${d}T16:00:00.000Z` }));
    const label = typicalBasisLabel(all.slice(0, 2), all, now)!;
    assert.equal(label.kind, "newest");
    assert.equal(statMedianOfNewest(label.posts, utcMonthYear((label as { newest: string }).newest)), "median of 2 posts, newest Apr 2024");
    assert.equal(typicalBasisLabel([], all, now), null);
  });
});

describe("one × typical floor (as-built rules 2026-12-18)", () => {
  it("one shared constant", () => {
    assert.equal(TYPICAL_MIN_POSTS, 5);
    assert.equal(POSTER_FLOOR, TYPICAL_MIN_POSTS);
    assert.doesNotMatch(read("lib/insights-briefing.ts"), /TYPICAL_MIN_POSTS = \d/);
  });
  it("chart caption: under the floor it ends at reached; about typical at 1; else N× typical", () => {
    assert.equal(bestDayCaption("Dec 12", "Tacos", "Post", "8,400", null), "Dec 12 · Tacos · Post · 8,400 reached");
    assert.equal(bestDayCaption("Dec 12", "Tacos", "Post", "8,400", "1"), "Dec 12 · Tacos · Post · 8,400 reached, about typical");
    assert.equal(bestDayCaption("Dec 12", "Tacos", "Post", "8,400", "2.8"), "Dec 12 · Tacos · Post · 8,400 reached, 2.8× typical");
    const src = read("components/shell/insights-briefing.tsx");
    assert.match(src, /const times = post && typicalPosts >= TYPICAL_MIN_POSTS \? timesTypical\(post\.reach, typicalReach\) : null;/);
  });
  it("Kit page Today sentence: no hot-post comparison under the floor", () => {
    assert.match(read("lib/shell-today.ts"), /input\.typicalPosts >= TYPICAL_MIN_POSTS \? hotPost\(/);
    assert.match(read("components/owner-workspace.tsx"), /typicalPosts: kitTypicalReachPosts\(posts, now\)\.length/);
  });
});

describe("info buttons and Engagement basis (Metric tabs as-built rules, 2026-12-18)", () => {
  const view = read("components/shell/insights-view.tsx");
  const row = read("components/shell/today-view.tsx");
  it("all four tiles carry an info action", () => {
    assert.match(view, /info: figure\?\.kind === "sum" \? "dailyReach" : undefined/);
    assert.match(view, /info: !input\.under100 && s\.newFollowers != null \? "followers" : "followersNoLine"/);
    assert.match(view, /info: "typical",/);
    assert.match(row, /n\.info === "engagement" \|\| n\.label === STAT_ENGAGEMENT/);
    assert.match(row, /<FollowersInfoTooltip line=\{n\.info === "followers"\} \/>/);
    assert.match(row, /<TypicalReachInfoTooltip \/>/);
  });
  it("Followers info names the new-followers line only when the tile shows it", () => {
    assert.equal(FOLLOWERS_INFO_NO_LINE, "Your follower count on Instagram today.");
    assert.equal(
      FOLLOWERS_INFO,
      "Your follower count on Instagram today. The line under it counts new followers in this period; Instagram doesn’t report unfollows.",
    );
    assert.doesNotMatch(FOLLOWERS_INFO_NO_LINE, /line|new followers/);
    assert.equal(
      TYPICAL_REACH_INFO,
      "The median reach of your latest posts: half reached more, half reached less. One big post doesn’t move it the way an average would.",
    );
  });
  it("Engagement basis: last N only for the newest N with the newest in 90 days", () => {
    const all = [post("a", 2), post("b", 5), post("c", 8)];
    assert.equal(engagementBasisLine(typicalBasisLabel([all[0]!, all[1]!], all, now)!), "of accounts reached, last 2 posts");
    assert.equal(engagementBasisLine(typicalBasisLabel([all[1]!, all[2]!], all, now)!), "of accounts reached, 2 posts, newest Dec 2026");
    const old = [post("o", TYPICAL_RECENT_DAYS + 1)];
    assert.equal(engagementBasisLine(typicalBasisLabel(old, old, now)!), "of accounts reached, 1 post, newest Sep 2026");
  });
  it("Randy: of accounts reached, 2 posts, newest Apr 2024", () => {
    const all = ["2024-04-28", "2022-12-17", "2019-07-27", "2018-10-09", "2018-10-08", "2017-06-27"].map((d, i) => ({ id: `r${i}`, posted_at: `${d}T16:00:00.000Z` }));
    assert.equal(engagementBasisLine(typicalBasisLabel(all.slice(0, 2), all, now)!), "of accounts reached, 2 posts, newest Apr 2024");
  });
  it("the tile uses the same basis as Typical reach", () => {
    assert.match(view, /w\.engagementRate == null && input\.kitTypicalBasis != null\s*\? engagementBasisLine\(input\.kitTypicalBasis\)/);
  });
});
