import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REACH_CHART_DATE_TICK,
  reachChartDateTickCount,
  fillReachCalendarGaps,
  reachChartSurface,
  reachGapRanges,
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

describe("reach_series chart hide rules", () => {
  it("uses the UTC date from Graph end_time", () => {
    assert.equal(utcDayFromGraphEndTime("2026-09-06T00:00:00+0000"), "2026-09-06");
    assert.equal(utcDayFromGraphEndTime("2026-09-06T23:15:00+0000"), "2026-09-06");
    assert.equal(utcDayFromGraphEndTime("2026-09-07T00:00:00-0500"), "2026-09-07");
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
    assert.equal(points[0]!.date.toISOString(), "2026-09-01T00:00:00.000Z");
    assert.equal(points[0]!.reach, 1200);
    assert.equal("typical" in points[0]!, false);
    assert.equal(points[1]!.reach, null);
    assert.equal(points[2]!.date.toISOString(), "2026-09-03T00:00:00.000Z");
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

  it("adds a constant Typical reach reference from the existing median, including gap days", () => {
    const series = [
      { day: "2026-09-01", reach: 1200 },
      { day: "2026-09-03", reach: 1400 },
    ];
    const points = reachSeriesToChartPoints(series, 2175);
    assert.equal(points.length, 3);
    assert.equal(points[0]!.typical, 2175);
    assert.equal(points[1]!.reach, null);
    assert.equal(points[1]!.typical, 2175);
    assert.equal(points[2]!.typical, 2175);
    assert.equal(reachSeriesToChartPoints(series, null)[0]!.typical, undefined);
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

describe("reachGapRanges (No data bands with the Typical reach line drawn)", () => {
  const d = (day: string) => new Date(`${day}T00:00:00.000Z`);
  const mid = (a: string, b: string) => new Date((d(a).getTime() + d(b).getTime()) / 2);
  it("one band per run of missing days, midway to the neighbours, edges at the plot ends", () => {
    const points = reachSeriesToChartPoints(
      [
        { day: "2026-12-01", reach: null },
        { day: "2026-12-02", reach: 10 },
        { day: "2026-12-03", reach: null },
        { day: "2026-12-04", reach: null },
        { day: "2026-12-05", reach: 0 },
        { day: "2026-12-06", reach: null },
      ],
      500,
    );
    // Typical reach is on every day, so the chart could not find these gaps by itself.
    assert.ok(points.every((p) => p.typical === 500));
    assert.deepEqual(reachGapRanges(points), [
      { start: d("2026-12-01"), end: mid("2026-12-01", "2026-12-02") },
      { start: mid("2026-12-02", "2026-12-03"), end: mid("2026-12-04", "2026-12-05") },
      { start: mid("2026-12-05", "2026-12-06"), end: d("2026-12-06") },
    ]);
  });
  it("no missing days → no bands; 0 is a value, not a gap", () => {
    const points = reachSeriesToChartPoints([{ day: "2026-12-01", reach: 0 }, { day: "2026-12-02", reach: 3 }], 2);
    assert.deepEqual(reachGapRanges(points), []);
  });
});

describe("Typical reach line and a pending today together (#113 + #115)", () => {
  it("today pending is dropped before the chart, so only the real past gap is hatched", async () => {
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
    const points = reachSeriesToChartPoints(series, 6);
    assert.equal(points.at(-1)?.date.toISOString().slice(0, 10), "2026-12-13");
    const ranges = reachGapRanges(points);
    assert.equal(ranges.length, 1);
    assert.ok(ranges[0]!.start < new Date("2026-12-11T00:00:00Z") && ranges[0]!.end > new Date("2026-12-11T00:00:00Z"));
  });
  it("the chart keeps both: the typical line with explicit gap ranges, and the pending name and badge", async () => {
    const { readFileSync } = await import("node:fs");
    const chart = readFileSync("components/reach-chart.tsx", "utf8");
    assert.match(chart, /seriesKeys=\{showTypical \? \["typical", "reach"\] : \["reach"\]\}/);
    assert.match(chart, /ranges: reachGapRanges\(data\)/);
    assert.match(chart, /aria-label=\{todayPending \? chartTodayPendingLabel\(title\) : title\}/);
    assert.match(chart, /TODAY_PENDING_LABEL/);
  });
});

describe("New followers chart: one line, its own words, no typical series (#116 with #115)", () => {
  it("no typical value → points carry no typical key, and every gap band comes from the plotted series", () => {
    const points = reachSeriesToChartPoints(
      [
        { day: "2026-12-10", reach: 4 },
        { day: "2026-12-11", reach: null },
        { day: "2026-12-12", reach: 0 },
      ],
      null,
    );
    assert.ok(points.every((p) => !("typical" in p)));
    assert.equal(reachGapRanges(points).length, 1);
  });
  it("Insights passes no typical value and the New followers words; the chart lists Typical reach only when it draws it", async () => {
    const { readFileSync } = await import("node:fs");
    const view = readFileSync("components/shell/insights-view.tsx", "utf8");
    assert.match(view, /typicalReach=\{shownMetric === "reach" \? props\.typicalReach : null\}/);
    assert.match(view, /subtitle: NEW_FOLLOWERS_CHART_SUBTITLE, seriesLabel: CHART_SERIES_NEW_FOLLOWERS/);
    const chart = readFileSync("components/reach-chart.tsx", "utf8");
    assert.match(chart, /: \[\{ key: "reach", label: seriesLabel \}\]/);
    assert.match(chart, /seriesKeys=\{showTypical \? \["typical", "reach"\] : \["reach"\]\}/);
    assert.match(chart, /\{ key: "typical", label: CHART_SERIES_TYPICAL_REACH \}/);
  });
});
