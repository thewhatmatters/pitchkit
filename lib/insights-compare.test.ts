// Compare to previous period (Product Designer's answers, 2026-12-18; WMDS 0.6.3 reference series).
process.env.TZ = "America/Chicago";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { chartCompareLabel, compareSwitchLabel, previousPeriodLabel, previousStartsNote } from "./copy";
import { RANGE_LABELS } from "./copy";
import { chartSeriesForRange, previousPeriodSeries } from "./week-rows";
import type { ReachPoint } from "./reach-series";

const DAY = 86_400_000;
const add = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const read = (path: string) => readFileSync(path, "utf8");
const today = "2026-12-15";

/** `history` days ending yesterday, `value(day)` each (null: a real gap). Today in progress. */
function stored(history: number, value: (day: string) => number | null = () => 100): ReachPoint[] {
  return Array.from({ length: history }, (_, i) => add(today, -history + i)).map((day) => ({ day, reach: value(day) }));
}

function previous(range: "7d" | "30d" | "90d" | "year", reachDaily: ReachPoint[]) {
  const days = { "7d": 7, "30d": 30, "90d": 90, year: 365 }[range];
  const chart = chartSeriesForRange({ range, reachDaily, graphSeries: null, today });
  return { chart, prev: previousPeriodSeries({ series: chart.series, days, reachDaily, graphSeries: null }) };
}

describe("previousPeriodSeries", () => {
  it("day 1 against day 1: each chart day carries the same day one range earlier", () => {
    const { chart, prev } = previous("30d", stored(80, (d) => (d < add(today, -30) ? 50 : 100)));
    assert.ok(prev);
    assert.equal(prev.points.length, chart.series.length);
    assert.equal(prev.points[0]!.day, "2026-11-15");
    assert.equal(prev.points[0]!.previousDay, "2026-10-16");
    assert.equal(prev.points.at(-1)!.previousDay, "2026-11-14");
    assert.ok(prev.points.every((p) => p.previous === 50));
    assert.deepEqual([prev.from, prev.to, prev.startsOn, prev.gapDays], ["2026-10-16", "2026-11-14", null, 0]);
  });

  it("no previous period at all (new account, history shorter than the range): null, so no switch", () => {
    assert.equal(previous("30d", stored(20)).prev, null);
    assert.equal(previous("7d", stored(5)).prev, null);
    // Exactly one range stored: the previous period is wholly before the history.
    assert.equal(previous("7d", stored(7)).prev, null);
    assert.equal(previous("30d", []).prev, null);
  });

  it("previous period with only some days: drawn where it exists, note names the real start date", () => {
    // 40 days stored: the 30-day window is covered; its previous period has only its last 10 days.
    const { prev } = previous("30d", stored(40));
    assert.ok(prev);
    assert.equal(prev.startsOn, "2026-11-05");
    assert.equal(prev.points.filter((p) => p.previous != null).length, 10);
    assert.ok(prev.points.filter((p) => p.previousDay < "2026-11-05").every((p) => p.previous === null), "never 0 before the history");
    assert.equal(previousStartsNote(RANGE_LABELS["30d"], "Nov 5"), "The previous 30 days only has numbers from Nov 5.");
    assert.equal(previousStartsNote(RANGE_LABELS["90d"], "Aug 4"), "The previous 90 days only has numbers from Aug 4.");
    assert.equal(previousStartsNote(RANGE_LABELS.year, "Aug 4, 2025"), "The previous year only has numbers from Aug 4, 2025.");
  });

  it("a real past gap in the previous period is not filled", () => {
    const gap = "2026-10-20";
    const { prev } = previous("30d", stored(80, (d) => (d === gap ? null : 100)));
    assert.ok(prev);
    assert.equal(prev.points.find((p) => p.previousDay === gap)!.previous, null);
    assert.equal(prev.gapDays, 1);
    assert.equal(prev.startsOn, null);
  });

  it("pending yesterday: this period's line stops, the previous line runs the full width", () => {
    const rows = stored(80).filter((p) => p.day !== add(today, -1));
    const { chart, prev } = previous("7d", rows);
    assert.ok(prev);
    assert.equal(chart.series.at(-1)!.day, add(today, -1));
    assert.equal(chart.series.at(-1)!.reach, null, "this period: not reported yet");
    assert.equal(prev.points.at(-1)!.previous, 100, "previous period: drawn");
  });

  it("Year compares with the year before", () => {
    const { prev } = previous("year", stored(800));
    assert.ok(prev);
    assert.equal(prev.points.length, 365);
    assert.equal(prev.points[0]!.previousDay, add(prev.points[0]!.day, -365));
  });

  it("the Graph series counts as stored days (the stored value wins)", () => {
    const graph: ReachPoint[] = Array.from({ length: 30 }, (_, i) => ({ day: add(today, -1 - i), reach: 7 }));
    const chart = chartSeriesForRange({ range: "7d", reachDaily: stored(10), graphSeries: graph, today });
    const prev = previousPeriodSeries({ series: chart.series, days: 7, reachDaily: stored(10), graphSeries: graph });
    assert.ok(prev);
    // Previous week Dec 1 to Dec 7: Graph only before Dec 5, stored (100) from Dec 5.
    assert.deepEqual(prev.points.map((p) => p.previous), [7, 7, 7, 7, 100, 100, 100]);
  });
});

