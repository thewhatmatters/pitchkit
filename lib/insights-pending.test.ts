// Every date state × every surface × every range, as Randy sees it (America/Chicago), at three times
// of his day and on a DST change day. Strings: Product Designer, 2026-12-15 (insights-pending-days/spec.md).
process.env.TZ = "America/Chicago";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { reachSeriesToChartPoints } from "./reach-series";
import { chartDayDate } from "./chart-date";
import { chartCoverage, chartHasStoredDays, gapRanges, rangeSentence, reachTileLine, weekReachCaption, weekReachCell } from "./insights-coverage";
import { INSIGHTS_RANGES, RANGE_DAYS, type InsightsRange } from "./insights-range";
import {
  INSTAGRAM_PENDING_DAYS,
  buildInsightsHistory,
  chartSeriesForRange,
  dailyPoints,
  firstPendingDay,
  previousPeriodSeries,
  snapshotToday,
  weeksForRange,
  type DailyPoint,
} from "./week-rows";
import { POLL_RETRY_HOURS } from "./snapshots";
import { pollRetry } from "./snapshot-cron";
import { createMemoryHistoryStore, SELECT_HISTORY_BATCH_SQL, type HistoryCreator } from "./history-store";
import { PREVIEW_LOW_FOLLOWERS, RANDY_AT_PRESETS, lowPreviewDaily, lowPreviewPosts, lowPreviewVariant, previewNow } from "./preview-low-insights";
import { seedOwnerMedia } from "./seed";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The test's own date words (not the app's formatter): `Dec 13`. */
const md = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
/** The spec's start date: the year only when it differs from today's. */
const mdStart = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? md(day) : `${md(day)}, ${day.slice(0, 4)}`);
const add = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const span = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = from; d <= to; d = add(d, 1)) out.push(d);
  return out;
};
const plural = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const thousands = (n: number) => n.toLocaleString("en-US");

// ── The window ──────────────────────────────────────────────────────────

describe("the pending window: one constant, days ending at Graph end_time (midnight Pacific)", () => {
  it("is today and the day that just closed", () => {
    assert.equal(INSTAGRAM_PENDING_DAYS, 2);
    assert.equal(firstPendingDay("2026-12-15"), "2026-12-14");
  });
  const cases: [string, string, string][] = [
    // Central time → Instagram's today (Pacific) → yesterday, which is pending.
    ["just after the Pacific day closes (02:30 Central)", "2026-12-15T02:30:00-06:00", "2026-12-15"],
    ["one minute before it closes (01:59 Central)", "2026-12-15T01:59:00-06:00", "2026-12-14"],
    ["mid-morning Central", "2026-12-15T10:00:00-06:00", "2026-12-15"],
    ["late evening Central (already the next UTC date)", "2026-12-15T22:30:00-06:00", "2026-12-15"],
    ["DST fall-back day, morning (CST)", "2026-11-01T10:00:00-06:00", "2026-11-01"],
    ["DST fall-back day, 01:30 CDT (before the change)", "2026-11-01T01:30:00-05:00", "2026-10-31"],
    ["DST spring-forward day, 03:30 CDT", "2027-03-14T03:30:00-05:00", "2027-03-14"],
  ];
  for (const [name, at, today] of cases) {
    it(`${name}: today ${today}, yesterday pending`, () => {
      assert.equal(snapshotToday(new Date(at)), today);
      assert.equal(firstPendingDay(today), add(today, -1));
    });
  }
});

// ── The fixture: every date state ───────────────────────────────────────

/** Reach 100 a day for `history` days through `last`; gap days are stored with no reach, pending days not stored. */
function daily(today: string, state: State, history = 800): DailyPoint[] {
  const s = STATES[state];
  const last = s.todayValue ? today : add(today, -1);
  const gaps = new Set(s.gaps(today));
  const missing = new Set(s.pending(today));
  return span(add(today, -history), last)
    .filter((d) => !missing.has(d))
    .map((d) => ({ day: d, reach: gaps.has(d) ? null : 100, followers: null }));
}

type State =
  | "today in progress"
  | "yesterday pending"
  | "a full day"
  | "real past gap"
  | "gap plus pending"
  | "gap at range start"
  | "gap in the current week"
  | "most of the week missing";

/** Gap days and pending (not yet stored) days per state, relative to Instagram's today. */
const STATES: Record<State, { todayValue?: boolean; gaps: (t: string) => string[]; pending: (t: string) => string[] }> = {
  "today in progress": { gaps: () => [], pending: () => [] },
  "yesterday pending": { gaps: () => [], pending: (t) => [add(t, -1)] },
  "a full day": { todayValue: true, gaps: () => [], pending: () => [] },
  "real past gap": { gaps: (t) => [add(t, -20)], pending: () => [] },
  "gap plus pending": { gaps: (t) => [add(t, -20)], pending: (t) => [add(t, -1)] },
  // The first day of the 7-day window (which ends yesterday).
  "gap at range start": { gaps: (t) => [add(t, -7)], pending: () => [] },
  "gap in the current week": { gaps: (t) => [add(t, -3)], pending: (t) => [add(t, -1)] },
  "most of the week missing": { gaps: (t) => [add(t, -2), add(t, -3), add(t, -4), add(t, -5)], pending: (t) => [add(t, -1)] },
};

