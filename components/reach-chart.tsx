"use client";

import type { ComponentProps, CSSProperties, ReactNode } from "react";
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
  chartSeriesConfigFromKeys,
} from "@/components/wmds";
import {
  REACH_INSUFFICIENT_BODY,
  REACH_INSUFFICIENT_TITLE,
  REACH_NO_DATA_LABEL,
  TODAY_PENDING_CAPTION,
  TODAY_PENDING_LABEL,
  chartTodayPendingLabel,
} from "@/lib/copy";
import {
  hasTypicalReachReference,
  reachChartSurface,
  reachGapRanges,
  reachSeriesToChartPoints,
  shouldShowReachChart,
  type ReachPoint,
} from "@/lib/reach-series";

type ReachChartProps = {
  series?: ReachPoint[] | null;
  typicalReach?: number | null;
  hasInsights?: boolean;
  retrieving?: boolean;
  /** Card title: the period the series covers (Shell C passes the range's, e.g. "Reach, last 90 days"). */
  title?: string;
  /**
   * Today (UTC) has no stored value yet. The series already leaves today out (never a gap, never a
   * zero); this adds the "Gathering data" line under the plot and to the chart's accessible name.
   * WMDS Chart.Cartesian has no pending-point mark yet, so the caption is the fallback.
   */
  todayPending?: boolean;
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
  typicalReach = null,
  hasInsights = false,
  retrieving = false,
  title = "Reach over 30 days",
  todayPending = false,
}: ReachChartProps) {
  const surface = reachChartSurface(series, hasInsights);

  if (surface === "omit") {
    return null;
  }

  if (retrieving) {
    return (
      <ReachChartCard slot="retrieving" title={title} label={`Retrieving ${title.toLowerCase()}`}>
        <div className={PATTERN_CARD_WELL_CLASS}>
          <Chart.Loading
            label={`Retrieving ${title.toLowerCase()}`}
            minHeight={PATTERN_REACH_CHART_MIN_HEIGHT}
          />
        </div>
      </ReachChartCard>
    );
  }

  if (surface === "empty") {
    return (
      <ReachChartCard slot="empty" title={title}>
        <div
          className={PATTERN_REACH_EMPTY_WELL_CLASS}
          style={{ minHeight: PATTERN_REACH_CHART_MIN_HEIGHT } satisfies CSSProperties}
        >
          <div className={PATTERN_REACH_EMPTY_COPY_CLASS}>
            <Badge variant="neutral" emphasis="muted">{REACH_NO_DATA_LABEL}</Badge>
            <h3 className={PATTERN_EMPTY_TITLE_CLASS}>{REACH_INSUFFICIENT_TITLE}</h3>
            <p className={PATTERN_EMPTY_BODY_CLASS}>{REACH_INSUFFICIENT_BODY}</p>
          </div>
        </div>
      </ReachChartCard>
    );
  }

  if (!shouldShowReachChart(series)) {
    return null;
  }

  return <ReachChartBand series={series} typicalReach={typicalReach} title={title} todayPending={todayPending} />;
}

function ReachChartCard({
  slot,
  title,
  label,
  children,
}: {
  slot: "retrieving" | "empty" | "reach";
  title: string;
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
              Typical performance with unusual spikes left visible.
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

function ReachChartBand({
  series,
  typicalReach,
  title,
  todayPending,
}: {
  series?: ReachPoint[] | null;
  typicalReach?: number | null;
  title: string;
  todayPending: boolean;
}) {
  const showTypical = hasTypicalReachReference(typicalReach);
  const data = reachSeriesToChartPoints(series, typicalReach);
  const config = chartSeriesConfigFromKeys(
    showTypical
      ? [
          { key: "typical", label: "Typical reach" },
          { key: "reach", label: "Daily reach" },
        ]
      : [{ key: "reach", label: "Daily reach" }],
  );

  if (data.length === 0) {
    return null;
  }

  return (
    <ReachChartCard slot="reach" title={title}>
      <div className={PATTERN_CARD_WELL_CLASS}>
        <ReachCartesianChart
          data={data}
          config={config}
          // Typical reach is drawn as its reference line (Product Designer: it stays while this is a
          // line chart); the "No data" bands still come from daily reach alone.
          seriesKeys={showTypical ? ["typical", "reach"] : ["reach"]}
          periodKind="month"
          minHeight={PATTERN_REACH_CHART_MIN_HEIGHT}
          animate="none"
          noData={showTypical ? { label: REACH_NO_DATA_LABEL, ranges: reachGapRanges(data) } : { label: REACH_NO_DATA_LABEL }}
          aria-label={todayPending ? chartTodayPendingLabel(title) : title}
        />
        <Chart.Legend config={config} />
        {todayPending ? (
          // Today is pending, not missing: no hatch, no zero; the line ends on the latest stored day.
          <p data-today-pending="" className="flex flex-wrap items-center gap-2 type-caption text-muted">
            <Badge status="active" dot size="sm">
              {TODAY_PENDING_LABEL}
            </Badge>
            <span>{TODAY_PENDING_CAPTION}</span>
          </p>
        ) : null}
      </div>
    </ReachChartCard>
  );
}