describe("compare copy", () => {
  it("the label follows the range (Wonder 03 Insights: Compare to previous 30 days)", () => {
    assert.equal(compareSwitchLabel(RANGE_LABELS["7d"]), "Compare to previous 7 days");
    assert.equal(compareSwitchLabel(RANGE_LABELS["30d"]), "Compare to previous 30 days");
    assert.equal(compareSwitchLabel(RANGE_LABELS.year), "Compare to previous year");
    assert.equal(previousPeriodLabel(RANGE_LABELS["90d"]), "Previous 90 days");
    assert.equal(previousPeriodLabel(RANGE_LABELS.year), "Previous year");
  });
  it("the chart's accessible name names both lines, the dates and the gaps", () => {
    assert.equal(
      chartCompareLabel({ label: "Reach over 30 days, through Dec 13, 1 day missing", previousLabel: "Previous 30 days", from: "Oct 16", to: "Nov 14", startsOn: null, gapDays: 0 }),
      "Reach over 30 days, through Dec 13, 1 day missing. Dashed line: previous 30 days, Oct 16 to Nov 14, same day.",
    );
    assert.equal(
      chartCompareLabel({ label: "T", previousLabel: "Previous 30 days", from: "Oct 16", to: "Nov 14", startsOn: "Nov 5", gapDays: 2 }),
      "T. Dashed line: previous 30 days, Oct 16 to Nov 14, same day, it starts Nov 5, 2 days missing.",
    );
  });
});

describe("compare wiring", () => {
  const view = read("components/shell/insights-view.tsx");
  const chart = read("components/reach-chart.tsx");
  const workspace = read("components/owner-workspace.tsx");
  it("WMDS Switch, on by default, session state held with the range", () => {
    assert.match(view, /<Switch\b/);
    assert.match(workspace, /const \[compare, setCompare\] = useState\(true\);/);
    assert.match(workspace, /compare=\{compare\}\s+onCompareChange=\{setCompare\}/);
  });
  it("Reach only and never disabled: hidden on New followers and when there is no previous period", () => {
    assert.match(view, /const showCompare = shownMetric === "reach" && previous != null;/);
    assert.doesNotMatch(view, /<Switch[^>]*disabled/);
    // Hidden, not reset: the state lives in the workspace, so switching metric keeps it.
    assert.doesNotMatch(view, /onCompareChange\(false\)|setCompare/);
  });
  it("phones: a full-width 44px settings row under the range picker; desktop: beside the picker", () => {
    assert.match(view, /layout=\{phone \? "settings" : "inline"\}/);
    assert.match(view, /className=\{phone \? "min-h-11" : "min-h-11 w-auto"\}/);
    assert.match(view, /<RangeControl phone[^\n]*\/>\s*\{showCompare \? <CompareSwitch phone/);
  });
  it("chart: WMDS reference series, legend for both lines, Not reported yet on pending days", () => {
    assert.match(chart, /chartReferenceSeriesEntry\(compare\.label, \{ dateKey: "previousDate" \}\)/);
    // "Not reported yet" only when every empty day is pending: never on a real past gap (No data).
    assert.match(chart, /const pendingOnlyNulls = !gapNote;/);
    assert.match(chart, /\.\.\.\(pendingOnlyNulls \? \{ missingLabel: CHART_NOT_REPORTED_YET \} : \{\}\)/);
    assert.match(chart, /<Chart\.Legend config=\{config\} keys=\{seriesKeys\} \/>/);
    // No app-side drawing: no svg, path or dash array of our own.
    assert.doesNotMatch(chart, /<svg|<path|strokeDasharray/);
  });
});

describe("Daily reach tile, like with like on two lines (look check 2026-12-18)", () => {
  it("comparison first, the dates muted under it, read as one sentence; other states keep one line", async () => {
    const { buildInsightsHistory } = await import("./week-rows");
    const { reachTileLine, reachTileParts } = await import("./insights-coverage");
    // A larger account the morning after a day: yesterday and today pending, previous days all stored.
    const daily = stored(80, (d) => (d < add(today, -30) ? 2_500 : 3_500)).filter((p) => p.day < add(today, -1));
    const h = buildInsightsHistory({ daily: daily.map((p) => ({ ...p, followers: null })), media: [], today });
    const parts = reachTileParts(h.summaries["30d"], "30d", today);
    assert.deepEqual(parts, {
      change: "+40% vs Oct\u00a016 to Nov\u00a013",
      dates: "Nov\u00a015 to Dec\u00a013",
      spoken: "Nov 15 to Dec 13: +40% vs Oct 16 to Nov 13.",
    });
    assert.equal(reachTileLine(h.summaries["30d"], "30d", today), "Nov 15 to Dec 13 · +40% vs Oct 16 to Nov 13");
    // A complete range or a partial total without the comparison: no second line.
    const complete = buildInsightsHistory({ daily: stored(80).map((p) => ({ ...p, followers: null })), media: [], today });
    assert.equal(reachTileParts(complete.summaries["30d"], "30d", today), null);
    const gap = buildInsightsHistory({
      daily: daily.filter((p) => p.day !== add(today, -5)).map((p) => ({ ...p, followers: null })),
      media: [],
      today,
    });
    assert.equal(reachTileParts(gap.summaries["30d"], "30d", today), null);
  });
  it("the tile: comparison in the foreground colour, dates muted 4px under it, one spoken sentence (round 2)", () => {
    const row = read("components/shell/today-view.tsx");
    assert.match(row, /<span aria-hidden data-stat-compare="" className="block text-fg">\{n\.context\}<\/span>/);
    assert.match(row, /<span aria-hidden data-stat-dates="" className="mt-1 flex items-center gap-1 text-muted">/);
    assert.match(row, /<span className="-my-2 inline-flex">\s*<DailyReachInfoTooltip \/>/, "the info button does not make the dates line taller");
    assert.doesNotMatch(row, /detail=\{/, "no second Stat paragraph (its 8px gap plus the 36px button read as a paragraph break)");
    assert.match(row, /<span className="sr-only">\{n\.spoken\}<\/span>/);
  });
});
