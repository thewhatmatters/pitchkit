import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import {
  REACH_CHART_DATE_TICK,
  reachChartDateTickCount,
  fillReachCalendarGaps,
  reachChartSurface,
  reachSeriesToChartPoints,
  sanitizeReachSeries,
  shouldRenderReachChartBand,
  shouldShowReachChart,
  utcDayFromGraphEndTime,
} from "./reach-series";

/** Same formula as WMDS `chartMaxTicksForWidth` (package has no CJS export for node:test). */
function chartMaxTicksForWidth(
  containerWidth: number,
  tickSpec: { width: number; gap: number },
): number {
  if (containerWidth <= 0) {
    return 0;
  }
  return Math.max(1, Math.floor((containerWidth + tickSpec.gap) / (tickSpec.width + tickSpec.gap)));
}

/** A chart Date's calendar day in the running zone (what WMDS prints). */
const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

describe("reach_series chart hide rules", () => {
  it("keys a Graph value by the day it describes: the UTC date 24h before end_time (as account_daily)", () => {
    assert.equal(utcDayFromGraphEndTime("2026-09-06T07:00:00+0000"), "2026-09-05");
    assert.equal(utcDayFromGraphEndTime("2026-09-06T08:00:00+0000"), "2026-09-05");
    assert.equal(utcDayFromGraphEndTime("2026-09-07T05:00:00-0500"), "2026-09-06");
  });

  it("does not paint Cartesian when series is empty, omitted, or only invalid points", () => {
    assert.equal(shouldShowReachChart(undefined), false);
    assert.equal(shouldShowReachChart(null), false);
    assert.equal(shouldShowReachChart([]), false);
    assert.equal(
      shouldShowReachChart([{ day: "not-a-day", reach: 12 }]),
      false,
    );
    assert.equal(
      shouldShowReachChart([{ day: "2026-09-01", reach: 0 }, { day: "2026-09-02", reach: 0 }]),
      false,
    );
    assert.equal(
      shouldShowReachChart([{ day: "2026-09-01", reach: 12 }]),
      true,
    );
    assert.deepEqual(sanitizeReachSeries([]), []);
    assert.equal(shouldRenderReachChartBand([], 640), false);
    assert.equal(shouldRenderReachChartBand(undefined, 640), false);
  });

  it("keeps the Reach Card empty band when Insights exist but the series is unusable", () => {
    assert.equal(reachChartSurface([], true), "empty");
    assert.equal(reachChartSurface(undefined, true), "empty");
    assert.equal(reachChartSurface(null, true), "empty");
    assert.equal(
      reachChartSurface([{ day: "2026-09-01", reach: 0 }, { day: "2026-09-02", reach: 0 }], true),
      "empty",
    );
    assert.equal(reachChartSurface([{ day: "2026-09-01", reach: 12 }], true), "chart");
  });

  it("omits the optional Reach region when Graph Insights never landed", () => {
    assert.equal(reachChartSurface([], false), "omit");
    assert.equal(reachChartSurface(undefined, false), "omit");
    assert.equal(reachChartSurface([{ day: "2026-09-01", reach: 12 }], false), "omit");
  });

  it("keeps honest points and fills calendar holes as null, not 0", () => {
    const series = [
      { day: "2026-09-01", reach: 1200 },
      { day: "2026-09-03", reach: 1400 },
    ];
    assert.equal(shouldShowReachChart(series), true);
    assert.deepEqual(
      sanitizeReachSeries(series).map((point) => point.day),
      ["2026-09-01", "2026-09-03"],
    );
    assert.deepEqual(fillReachCalendarGaps(series), [
      { day: "2026-09-01", reach: 1200 },
      { day: "2026-09-02", reach: null },
      { day: "2026-09-03", reach: 1400 },
    ]);
    const points = reachSeriesToChartPoints(series);
    assert.equal(points.length, 3);
    // Local midnight of the day (WMDS formats in the browser's zone).
    assert.equal(localDay(points[0]!.date), "2026-09-01");
    assert.equal(points[0]!.date.getHours(), 0);
    assert.equal(points[0]!.reach, 1200);
    assert.equal("typical" in points[0]!, false);
    assert.equal(points[1]!.reach, null);
    assert.equal(localDay(points[2]!.date), "2026-09-03");
  });

  it("plots Graph 0 and keeps explicit null as a gap", () => {
    const series = [
      { day: "2026-09-01", reach: 0 },
      { day: "2026-09-02", reach: null },
      { day: "2026-09-03", reach: 12 },
    ];
    assert.equal(shouldShowReachChart(series), true);
    const points = reachSeriesToChartPoints(series);
    assert.equal(points[0]!.reach, 0);
    assert.equal(points[1]!.reach, null);
    assert.equal(points[2]!.reach, 12);
  });

  it("does not fill a 30-day window when the whole series is unusable", () => {
    assert.deepEqual(fillReachCalendarGaps([]), []);
    assert.deepEqual(fillReachCalendarGaps([{ day: "2026-09-01", reach: 0 }]), [
      { day: "2026-09-01", reach: 0 },
    ]);
    assert.equal(reachSeriesToChartPoints([]).length, 0);
  });

  it("points carry daily reach only: no Typical reach series (a post's lifetime median is another unit)", () => {
    const points = reachSeriesToChartPoints([
      { day: "2026-09-01", reach: 1200 },
      { day: "2026-09-03", reach: 1400 },
    ]);
    assert.equal(points.length, 3);
    assert.equal(points[1]!.reach, null, "the missing day stays a gap");
    assert.ok(points.every((p) => !("typical" in p)));
  });
});

