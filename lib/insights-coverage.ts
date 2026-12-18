/**
 * Insights coverage words, as pure functions: what each surface says when a range's reach is complete,
 * partial (pending days and/or real gaps) or mostly missing. The views only render these strings.
 * Strings: Product Designer, 2026-12-15 (insights-pending-days/spec.md), in lib/copy.ts.
 */

import {
  INSIGHTS_NO_DAYS_SENTENCE,
  STAT_DAILY_REACH_SUM,
  changeVsPrevious,
  chartCoverageLabel,
  chartGapSentence,
  insightsMostMissingSentence,
  insightsAlignedSentence,
  insightsPartialSentence,
  insightsRangeSentence,
  pendingDaysSentence,
  reachDownFrom,
  reachSameAs,
  reachUpFrom,
  statDailyReachAligned,
  statDailyReachAlignedLines,
  statDailyReachPartial,
  weekReachedCaption,
  weekReachNote,
} from "./copy";
import { coverageDay, utcMonthDay } from "./date-format";
import { formatCount } from "./engagement";
import { signedPercent } from "./insights-briefing";
import { RANGE_DAYS, type InsightsRange } from "./insights-range";
import { rangeReachChange, rangeReachFigure, type ReachChange } from "./insights-reach";
import { compactCount } from "./kit-layout";
import { addDay } from "./owner-history";
import type { RangeSummary, WeekRow } from "./week-rows";

/**
 * The range headline: complete → the usual sentence (with its comparison); partial → the dated
 * sentence, gaps counted (pending days only: compared like with like when the previous days exist); gaps over half the range → no total; too few days → empty.
 */
export function rangeSentence(summary: RangeSummary, days: number, today: string): string {
  if (summary.reach != null && summary.partial) {
    const p = summary.partial;
    if (summary.alignedPrevious) {
      const a = summary.alignedPrevious;
      return insightsAlignedSentence(formatCount(summary.reach), coverageDay(p.start, today), utcMonthDay(p.end), summary.reachChangePercent, coverageDay(a.from, today), utcMonthDay(a.to));
    }
    return insightsPartialSentence(formatCount(summary.reach), coverageDay(p.start, today), utcMonthDay(p.end), p.missingDays);
  }
  if (summary.reach != null) return insightsRangeSentence(formatCount(summary.reach), days, summary.reachChangePercent);
  if (summary.mostMissing) return insightsMostMissingSentence(days);
  return INSIGHTS_NO_DAYS_SENTENCE;
}

/**
 * What the chart says under the plot and in its accessible name: the pending days (Gathering data),
 * the gap days it hatches (No data), and how far its numbers go.
 */
export function chartCoverage(
  series: readonly { day: string; reach: number | null }[],
  pendingDays: readonly string[],
  today: string,
): { pendingNote: string | null; gapNote: string | null; label: (title: string) => string } {
  const pending = new Set(pendingDays);
  const gaps = series.filter((p) => p.reach == null && !pending.has(p.day)).map((p) => p.day);
  const last = [...series].reverse().find((p) => p.reach != null)?.day ?? null;
  const shownPending = pendingDays.filter((d) => d <= today);
  const yesterday = addDay(today, -1);
  const pendingNote =
    shownPending.length > 0
      ? pendingDaysSentence({
          today: shownPending.includes(today),
          yesterday: shownPending.includes(yesterday),
          count: shownPending.length,
          lastComplete: last ? utcMonthDay(last) : null,
        })
      : null;
  // "through Dec 13" only when a pending day falls inside what the chart shows.
  const seriesEnd = series.at(-1)?.day ?? null;
  const partialEnd = last != null && seriesEnd != null && last < seriesEnd && pending.has(seriesEnd) ? utcMonthDay(last) : null;
  return {
    pendingNote,
    gapNote: gaps.length > 0 ? chartGapSentence(gaps, utcMonthDay) : null,
    label: (title) => chartCoverageLabel(title, partialEnd, gaps.length),
  };
}

/** The reach tile's context: a percent (floor applied), else the absolute change, else how it adds up. */
function reachChangeLine(change: ReachChange, days: number): string {
  if (change == null) return STAT_DAILY_REACH_SUM;
  if (change.kind === "percent") return changeVsPrevious(signedPercent(change.percent));
  const previous = compactCount(change.previous);
  return change.direction === "up"
    ? reachUpFrom(previous, days)
    : change.direction === "down"
      ? reachDownFrom(previous, days)
      : reachSameAs(days);
}