/** What every surface should say, worked out from the state with the test's own arithmetic. */
function expected(state: State, range: InsightsRange, today: string, history = 800) {
  const s = STATES[state];
  const days = RANGE_DAYS[range];
  const end = s.todayValue ? today : add(today, -1);
  // History shorter than the range: the total starts at the first stored day (earlier days are outside it).
  const first = add(today, -history);
  const rangeFrom = add(end, -(days - 1));
  const short = first > rangeFrom;
  const from = short ? first : rangeFrom;
  const gapSet = new Set(s.gaps(today));
  const pendSet = new Set([...s.pending(today), ...(s.todayValue ? [] : [today])]);
  const inWindow = span(from, end);
  const gaps = inWindow.filter((d) => gapSet.has(d));
  const pending = inWindow.filter((d) => pendSet.has(d));
  const have = inWindow.filter((d) => !gapSet.has(d) && !pendSet.has(d));
  const total = have.length * 100;
  const mostMissing = gaps.length * 2 > inWindow.length;
  const partial = short || gaps.length > 0 || pending.length > 0;
  // The named span starts at the covered start (range start, or the first stored day), even on a gap.
  const start = from;
  const last = have.at(-1) ?? "";
  const span365 = days === 365 ? "the last year" : `the last ${days} days`;
  // Like with like (Product Designer, 2026-12-18): a total partial only by pending days compares its k
  // reported days with the previous period's first k days, when every one of those is stored.
  const k = have.length;
  const prevFrom = add(rangeFrom, -days);
  const prevTo = add(prevFrom, k - 1);
  const aligned =
    partial && !short && gaps.length === 0 && k > 0 && have[0] === from &&
    prevFrom >= first && !span(prevFrom, prevTo).some((d) => gapSet.has(d) || pendSet.has(d))
      ? { from: prevFrom, to: prevTo, previous: k * 100 }
      : null;
  // The chart's dashed line: the previous period, day 1 against day 1, only when the history starts on
  // or before its first day (Randy 2026-12-18); otherwise no switch.
  const chartPrevFrom = add(from, -days);
  const previousLine = short || first > chartPrevFrom ? null : { from: chartPrevFrom };
  const headline = mostMissing
    ? days === 365
      ? "Instagram sent no numbers for most of the last year, so there is no total."
      : `Instagram sent no numbers for most of the last ${days} days, so there is no total.`
    : aligned
      ? // 100 a day on both sides: 0%, so the sentence states no comparison.
        `Your daily reach added up to ${thousands(total)} from ${mdStart(start, today)} to ${md(last)}.`
      : partial
      ? `Your daily reach added up to ${thousands(total)} from ${mdStart(start, today)} to ${md(last)}${gaps.length ? `, with ${plural(gaps.length)} missing` : ""}.`
      : `Your daily reach added up to ${thousands(total)} over ${span365}.`;
  const tile = mostMissing
    ? null
    : aligned
      ? `${mdStart(start, today)} to ${md(last)} · 0% vs ${mdStart(aligned.from, today)} to ${md(aligned.to)}`
      : partial
      ? `added up, ${mdStart(start, today)} to ${md(last)}${gaps.length ? ` · ${plural(gaps.length)} missing` : ""}`
      : // Complete, and the window before is complete too (100 a day): "Same as …" / 0%.
        "complete";
  return { end, from, first, gaps, pending, total, headline, tile, last, partial, mostMissing, aligned, previousLine };
}

const TIMES: [string, string][] = [
  ["early (02:30 Central)", RANDY_AT_PRESETS.early!],
  ["mid-morning (10:00 Central)", RANDY_AT_PRESETS.mid!],
  ["late evening (22:30 Central)", RANDY_AT_PRESETS.late!],
  ["DST fall-back day", RANDY_AT_PRESETS.dst!],
];

/** Two years of history, then histories shorter than Year and 90 days (45), than 30 days (20), than 7 days (5). */
const HISTORIES = [800, 45, 20, 5];
/**
 * Whether the Compare switch shows, per history and range: only when the history covers the whole
 * previous period (Randy 2026-12-18). 45 days covers the previous 7 days only; 20 too; 5 covers none.
 */
const SWITCH_SHOWS: Record<number, Record<InsightsRange, boolean>> = {
  800: { "7d": true, "30d": true, "90d": true, year: true },
  45: { "7d": true, "30d": false, "90d": false, year: false },
  20: { "7d": true, "30d": false, "90d": false, year: false },
  5: { "7d": false, "30d": false, "90d": false, year: false },
};