describe("reach chart date ticks", () => {
  it("uses WMDS chartMaxTicksForWidth so narrow widths get ~3 date ticks", () => {
    assert.equal(reachChartDateTickCount(0, chartMaxTicksForWidth), 0);
    assert.equal(reachChartDateTickCount(Number.NaN, chartMaxTicksForWidth), 0);
    assert.equal(reachChartDateTickCount(320, chartMaxTicksForWidth), 3);
    assert.equal(reachChartDateTickCount(360, chartMaxTicksForWidth), 3);
    assert.ok(reachChartDateTickCount(1024, chartMaxTicksForWidth) > 3);
    assert.equal(
      chartMaxTicksForWidth(320, REACH_CHART_DATE_TICK),
      reachChartDateTickCount(320, chartMaxTicksForWidth),
    );
  });
});

describe("Daily reach chart: no Typical reach line; gaps and a pending today (#113, #115 reverted, #116)", () => {
  const chart = () => readFileSync("components/reach-chart.tsx", "utf8");
  it("today pending is dropped before the chart, so only the real past gap is a null point", async () => {
    const { chartSeriesForRange } = await import("./week-rows");
    const today = "2026-12-14";
    // Ten stored days to Dec 13 (one real gap on Dec 11), and today with no reach yet.
    const daily = [
      ...Array.from({ length: 10 }, (_, i) => {
        const day = new Date(Date.UTC(2026, 11, 4 + i)).toISOString().slice(0, 10);
        return { day, reach: day === "2026-12-11" ? null : 5 + i };
      }),
      { day: today, reach: null },
    ];
    const { series } = chartSeriesForRange({ range: "7d", reachDaily: daily, graphSeries: null, today });
    const points = reachSeriesToChartPoints(series);
    assert.equal(localDay(points.at(-1)!.date), "2026-12-13");
    assert.deepEqual(points.filter((p) => p.reach == null).map((p) => localDay(p.date)), ["2026-12-11"]);
  });
  it("draws daily reach only, lists only it in the legend, and lets WMDS hatch the gaps from it", () => {
    const src = chart();
    // Compare off: one series, as before. Compare on: the previous period as WMDS's reference series.
    assert.match(src, /const seriesKeys = compare \? \["reach", "previous"\] : \["reach"\];/);
    assert.match(src, /seriesKeys=\{seriesKeys\}/);
    assert.match(src, /: \{ reach: \{ label: seriesLabel, color: chartSeriesColor\(0\), missingLabel \} \};/);
    assert.match(src, /chartReferenceSeriesEntry\(compare\.label, \{ dateKey: "previousDate" \}\)/);
    assert.match(src, /\? CHART_NOT_REPORTED_YET : REACH_NO_DATA_LABEL/);
    // Explicit spans: the gap runs only, so pending days are never hatched.
    assert.match(src, /noData=\{\{ label: REACH_NO_DATA_LABEL, ranges \}\}/);
    assert.doesNotMatch(src, /"typical"|typicalReach|CHART_SERIES_TYPICAL_REACH|reachGapRanges/);
    // The pending today keeps its badge and accessible name.
    assert.match(src, /const base = pendingNote \? chartTodayPendingLabel\(coverage, pendingNote\) : coverage;/);
    assert.match(src, /aria-label=\{compare \? compare\.ariaLabel\(base\) : base\}/);
    assert.match(src, /TODAY_PENDING_LABEL/);
  });
  it("Insights passes no typical value to the chart; New followers passes its own words", () => {
    const view = readFileSync("components/shell/insights-view.tsx", "utf8");
    assert.doesNotMatch(view, /<ReachChart[^>]*typicalReach/);
    assert.match(view, /subtitle: NEW_FOLLOWERS_CHART_SUBTITLE, seriesLabel: CHART_SERIES_NEW_FOLLOWERS/);
  });
});

describe("one day rule for account_daily and reach_series (randy-insights-investigation)", () => {
  it("the same Graph value lands on the same day in both sources", async () => {
    const { dailyRowsFromGraph } = await import("./snapshots");
    const { parseReachTimeSeries } = await import("./graph");
    const end_time = "2026-12-02T08:00:00+0000";
    const rows = dailyRowsFromGraph({ userId: "u", series: [{ name: "reach", values: [{ value: 7, end_time }] }], source: "poll", fetchedAt: end_time });
    const series = parseReachTimeSeries({ data: [{ name: "reach", values: [{ value: 7, end_time }] }] });
    assert.equal(rows[0]!.day, "2026-12-01");
    assert.equal(series[0]!.day, rows[0]!.day);
  });
  it("a stored series without the marker is shifted back one day on read; a marked one is kept", async () => {
    const { readStoredReachSeries, REACH_SERIES_KEYS } = await import("./reach-series");
    const stored = [{ day: "2026-12-02", reach: 7 }, { day: "2026-12-03", reach: null }];
    assert.deepEqual(readStoredReachSeries(stored, undefined), [{ day: "2026-12-01", reach: 7 }, { day: "2026-12-02", reach: null }]);
    assert.deepEqual(readStoredReachSeries(stored, REACH_SERIES_KEYS), stored);
    const store = readFileSync("lib/graph-store.ts", "utf8");
    // Read side only: both parsers shift; every write records the marker; no migration rewrites rows.
    assert.equal(store.match(/readStoredReachSeries\(parsed\.reach_series, parsed\.reach_series_keys\)/g)?.length, 2);
    assert.match(store, /snapshot = \{ \.\.\.snapshot, reach_series_keys: REACH_SERIES_KEYS \};/);
  });
});