/**
 * The line under the Daily reach tile: complete → the comparison (or "added up day by day"); partial →
 * "added up, Nov 15 to Dec 13" (+ " · 1 day missing"); pending days only with the previous period's
 * first k days stored → "Nov 15 to Dec 13 · +40% vs Oct 16 to Nov 13"; no figure → null.
 */
export function reachTileLine(summary: RangeSummary, range: InsightsRange, today: string): string | null {
  if (rangeReachFigure(summary, range) == null) return null;
  if (summary.partial) {
    const p = summary.partial;
    if (summary.alignedPrevious && summary.reachChangePercent != null) {
      const a = summary.alignedPrevious;
      return statDailyReachAligned(coverageDay(p.start, today), utcMonthDay(p.end), signedPercent(summary.reachChangePercent), coverageDay(a.from, today), utcMonthDay(a.to));
    }
    return statDailyReachPartial(coverageDay(p.start, today), utcMonthDay(p.end), p.missingDays);
  }
  return reachChangeLine(rangeReachChange(summary), RANGE_DAYS[range]);
}

/** The like-with-like tile line on two lines (comparison, then the dates muted); null in every other state. */
export function reachTileParts(summary: RangeSummary, range: InsightsRange, today: string): ReturnType<typeof statDailyReachAlignedLines> | null {
  if (rangeReachFigure(summary, range) == null) return null;
  const p = summary.partial;
  const a = summary.alignedPrevious;
  if (!p || !a || summary.reachChangePercent == null) return null;
  return statDailyReachAlignedLines(coverageDay(p.start, today), utcMonthDay(p.end), signedPercent(summary.reachChangePercent), coverageDay(a.from, today), utcMonthDay(a.to));
}

/**
 * Hatch spans for the gap runs only (pending days left out), with the same edges WMDS derives itself
 * (halfway to the neighbouring points; the plot's edge at either end). An empty list hatches nothing.
 */
export function gapRanges(data: readonly { date: Date; reach: number | null }[], pending: ReadonlySet<number>): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  const mid = (a: Date, b: Date) => new Date((a.getTime() + b.getTime()) / 2);
  let runStart: number | null = null;
  const close = (endIndex: number) => {
    const first = data[runStart!]!.date;
    const last = data[endIndex]!.date;
    const start = runStart! === 0 ? first : mid(data[runStart! - 1]!.date, first);
    const end = endIndex >= data.length - 1 ? last : mid(last, data[endIndex + 1]!.date);
    out.push({ start, end });
    runStart = null;
  };
  data.forEach((p, i) => {
    const gap = p.reach == null && !pending.has(p.date.getTime());
    if (gap && runStart == null) runStart = i;
    if (!gap && runStart != null) close(i - 1);
  });
  if (runStart != null) close(data.length - 1);
  return out;
}

/**
 * A Week by week Daily reach cell: the sum of the days we have plus its muted note ("through Dec 13",
 * "1 day missing", both); Gathering data when the week is only pending days; a dash read as "No data"
 * when it is only gap days.
 */
export type WeekReachCell =
  | { kind: "value"; value: string; note: string }
  | { kind: "pending" }
  | { kind: "before" }
  | { kind: "none" };

export function weekReachCell(
  row: Pick<WeekRow, "reach" | "through" | "missingDays" | "pendingOnly"> & { beforeHistory?: boolean },
): WeekReachCell {
  if (row.pendingOnly) return { kind: "pending" };
  if (row.beforeHistory) return { kind: "before" };
  if (row.reach == null) return { kind: "none" };
  return {
    kind: "value",
    value: compactCount(row.reach),
    note: weekReachNote(row.through != null ? utcMonthDay(row.through) : null, row.missingDays),
  };
}

/**
 * The phone week line's caption under the reach ("daily reach · through Dec 13"); null when the week
 * has no reach value (only gap days, or before the history): the reach part is left out.
 */
export function weekReachCaption(row: Pick<WeekRow, "reach" | "through" | "missingDays">): string | null {
  return row.reach != null ? weekReachedCaption(row.through != null ? utcMonthDay(row.through) : null, row.missingDays) : null;
}

/**
 * True when the chart's series has a stored day in the range (a value, 0 included, or a real gap):
 * Insights then draws the chart with its hatch and badge rows. Only a range with no stored day at all
 * (empty, or pending days only) shows the empty well.
 */
export function chartHasStoredDays(series: readonly { day: string; reach: number | null }[] | null | undefined, pendingDays: readonly string[] = []): boolean {
  const pending = new Set(pendingDays);
  return (series ?? []).some((p) => p.reach != null || !pending.has(p.day));
}