describe("every date state × surface × range × history length, in America/Chicago", () => {
  for (const [time, at] of TIMES) {
    const now = new Date(at);
    const today = snapshotToday(now);
    for (const history of HISTORIES)
    for (const state of Object.keys(STATES) as State[]) {
      describe(`${time} · ${state} · ${history} days stored`, () => {
        const h = buildInsightsHistory({ daily: daily(today, state, history), media: [], reachSeries: null, today });
        for (const range of INSIGHTS_RANGES) {
          it(range, () => {
            const e = expected(state, range, today, history);
            const summary = h.summaries[range];
            // Headline.
            assert.equal(rangeSentence(summary, RANGE_DAYS[range], today), e.headline, "headline");
            // Daily reach tile (the only tile that changes with the date state).
            const tile = reachTileLine(summary, range, today);
            if (e.mostMissing) assert.equal(tile, null, "tile shows a dash");
            else if (e.tile === "complete") {
              assert.ok(tile != null && !tile.startsWith("added up,"), `tile: ${tile}`);
              assert.equal(summary.partial, null);
            } else assert.equal(tile, e.tile, "tile line");
            // A partial total compares only like with like (pending days only, previous k days stored).
            if (summary.partial && e.aligned) {
              assert.equal(summary.reachChangePercent, 0);
              assert.equal(summary.previousReach, e.aligned.previous);
              assert.deepEqual(
                { from: summary.alignedPrevious?.from, to: summary.alignedPrevious?.to },
                { from: e.aligned.from, to: e.aligned.to },
                "the previous period's first k days",
              );
            } else if (summary.partial) {
              assert.equal(summary.reachChangePercent, null);
              assert.equal(summary.previousReach, null);
              assert.equal(summary.alignedPrevious ?? null, null);
              assert.doesNotMatch(e.headline, /more than|less than/);
            }
            // Chart: points, hatch spans, badge rows, accessible name.
            const chart = chartSeriesForRange({ range, reachDaily: h.reachDaily, graphSeries: null, today });
            assert.equal(chart.covers, range);
            assert.equal(chart.series.length, span(e.from, e.end).length, "the axis spans the range, or the days stored");
            assert.equal(chart.series[0]!.day, e.from, "a short history starts at its first stored day");
            assert.equal(chart.series.at(-1)!.day, e.end, "the axis ends where the totals end");
            assert.ok(!chart.series.some((p) => p.day === today && p.reach == null), "today is never an empty point");
            // Compare: the previous period runs the full width (pending days included), day 1 against
            // day 1; only when the history covers all of it, else no switch.
            const prev = previousPeriodSeries({ series: chart.series, days: RANGE_DAYS[range], reachDaily: h.reachDaily, graphSeries: null });
            assert.equal(prev != null, SWITCH_SHOWS[history]![range], "the switch shows only on a fully covered previous period");
            if (e.previousLine == null) {
              assert.equal(prev, null, "previous period not fully stored: no switch");
              // The sentence and tile never compare against a partly stored previous period.
              assert.equal(summary.reachChangePercent, null, "no comparison in the sentence or tile");
              assert.equal(summary.alignedPrevious ?? null, null);
              assert.doesNotMatch(e.headline, /more than|less than|vs/);
              assert.doesNotMatch(rangeSentence(summary, RANGE_DAYS[range], today), /more than|less than|Same as/);
              assert.doesNotMatch(tile ?? "", / vs |Same as/);
            }
            else {
              assert.ok(prev, "previous period drawn");
              assert.equal(prev.points.length, chart.series.length, "one previous value per chart day");
              assert.equal(prev.from, e.previousLine.from);
              for (const p of prev.points) {
                assert.equal(p.previousDay, add(p.day, -RANGE_DAYS[range]));
                const stored = p.previousDay >= e.first && !STATES[state].gaps(today).includes(p.previousDay);
                assert.equal(p.previous, stored ? 100 : null, `${p.previousDay}: stored value or a break, never 0`);
              }
              // Pending days of this period keep the previous value.
              for (const d of e.pending.filter((x) => x !== today)) {
                const pt: { previousDay: string; previous: number | null } | undefined = prev.points.find((x) => x.day === d);
                if (pt && pt.previousDay >= e.first) assert.equal(pt.previous, 100, "the dashed line runs under pending days");
              }
            }
            const nulls = chart.series.filter((p) => p.reach == null).map((p) => p.day);
            assert.deepEqual(nulls, [...e.gaps, ...e.pending.filter((d) => d !== today)].sort(), "empty points");
            const pendingDays = h.today.reachPendingDays;
            const pending = new Set(pendingDays.map((d) => chartDayDate(d).getTime()));
            const hatches = gapRanges(reachSeriesToChartPoints(chart.series), pending);
            const runs = e.gaps.filter((d, i) => i === 0 || e.gaps[i - 1] !== add(d, -1)).length;
            assert.equal(hatches.length, runs, "hatch spans: one per run of gap days, none for pending days");
            const cov = chartCoverage(chart.series, pendingDays, today);
            const yPending = STATES[state].pending(today).includes(add(today, -1));
            assert.equal(
              cov.pendingNote,
              STATES[state].todayValue
                ? null
                : yPending
                  ? "Numbers for yesterday and today are still coming in."
                  : "Today’s numbers are still coming in.",
              "Gathering data row",
            );
            assert.equal(
              cov.gapNote,
              e.gaps.length === 0
                ? null
                : e.gaps.length === 1
                  ? `Instagram sent no numbers for ${md(e.gaps[0]!)}.`
                  : `Instagram sent no numbers for ${plural(e.gaps.length)}.`,
              "No data row",
            );
            const through = e.last && e.pending.some((d) => d !== today) ? `, through ${md(e.last)}` : "";
            assert.equal(cov.label("T"), `T${through}${e.gaps.length ? `, ${plural(e.gaps.length)} missing` : ""}`, "chart name");
            // Week by week: every row in the range.
            const weeks = weeksForRange(h.weeks, range);
            const weekCount = Math.max(1, Math.floor(RANGE_DAYS[range] / 7));
            const reachable = Array.from({ length: weekCount }, (_, i) => add(e.end, -7 * i)).filter((to) => to >= e.first).length;
            assert.equal(weeks.length, reachable, "weeks wholly before the first stored day are left out");
            for (const row of weeks) {
              const rowFrom = row.from < e.first ? e.first : row.from;
              const rowDays = span(rowFrom, row.to);
              assert.ok(row.label.startsWith(md(rowFrom)), `${row.label} starts at ${md(rowFrom)}`);
              const g = rowDays.filter((d) => STATES[state].gaps(today).includes(d));
              const p = rowDays.filter((d) => STATES[state].pending(today).includes(d));
              const sum = (rowDays.length - g.length - p.length) * 100;
              const cell = weekReachCell(row);
              const lastWithNumbers = rowDays.filter((d) => !g.includes(d) && !p.includes(d)).at(-1);
              if (lastWithNumbers == null) {
                // Only gap and pending days: a dash (gaps) or Gathering data (pending only).
                assert.deepEqual(cell, g.length ? { kind: "none" } : { kind: "pending" }, row.label);
                // Phone: no reach value, so the reach part is left out.
                assert.equal(weekReachCaption(row), null, row.label);
                continue;
              }
              const through = p.length ? `through ${md(lastWithNumbers)}` : null;
              const note = [through, g.length ? `${plural(g.length)} missing` : null].filter(Boolean).join(", ");
              assert.deepEqual(cell, { kind: "value", value: String(sum), note }, `${row.label}`);
              assert.equal(
                weekReachCaption(row),
                note ? `daily reach · ${note}` : "daily reach",
              );
            }
            assert.equal(weeks[0]!.to, e.end, "the newest week ends where the totals end");
            // The chart (not the empty well) whenever the range has a stored day, 0 and gaps included.
            assert.equal(chartHasStoredDays(chart.series, pendingDays), true, "chart, not the empty well");
          });
        }
      });
    }
  }
});

