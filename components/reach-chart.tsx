"use client";

import { useEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { chartDateTickBudget, chartDayDate, chartTickDates } from "@/lib/chart-date";
import { chartHasStoredDays, gapRanges } from "@/lib/insights-coverage";
import { compactCount } from "@/lib/kit-layout";
import {
  PATTERN_CARD_WELL_CLASS,
  PATTERN_EMPTY_BODY_CLASS,
  PATTERN_EMPTY_TITLE_CLASS,
  PATTERN_REACH_CARD_CLASS,
  PATTERN_REACH_CHART_MIN_HEIGHT,
  PATTERN_REACH_EMPTY_COPY_CLASS,
  PATTERN_REACH_EMPTY_WELL_CLASS,
} from "@/components/pattern-tokens";
import {
  Badge,
  Card,
  Chart,
  cardSubtitleClasses,
  cardTitleClasses,
  chartReferenceSeriesEntry,
  chartSeriesColor,
  chartSeriesConfigFromKeys,
} from "@/components/wmds";
import {
  REACH_INSUFFICIENT_BODY,
  REACH_INSUFFICIENT_TITLE,
  REACH_CHART_SUBTITLE,
  CHART_SERIES_DAILY_REACH,
  CHART_NOT_REPORTED_YET,
  REACH_NO_DATA_LABEL,
  TODAY_PENDING_LABEL,
  chartTodayPendingLabel,
} from "@/lib/copy";
import {
  reachChartSurface,
  reachSeriesToChartPoints,
  shouldShowReachChart,
  type ReachPoint,
} from "@/lib/reach-series";
import type { PreviousPeriodPoint } from "@/lib/week-rows";

/** The previous period as a dashed reference line (WMDS 0.6.3 `chartReferenceSeriesEntry`). */
export type ReachChartCompare = {
  points: readonly PreviousPeriodPoint[];
  /** Legend and tooltip name: "Previous 30 days". */
  label: string;
  /** "The previous 30 days only has numbers from Nov 3." when the previous period starts before the history; else null. */
  note: string | null;
  /** Adds the dashed line and its dates to the chart's accessible name. */
  ariaLabel: (base: string) => string;
};

type ReachChartProps = {
  series?: ReachPoint[] | null;
  hasInsights?: boolean;
  retrieving?: boolean;
  /** Card title: the period the series covers (Shell C passes the range's, e.g. "Reach, last 90 days"). */
  title?: string;
  /**
   * Days inside Instagram's reporting delay with no value yet (`INSTAGRAM_PENDING_DAYS`). Empty points
   * for them are never hatched (WMDS `noData.ranges` lists the gap runs only), never zero: the line
   * stops on the last day with numbers.
   */
  pendingDays?: readonly string[];
  /** The Gathering data sentence beside the badge under the plot (null: nothing pending). */
  pendingNote?: string | null;
  /** The No data sentence beside its badge, when the series has real gaps (hatched). */
  gapNote?: string | null;
  /** The empty well's body. */
  emptyBody?: string;
  /** Insights: draw the chart whenever the series has a stored day (0 and gaps included), not only a positive one. */
  plotStoredDays?: boolean;
  /** The chart's accessible name from its title (", through Dec 13", ", 1 day missing"). */
  coverageLabel?: (title: string) => string;
  /** Card subtitle and the plotted series' name (the New followers metric passes its own). */
  subtitle?: string;
  seriesLabel?: string;
  /** Compare to previous period: the dashed line, its legend entry and note. Null or absent: off. */
  compare?: ReachChartCompare | null;
};

/**
 * Canvas ReachCard. Surfaces from WMDS `cd18e7a`:
 * - chart — `examples-pitchkit--creator-insights` (in-series gaps via Chart.Cartesian `noData`)
 * - empty — `examples-pitchkit--insufficient-reach-data` (keep Card + header; Badge → title → body)
 * - omit — `examples-pitchkit--graph-data-unavailable`
 * Retrieving (chrome up / Refresh) is Header + Chart.Loading, not Skeleton.
 * Partial calendar holes use `components-data-display-chart--cartesian-no-data-gaps`.
 * Do not invent hatch UI. Do not hatch the full-card empty or loading wells.
 */
export function ReachChart({
  series,
  hasInsights = false,
  retrieving = false,
  title = "Reach over 30 days",
  pendingDays = [],
  pendingNote = null,
  gapNote = null,
  coverageLabel,
  emptyBody = REACH_INSUFFICIENT_BODY,
  plotStoredDays = false,
  subtitle = REACH_CHART_SUBTITLE,
  seriesLabel = CHART_SERIES_DAILY_REACH,
  compare = null,
}: ReachChartProps) {
  // Insights: the empty well only when the range has no stored day at all; otherwise the chart, with
  // its hatch and badge rows, even when every stored value is 0 or a gap (`chartHasStoredDays`).
  const plotted = plotStoredDays && hasInsights && chartHasStoredDays(series, pendingDays);
  const surface = plotted ? "chart" : reachChartSurface(series, hasInsights);

  if (surface === "omit") {
    return null;
  }

  // The loaded card will draw the chart (with its rows under it), not the empty well.
  const drawsChart = surface === "chart" && (plotted || shouldShowReachChart(series));
  if (retrieving) {
    return (
      <ReachChartCard slot="retrieving" title={title} subtitle={subtitle} label={`Retrieving ${title.toLowerCase()}`}>
        <div className={PATTERN_CARD_WELL_CLASS}>
          <Chart.Loading
            label={`Retrieving ${title.toLowerCase()}`}
            minHeight={PATTERN_REACH_CHART_MIN_HEIGHT}
          />
          {/* The rows under the plot keep their place (invisible, never read), so the card keeps its
              height and Week by week doesn't move while Refresh retrieves (it was 36px shorter). */}
          {drawsChart ? (
            <div aria-hidden inert data-chart-rows-reserved="" className="invisible contents">
              <ReachChartFooter {...reachChartConfig(compare, seriesLabel, gapNote)} compare={compare} pendingNote={pendingNote} gapNote={gapNote} />
            </div>
          ) : null}
        </div>
      </ReachChartCard>
    );
  }

  if (surface === "empty") {
    return (
      <ReachChartCard slot="empty" title={title} subtitle={subtitle}>
        <div
          className={PATTERN_REACH_EMPTY_WELL_CLASS}
          style={{ minHeight: PATTERN_REACH_CHART_MIN_HEIGHT } satisfies CSSProperties}
        >
          <div className={PATTERN_REACH_EMPTY_COPY_CLASS}>
            <Badge variant="neutral" emphasis="muted">{REACH_NO_DATA_LABEL}</Badge>
            <h3 className={PATTERN_EMPTY_TITLE_CLASS}>{REACH_INSUFFICIENT_TITLE}</h3>
            <p className={PATTERN_EMPTY_BODY_CLASS}>{emptyBody}</p>
          </div>
        </div>
      </ReachChartCard>
    );
  }

  if (!plotted && !shouldShowReachChart(series)) {
    return null;
  }

  return (
    <ReachChartBand
      series={series}
      title={title}
      pendingDays={pendingDays}
      pendingNote={pendingNote}
      gapNote={gapNote}
      coverageLabel={coverageLabel}
      subtitle={subtitle}
      seriesLabel={seriesLabel}
      compare={compare}
    />
  );
}

function ReachChartCard({
  slot,
  title,
  subtitle,
  label,
  children,
}: {
  slot: "retrieving" | "empty" | "reach";
  title: string;
  subtitle: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <Card
      variant="outlined"
      shape="rounded"
      bodyTerminal
      className={PATTERN_REACH_CARD_CLASS}
      data-chart-slot={slot}
      aria-busy={slot === "retrieving" || undefined}
      aria-label={label}
    >
      <Card.Header
        start={
          <>
            <h2 className={cardTitleClasses}>{title}</h2>
            <p className={cardSubtitleClasses}>
              {subtitle}
            </p>
          </>
        }
        end={null}
      />
      <Card.Body>{children}</Card.Body>
    </Card>
  );
}

/**
 * Pattern hatch from `components-data-display-chart--cartesian-no-data-gaps`.
 * Pin `cd18e7a` dist types include `noData` on `ChartCartesianProps`, but OpenNext
 * deploy typecheck has failed with TS2322 when the install still exposed the
 * pre-hatch props (WMDS `version` stays `0.1.0`). Forward through
 * `ComponentProps` so the Show-code `noData` label still ships at runtime.
 */
function ReachCartesianChart(
  props: ComponentProps<typeof Chart.Cartesian> & {
    noData: { label: string; ranges?: { start: Date; end: Date }[] };
  },
) {
  return <Chart.Cartesian {...(props as ComponentProps<typeof Chart.Cartesian>)} />;
}

/** Reach and follower counts are whole numbers: no label on a fractional tick. */
export function integerTickLabel(value: number): string {
  if (!Number.isInteger(value)) return "";
  return Math.abs(value) >= 10_000 ? compactCount(value) : value.toLocaleString("en-US");
}

function ReachChartBand({
  series,
  title,
  pendingDays,
  pendingNote,
  gapNote,
  coverageLabel,
  subtitle,
  seriesLabel,
  compare,
}: {
  compare: ReachChartCompare | null;
  series?: ReachPoint[] | null;
  title: string;
  pendingDays: readonly string[];
  pendingNote: string | null;
  gapNote: string | null;
  coverageLabel?: (title: string) => string;
  subtitle: string;
  seriesLabel: string;
}) {
  // Daily account reach only. Typical reach (the median lifetime reach of a post) is a different unit
  // from a day's account reach, so it is its own tile, never a line here; the legend lists what is drawn.
  const points = reachSeriesToChartPoints(series);
  // Compare on: each point also carries the previous period's same day (its date for the tooltip, its
  // value or null: a real gap or a day before the history breaks the dashed line, never 0).
  const previousByDate = new Map(
    (compare?.points ?? []).map((p) => [chartDayDate(p.day).getTime(), p] as const),
  );
  const data = compare
    ? points.map((point) => {
        const previous = previousByDate.get(point.date.getTime());
        return {
          ...point,
          previousDate: previous ? chartDayDate(previous.previousDay) : undefined,
          previous: previous?.previous ?? null,
        };
      })
    : points;
  const { config, seriesKeys } = reachChartConfig(compare, seriesLabel, gapNote);
  // Date ticks fit the well's width (WMDS's own can crowd: "Dec 7Dec 8" at 390px) and keep the last day.
  const well = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = well.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const pending = new Set(pendingDays.map((day) => chartDayDate(day).getTime()));
  const ranges = gapRanges(data, pending);
  const coverage = coverageLabel ? coverageLabel(title) : title;
  const base = pendingNote ? chartTodayPendingLabel(coverage, pendingNote) : coverage;
  const maxTicks = chartDateTickBudget(width);
  const xTickValues = maxTicks > 0 ? chartTickDates(data.map((p) => p.date), maxTicks) : undefined;

  if (data.length === 0) {
    return null;
  }

  return (
    <ReachChartCard slot="reach" title={title} subtitle={subtitle}>
      <div ref={well} className={PATTERN_CARD_WELL_CLASS}>
        <ReachCartesianChart
          data={data}
          config={config}
          seriesKeys={seriesKeys}
          // Small daily counts (0 to 2): WMDS picks fractional ticks and rounds their labels, so "1" and
          // "2" would repeat. Label whole numbers only; the in-between gridlines stay unlabelled.
          yTickFormat={integerTickLabel}
          periodKind="month"
          xTickValues={xTickValues}
          minHeight={PATTERN_REACH_CHART_MIN_HEIGHT}
          animate="none"
          // Real gaps (past the reporting delay) are hatched; pending days are empty, never hatched.
          noData={{ label: REACH_NO_DATA_LABEL, ranges }}
          aria-label={compare ? compare.ariaLabel(base) : base}
        />
        <ReachChartFooter config={config} seriesKeys={seriesKeys} compare={compare} pendingNote={pendingNote} gapNote={gapNote} />
      </div>
    </ReachChartCard>
  );
}

/**
 * Compare on: the current series (its `missingLabel` only when every null is pending) and the dashed
 * previous period. Off: the one series.
 */
function reachChartConfig(compare: ReachChartCompare | null, seriesLabel: string, gapNote: string | null) {
  // WMDS `missingLabel` is per series, not per point: it would call a real past gap (hatched, "No data")
  // "Not reported yet" too. Only when the range has no real gap does a null mean pending; otherwise the
  // row drops on empty days and the tooltip shows the previous value alone (reported to WMDS, 2026-12-18).
  const pendingOnlyNulls = !gapNote;
  const config = compare
    ? {
        reach: {
          label: seriesLabel,
          color: chartSeriesColor(0),
          ...(pendingOnlyNulls ? { missingLabel: CHART_NOT_REPORTED_YET } : {}),
        },
        previous: chartReferenceSeriesEntry(compare.label, { dateKey: "previousDate" }),
      }
    : chartSeriesConfigFromKeys([{ key: "reach", label: seriesLabel }]);
  const seriesKeys = compare ? ["reach", "previous"] : ["reach"];
  return { config, seriesKeys };
}

/** Rows under the plot: legend (compare on), the previous-period note, Gathering data, No data. */
function ReachChartFooter({
  config,
  seriesKeys,
  compare,
  pendingNote,
  gapNote,
}: {
  config: ReturnType<typeof reachChartConfig>["config"];
  seriesKeys: string[];
  compare: ReachChartCompare | null;
  pendingNote: string | null;
  gapNote: string | null;
}) {
  return (
    <>
      {/* One series: no legend, the title names it (Product Designer, 2026-12-14). Compare on: both. */}
      {compare ? <Chart.Legend config={config} keys={seriesKeys} /> : null}
      {compare?.note ? (
        <p data-chart-previous-start="" className="type-caption text-muted">
          {compare.note}
        </p>
      ) : null}
      {pendingNote ? (
        // Pending, not missing: no hatch, no zero; the line ends on the latest day with numbers.
        <p data-today-pending="" className="flex flex-wrap items-center gap-2 type-caption text-muted">
          <Badge status="active" dot size="sm">
            {TODAY_PENDING_LABEL}
          </Badge>
          <span>{pendingNote}</span>
        </p>
      ) : null}
      {gapNote ? (
        <p data-chart-gaps="" className="flex flex-wrap items-center gap-2 type-caption text-muted">
          {/* A status pill like Gathering data above it, so the two rows match when stacked. */}
          <Badge status="idle" size="sm">
            {REACH_NO_DATA_LABEL}
          </Badge>
          <span>{gapNote}</span>
        </p>
      ) : null}
    </>
  );
}