// ── Spec decisions ──────────────────────────────────────────────────────

describe("spec decisions (Product Designer, 2026-12-15)", () => {
  const today = "2026-12-15";
  it("a partial total with a gap drops the comparison clause and the Up from line", () => {
    const h = buildInsightsHistory({ daily: daily(today, "gap in the current week"), media: [], reachSeries: null, today });
    const s = h.summaries["30d"];
    assert.equal(rangeSentence(s, 30, today), "Your daily reach added up to 2,800 from Nov 15 to Dec 13, with 1 day missing.");
    assert.equal(reachTileLine(s, "30d", today), "added up, Nov 15 to Dec 13 · 1 day missing");
  });
  it("pending days only: like with like, naming both spans (Product Designer, 2026-12-18)", () => {
    const h = buildInsightsHistory({ daily: daily(today, "yesterday pending"), media: [], reachSeries: null, today });
    const s = h.summaries["30d"];
    assert.equal(rangeSentence(s, 30, today), "Your daily reach added up to 2,900 from Nov 15 to Dec 13.");
    assert.equal(reachTileLine(s, "30d", today), "Nov 15 to Dec 13 · 0% vs Oct 16 to Nov 13");
  });
  it("gaps over half the range: no total, dash on the tile", () => {
    const h = buildInsightsHistory({ daily: daily(today, "most of the week missing"), media: [], reachSeries: null, today });
    assert.equal(h.summaries["7d"].reach, null);
    assert.equal(h.summaries["7d"].mostMissing, true);
    assert.equal(reachTileLine(h.summaries["7d"], "7d", today), null);
    assert.equal(rangeSentence(h.summaries["7d"], 7, today), "Instagram sent no numbers for most of the last 7 days, so there is no total.");
    // Half or fewer is still a total.
    assert.equal(h.summaries["30d"].reach, 2500);
  });
  it("a week made only of gap days shows a dash read as No data; only pending days show Gathering data", () => {
    assert.deepEqual(weekReachCell({ reach: null, through: null, missingDays: 7, pendingOnly: false }), { kind: "none" });
    assert.deepEqual(weekReachCell({ reach: null, through: null, missingDays: 0, pendingOnly: true }), { kind: "pending" });
    const table = read("components/shell/week-table.tsx");
    assert.match(table, /<span className="sr-only">\{cell\.kind === "before" \? WEEK_BEFORE_HISTORY : WEEK_NO_DATA\}<\/span>/);
  });
  it("one gap day never wipes the 30-day total (the live bug, 2026-12-15)", () => {
    // Yesterday stored with no reach (a total_value row) used to end the window and blank everything.
    const rows = daily(today, "today in progress").map((p) => (p.day === "2026-12-14" ? { ...p, reach: null } : p));
    const h = buildInsightsHistory({ daily: rows, media: [], reachSeries: null, today });
    assert.equal(rangeSentence(h.summaries["30d"], 30, today), "Your daily reach added up to 2,900 from Nov 15 to Dec 13.");
    assert.deepEqual(h.today.reachPendingDays, ["2026-12-14", "2026-12-15"]);
  });
  it("the Graph series fills a pending yesterday before the cron stores it", () => {
    const rows = daily(today, "yesterday pending");
    const h = buildInsightsHistory({ daily: rows, media: [], reachSeries: [{ day: "2026-12-14", reach: 3 }], today });
    assert.equal(h.summaries["7d"].partial, null);
    assert.equal(h.summaries["7d"].reach, 603);
  });
  it("Gathering data sentence by pending days; start date carries the year only when it differs", async () => {
    const { pendingDaysSentence, insightsPartialSentence } = await import("./copy");
    const { coverageDay } = await import("./date-format");
    assert.equal(pendingDaysSentence({ today: true, yesterday: false, count: 1, lastComplete: "Dec 14" }), "Today’s numbers are still coming in.");
    assert.equal(pendingDaysSentence({ today: false, yesterday: true, count: 1, lastComplete: "Dec 13" }), "Yesterday’s numbers are still coming in.");
    assert.equal(pendingDaysSentence({ today: true, yesterday: true, count: 2, lastComplete: "Dec 13" }), "Numbers for yesterday and today are still coming in.");
    assert.equal(pendingDaysSentence({ today: true, yesterday: true, count: 3, lastComplete: "Dec 12" }), "Numbers since Dec 12 are still coming in.");
    assert.equal(coverageDay("2025-12-15", "2026-12-15"), "Dec 15, 2025");
    assert.equal(coverageDay("2026-01-02", "2026-12-15"), "Jan 2");
    assert.equal(insightsPartialSentence("9", "Nov 15", "Dec 13", 3), "Your daily reach added up to 9 from Nov 15 to Dec 13, with 3 days missing.");
  });
  it("Year range across the year boundary names the start year", () => {
    const h = buildInsightsHistory({ daily: daily(today, "yesterday pending"), media: [], reachSeries: null, today });
    assert.equal(rangeSentence(h.summaries.year, 365, today), "Your daily reach added up to 36,400 from Dec 15, 2025 to Dec 13.");
  });
});

// ── The Randy fixture ───────────────────────────────────────────────────

describe("the Randy fixture (97 followers, 2 posts, yesterday not yet reported, today in progress)", () => {
  it("is reachable as ?state=randy (and low), with ?at= presets", () => {
    assert.equal(lowPreviewVariant("randy"), "pending");
    assert.equal(lowPreviewVariant("randy-gap"), "gap");
    assert.equal(lowPreviewVariant("randy-complete"), "complete");
    assert.equal(previewNow("early")?.toISOString(), "2026-12-15T08:30:00.000Z");
    assert.equal(previewNow("2026-12-15T10:00:00-06:00")?.toISOString(), "2026-12-15T16:00:00.000Z");
    assert.equal(previewNow("nonsense"), null);
    const page = read("app/insights/page.tsx");
    assert.match(page, /previewOnly \? previewNow\(atParam\) : null/);
  });
  for (const [time, at] of TIMES.slice(0, 3)) {
    it(`${time}: every surface`, () => {
      const now = new Date(at);
      const today = snapshotToday(now);
      const h = buildInsightsHistory({ daily: dailyPoints(lowPreviewDaily(now)), media: [], reachSeries: null, today });
      assert.equal(PREVIEW_LOW_FOLLOWERS, 97);
      assert.equal(lowPreviewPosts(seedOwnerMedia, now).length, 6);
      assert.equal(lowPreviewPosts(seedOwnerMedia, now, "in-range").length, 2);
      assert.ok(!(h.followersDaily ?? []).some((p) => p.reach != null), "no daily follower numbers (under 100), so no audience either");
      // LAST_30 without yesterday's 1: 8 over Nov 15 … Dec 13.
      assert.equal(rangeSentence(h.summaries["30d"], 30, today), `Your daily reach added up to 8 from ${md(add(today, -30))} to ${md(add(today, -2))}.`);
      assert.equal(reachTileLine(h.summaries["30d"], "30d", today), `added up, ${md(add(today, -30))} to ${md(add(today, -2))}`);
      const week = h.weeks[0]!;
      assert.equal(week.to, add(today, -1));
      assert.equal(weekReachCell(week).kind, "value");
      assert.match((weekReachCell(week) as { note: string }).note, new RegExp(`^through ${md(add(today, -2))}$`));
      const chart = chartSeriesForRange({ range: "30d", reachDaily: h.reachDaily, graphSeries: null, today });
      const cov = chartCoverage(chart.series, h.today.reachPendingDays, today);
      assert.equal(cov.pendingNote, "Numbers for yesterday and today are still coming in.");
      assert.equal(cov.gapNote, null);
      assert.equal(gapRanges(reachSeriesToChartPoints(chart.series), new Set(h.today.reachPendingDays.map((d) => chartDayDate(d).getTime()))).length, 0, "nothing hatched");
    });
  }
  it("Year on a history shorter than the range: the days we have, titled by the range (PD fix, 2026-12-15)", async () => {
    const { RANGE_CHART_TITLES } = await import("./copy");
    const now = new Date(RANDY_AT_PRESETS.early!);
    const today = snapshotToday(now);
    const daily = dailyPoints(lowPreviewDaily(now));
    const first = daily[0]!.day;
    assert.equal(first, "2026-09-12", "Randy's history starts Sep 12");
    const h = buildInsightsHistory({ daily, media: [], reachSeries: null, today });
    const sumFrom = (from: string) => daily.filter((d) => d.day >= from).reduce((n, d) => n + (d.reach ?? 0), 0);
    // Year: history shorter than the range, so the total starts at the first stored day.
    // 90 days: the window (Sep 16 to Dec 14) lies inside the history; yesterday pending.
    for (const range of ["90d", "year"] as const) {
      const s = h.summaries[range];
      const from: string = range === "year" ? first : add(today, -90);
      assert.equal(rangeSentence(s, RANGE_DAYS[range], today), `Your daily reach added up to ${sumFrom(from)} from ${md(from)} to ${md(add(today, -2))}.`);
      assert.equal(reachTileLine(s, range, today), `added up, ${md(from)} to ${md(add(today, -2))}`);
      assert.equal(s.reachChangePercent, null, "the previous period is not fully stored: no comparison");
      assert.equal(s.previousReach, null);
      const chart = chartSeriesForRange({ range, reachDaily: h.reachDaily, graphSeries: null, today });
      assert.equal(chart.covers, range);
      assert.equal(RANGE_CHART_TITLES[chart.covers], range === "90d" ? "Daily reach, last 90 days" : "Daily reach, last year");
      assert.equal(chart.series[0]!.day, from);
      assert.equal(chart.series.at(-1)!.day, add(today, -1));
      assert.equal(previousPeriodSeries({ series: chart.series, days: RANGE_DAYS[range], reachDaily: h.reachDaily, graphSeries: null }), null, "no switch");
    }
    // 7 and 30 days: the previous period is fully stored, so the switch shows.
    for (const range of ["7d", "30d"] as const) {
      const chart = chartSeriesForRange({ range, reachDaily: h.reachDaily, graphSeries: null, today });
      assert.ok(previousPeriodSeries({ series: chart.series, days: RANGE_DAYS[range], reachDaily: h.reachDaily, graphSeries: null }), `${range}: switch`);
    }
  });
  it("a week wholly before the first stored day, kept for its post, keeps its own label and a dash", () => {
    const today = "2026-12-15";
    const rows = buildInsightsHistory({
      daily: [{ day: "2026-12-10", reach: 3, followers: null }],
      media: [{ posted_at: "2026-12-03T12:00:00Z", like_count: 1, comments_count: 0, reach: 10, saves: 0, shares: 0 }],
      reachSeries: null,
      today,
    }).weeks;
    const old = rows.find((r) => r.to === "2026-12-07")!;
    assert.equal(old.label, "Dec 1 to 7");
    assert.deepEqual(weekReachCell(old), { kind: "before" }, "never No data: days before the history are not missing");
    assert.equal(old.missingDays, 0);
    assert.equal(old.reach, null);
    assert.equal(weekReachCaption(old), null, "phone: the reach part is left out");
    assert.match(read("components/shell/week-table.tsx"), /cell\.kind === "before" \? WEEK_BEFORE_HISTORY : WEEK_NO_DATA/);
    assert.equal(rows[0]!.label, "Dec 10 to 14");
  });
  it("no stored days at all: the same headline in every range, the empty well's words (Product Designer)", async () => {
    const copy = await import("./copy");
    const h = buildInsightsHistory({ daily: [], media: [], reachSeries: null, today: "2026-12-15" });
    for (const range of INSIGHTS_RANGES) {
      assert.equal(rangeSentence(h.summaries[range], RANGE_DAYS[range], "2026-12-15"), "Your daily reach will show here once Instagram sends its first day of numbers.");
      assert.equal(reachTileLine(h.summaries[range], range, "2026-12-15"), null);
      const chart = chartSeriesForRange({ range, reachDaily: h.reachDaily, graphSeries: null, today: "2026-12-15" });
      assert.equal(chartHasStoredDays(chart.series, h.today.reachPendingDays), false, "the empty well");
    }
    assert.equal(copy.REACH_INSUFFICIENT_TITLE, "No reach data yet");
    assert.equal(copy.REACH_INSUFFICIENT_BODY, "Instagram hasn’t sent any daily numbers yet.");
    for (const file of ["lib/copy.ts", "components/reach-chart.tsx", "components/shell/insights-view.tsx"]) {
      assert.doesNotMatch(read(file), /Connect more Instagram activity/, file);
    }
  });
  it("a gap on the first day of the range lies inside the named dates (QA finding 2)", () => {
    const today = "2026-12-16";
    // Window Nov 16 to Dec 15; Nov 16 missing; Dec 15 pending.
    const daily = span("2026-09-01", "2026-12-14").map((d) => ({ day: d, reach: d === "2026-11-16" ? null : 1, followers: null }));
    const h = buildInsightsHistory({ daily, media: [], reachSeries: null, today });
    const s = h.summaries["30d"];
    assert.equal(rangeSentence(s, 30, today), "Your daily reach added up to 28 from Nov 16 to Dec 14, with 1 day missing.");
    assert.equal(reachTileLine(s, "30d", today), "added up, Nov 16 to Dec 14 · 1 day missing");
    // A short history whose first stored day is a gap: the span starts on that day.
    const short = buildInsightsHistory({
      daily: span("2026-11-24", "2026-12-14").map((d) => ({ day: d, reach: d === "2026-11-24" ? null : 1, followers: null })),
      media: [],
      reachSeries: null,
      today,
    });
    assert.equal(rangeSentence(short.summaries["90d"], 90, today), "Your daily reach added up to 20 from Nov 24 to Dec 14, with 1 day missing.");
  });
  it("randy-most at 7 days: the chart with its hatch and badge rows, not the empty well (QA finding 3)", () => {
    const now = new Date(RANDY_AT_PRESETS.mid!);
    const today = snapshotToday(now);
    const h = buildInsightsHistory({ daily: dailyPoints(lowPreviewDaily(now, "demo", "most")), media: [], reachSeries: null, today });
    const chart = chartSeriesForRange({ range: "7d", reachDaily: h.reachDaily, graphSeries: null, today });
    assert.equal(chartHasStoredDays(chart.series, h.today.reachPendingDays), true);
    const cov = chartCoverage(chart.series, h.today.reachPendingDays, today);
    assert.equal(cov.pendingNote, "Numbers for yesterday and today are still coming in.");
    assert.equal(cov.gapNote, "Instagram sent no numbers for 5 days.");
    assert.match(read("components/reach-chart.tsx"), /plotStoredDays && hasInsights && chartHasStoredDays\(series, pendingDays\)/);
    assert.match(read("components/shell/insights-view.tsx"), /plotStoredDays\n/);
  });
  it("browser states for no stored days and 5- / 20-day histories (QA point 5)", () => {
    const now = new Date(RANDY_AT_PRESETS.early!);
    const today = snapshotToday(now);
    assert.equal(lowPreviewVariant("randy-none"), "none");
    assert.deepEqual(lowPreviewDaily(now, "demo", "none"), []);
    for (const [state, n] of [["randy-5", 5], ["randy-20", 20]] as const) {
      const variant = lowPreviewVariant(state)!;
      const rows = lowPreviewDaily(now, "demo", variant);
      assert.equal(rows[0]!.day, add(today, -n));
      assert.ok(!rows.some((r) => r.day === add(today, -1)), "yesterday still pending");
      const h = buildInsightsHistory({ daily: dailyPoints(rows), media: [], reachSeries: null, today });
      assert.equal(h.summaries.year.partial?.start, add(today, -n));
    }
  });
  it("randy-most: gaps over half of 7 and 30 days show the no-total headline; 90 days still totals", () => {
    assert.equal(lowPreviewVariant("randy-most"), "most");
    const now = new Date(RANDY_AT_PRESETS.mid!);
    const today = snapshotToday(now);
    const h = buildInsightsHistory({ daily: dailyPoints(lowPreviewDaily(now, "demo", "most")), media: [], reachSeries: null, today });
    assert.equal(rangeSentence(h.summaries["30d"], 30, today), "Instagram sent no numbers for most of the last 30 days, so there is no total.");
    assert.equal(rangeSentence(h.summaries["7d"], 7, today), "Instagram sent no numbers for most of the last 7 days, so there is no total.");
    assert.match(rangeSentence(h.summaries["90d"], 90, today), /, with 20 days missing\.$/);
  });
  it("the No data and Gathering data rows use the same Badge (a status pill, sm)", () => {
    const chart = read("components/reach-chart.tsx");
    assert.match(chart, /<Badge status="active" dot size="sm">\s*\{TODAY_PENDING_LABEL\}/);
    assert.match(chart, /<Badge status="idle" size="sm">\s*\{REACH_NO_DATA_LABEL\}/);
  });
  it("randy-gap: a real gap 12 days back is hatched and counted", () => {
    const now = new Date(RANDY_AT_PRESETS.mid!);
    const today = snapshotToday(now);
    const h = buildInsightsHistory({ daily: dailyPoints(lowPreviewDaily(now, "demo", "gap")), media: [], reachSeries: null, today });
    assert.match(rangeSentence(h.summaries["30d"], 30, today), /, with 1 day missing\.$/);
    const chart = chartSeriesForRange({ range: "30d", reachDaily: h.reachDaily, graphSeries: null, today });
    assert.equal(chartCoverage(chart.series, h.today.reachPendingDays, today).gapNote, `Instagram sent no numbers for ${md(add(today, -12))}.`);
  });
});

// ── The refresh retries yesterday ───────────────────────────────────────

describe("the cron retries yesterday while Instagram has not sent it (keys unchanged)", () => {
  const creator = (id: string, last: string): HistoryCreator => ({
    id,
    ig_user_id: `ig-${id}`,
    handle: id,
    followers: 97,
    token_status: "ok",
    last_snapshot_at: last,
    history_started_at: "2026-09-01T00:00:00.000Z",
    disconnected_at: null,
    token_encrypted: "x",
    token_expires_at: null,
    token_refreshed_at: null,
  });
  const row = (user_id: string, day: string, reach: number | null) => ({
    user_id, day, reach, source: "poll" as const, fetched_at: "2026-12-15T08:48:00.000Z",
    followers: null, views: null, accounts_engaged: null, total_interactions: null, likes: null, comments: null, saves: null, shares: null, profile_links_taps: null,
  });
  it("retries every POLL_RETRY_HOURS through the morning, then stops once yesterday lands", async () => {
    assert.equal(POLL_RETRY_HOURS, 3);
    // Randy: polled 00:48 Pacific, Dec 14 not sent yet.
    const store = createMemoryHistoryStore([creator("randy", "2026-12-15T08:48:00.000Z")]);
    await store.upsertDaily([row("randy", "2026-12-13", 1), row("randy", "2026-12-14", null)]);
    const at = (iso: string) => store.pollBatch(new Date(Date.parse(iso) - 20 * 3600_000).toISOString(), 50, pollRetry(new Date(iso)));
    assert.deepEqual((await at("2026-12-15T10:00:00Z")).map((c) => c.id), [], "too soon");
    assert.deepEqual((await at("2026-12-15T12:00:00Z")).map((c) => c.id), ["randy"], "3h later: retried");
    await store.upsertDaily([row("randy", "2026-12-14", 2)]);
    assert.deepEqual((await at("2026-12-15T12:00:00Z")).map((c) => c.id), [], "yesterday stored: back to the 20h rhythm");
  });
  it("never retries an account whose reach never arrives (no reach the day before either)", async () => {
    const store = createMemoryHistoryStore([creator("quiet", "2026-12-15T08:48:00.000Z")]);
    const batch = await store.pollBatch("2026-12-14T16:00:00.000Z", 50, pollRetry(new Date("2026-12-15T16:00:00Z")));
    assert.deepEqual(batch, []);
  });
  it("the SQL keeps the 20h rule and adds the retry; it reads account_daily, never writes or deletes", () => {
    assert.match(SELECT_HISTORY_BATCH_SQL, /u\.last_snapshot_at < \$1::timestamptz/);
    assert.match(SELECT_HISTORY_BATCH_SQL, /d\.day = \$4::date AND d\.reach IS NOT NULL/);
    assert.match(SELECT_HISTORY_BATCH_SQL, /d\.day = \$5::date AND d\.reach IS NOT NULL/);
    assert.doesNotMatch(SELECT_HISTORY_BATCH_SQL, /DELETE|UPDATE|INSERT/);
    assert.deepEqual(pollRetry(new Date("2026-12-15T16:00:00Z")), {
      cutoff: "2026-12-15T13:00:00.000Z",
      day: "2026-12-14",
      dayBefore: "2026-12-13",
    });
  });
});
