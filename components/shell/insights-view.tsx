"use client";

import { Lock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { InsightsLoading } from "@/components/insights-loading";
import { ReachChart } from "@/components/reach-chart";
import { AgeGenderCard, BestDayLine, PostsWork, TopCitiesCard, WhoSawCard } from "@/components/shell/insights-briefing";
import { resolveOwnerAudience } from "@/lib/audience";
import { jumpDriver, percentChange, postsInWindow, signedPercent, signedPoints, windowStats } from "@/lib/insights-briefing";
import { NumbersRow, ShellSentence } from "@/components/shell/today-view";
import { WeekTable } from "@/components/shell/week-table";
import { SegmentedControl } from "@/components/wmds";
import {
  INSIGHTS_META,
  INSIGHTS_RANGE_EMPTY_SENTENCE,
  RANGE_CONTROL_LABEL,
  RANGE_CHART_TITLES,
  RANGE_LABELS,
  RANGE_PRO_SUFFIX,
  RANGE_SHORT_LABELS,
  STAT_ENGAGEMENT,
  STAT_FOLLOWERS,
  STAT_OF_PEOPLE_REACHED,
  STAT_TYPICAL_REACH,
  METRIC_FOLLOWERS,
  METRIC_FOLLOWERS_TITLES,
  NEW_FOLLOWERS_CHART_SUBTITLE,
  CHART_SERIES_NEW_FOLLOWERS,
  statNewFollowers,
  METRIC_PICKER_LABEL,
  METRIC_REACH,
  briefingOneReel,
  changeVsPrevious,
  insightsMissingDaysSentence,
  insightsRangeSentence,
  shellRefreshed,
  statMedianOf,
  statReachFor,
} from "@/lib/copy";
import { formatCount, formatEngagementRate } from "@/lib/engagement";
import {
  INSIGHTS_RANGES,
  RANGE_DAYS,
  isInsightsRange,
  rangeOpen,
  rangeShowsProLock,
  type InsightsRange,
} from "@/lib/insights-range";
import type { KitAudience } from "@/lib/kit";
import { compactCount } from "@/lib/kit-layout";
import type { ReachPoint } from "@/lib/reach-series";
import type { ClientUser, Media } from "@/lib/schema";
import type { TodayNumber } from "@/lib/shell-today";
import { chartSeriesForRange, weeksForRange, type InsightsHistory } from "@/lib/week-rows";

/** 7 / 30 days free; 90 days and Year with a lock icon (display only). */
export function RangeControl({
  value,
  onChange,
  className,
  phone = false,
}: {
  value: InsightsRange;
  onChange: (r: InsightsRange) => void;
  className?: string;
  /**
   * Phones: items hug their labels. The labels follow the space the control has (a container query on
   * its wrapper, not the viewport): full labels when the column is at least 26rem, else
   * 7d / 30d / 90d / 1y, with the full names kept as the accessible names.
   */
  phone?: boolean;
}) {
  const locked = rangeShowsProLock;
  // `sm` at every width (Product Designer, 2026-12-14): 28px, 12px type and icons, secondary to the
  // 44px nav pill. WMDS gives each item a 44px touch target on coarse pointers (`pointer-coarse` ::after).
  const control = (
    <SegmentedControl
      aria-label={RANGE_CONTROL_LABEL}
      size="sm"
      value={value}
      className={phone ? undefined : className}
      onValueChange={(next) => {
        if (isInsightsRange(next)) onChange(next);
      }}
    >
      {INSIGHTS_RANGES.map((range) => (
        <SegmentedControl.Item
          key={range}
          value={range}
          start={rangeShowsProLock(range) ? <Lock aria-hidden /> : undefined}
        >
          {/* The lock is an icon only, so a locked radio is named "90 days, Pro" (as the tab is
              "Pitches, Pro"): the visible label is hidden from the name and one hidden text carries it. */}
          {phone ? (
            <>
              <span aria-hidden={locked(range) || undefined} className="@max-[26rem]:sr-only">
                {RANGE_LABELS[range]}
              </span>
              <span aria-hidden className="@min-[26rem]:hidden">
                {RANGE_SHORT_LABELS[range]}
              </span>
            </>
          ) : (
            <span aria-hidden={locked(range) || undefined}>{RANGE_LABELS[range]}</span>
          )}
          {locked(range) ? <span className="sr-only">{`${RANGE_LABELS[range]}${RANGE_PRO_SUFFIX}`}</span> : null}

        </SegmentedControl.Item>
      ))}
    </SegmentedControl>
  );
  return phone ? <div className={`@container w-full min-w-0 ${className ?? ""}`}>{control}</div> : control;
}

/** Desktop meta row: the mono muted line (as on the Kit page) at the start, the range picker at the end. */
function InsightsMeta({ refreshed, children }: { refreshed: string | null; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <p className="type-eyebrow text-muted">{[INSIGHTS_META, refreshed ? shellRefreshed(refreshed) : null].filter(Boolean).join(" · ")}</p>
      {children}
    </div>
  );
}

function rangeNumbers(input: {
  range: InsightsRange;
  history: InsightsHistory;
  followers: number;
  typicalReach: number | null;
  engagementRate: number | null;
  insightsPostCount: number;
  window: ReturnType<typeof windowStats>;
}): TodayNumber[] {
  const s = input.history.summaries[input.range];
  const w = input.window;
  // Typical reach and Engagement rate follow the range when it has posts with Insights; else the
  // kit's 30-day figures (no change line then: there is no previous period to compare).
  const typical = w.typicalReach ?? input.typicalReach;
  const rate = w.engagementRate ?? input.engagementRate;
  const typicalChange = w.typicalReach != null ? percentChange(w.typicalReach, w.previousTypicalReach) : null;
  const rateChange = w.engagementRate != null ? signedPoints(w.engagementRate, w.previousEngagementRate) : null;
  return [
    {
      label: statReachFor(RANGE_LABELS[input.range]),
      value: s.reach != null ? compactCount(s.reach) : null,
      context: s.reachChangePercent != null ? changeVsPrevious(signedPercent(s.reachChangePercent)) : null,
    },
    {
      label: STAT_TYPICAL_REACH,
      value: typical != null ? compactCount(typical) : null,
      context:
        typicalChange != null
          ? changeVsPrevious(signedPercent(typicalChange))
          : w.typicalReach != null
            ? statMedianOf(w.postCount)
            : input.insightsPostCount > 0
              ? statMedianOf(input.insightsPostCount)
              : null,
    },
    {
      label: STAT_FOLLOWERS,
      value: formatCount(input.followers),
      // The sum of daily new followers in the range (follows only): never shown as a net change.
      context: s.newFollowers != null ? statNewFollowers(formatCount(s.newFollowers)) : null,
    },
    {
      label: STAT_ENGAGEMENT,
      value: rate != null ? formatEngagementRate(rate) : null,
      context: rate != null ? (rateChange != null ? changeVsPrevious(rateChange) : STAT_OF_PEOPLE_REACHED) : null,
    },
  ];
}

type ChartMetric = "reach" | "followers";

export function InsightsView(props: {
  range: InsightsRange;
  onRangeChange: (range: InsightsRange) => void;
  history: InsightsHistory;
  user: ClientUser;
  posts: Media[];
  onPostsChange: (posts: Media[] | ((current: Media[]) => Media[])) => void;
  engagementRate: number | null;
  typicalReach: number | null;
  typicalSaves: number | null;
  reachSeries?: ReachPoint[] | null;
  hasInsights: boolean;
  audience?: KitAudience | null;
  gridReady: boolean;
  retrieving: boolean;
  insightsPostCount: number;
  plan: string | null;
  nonFollowerReachPercent?: number | null;
  offline?: boolean;
  now: Date;
  /** "N min ago" / day of the latest refresh, for the meta row. */
  refreshed?: string | null;
}) {
  const { range, history, now } = props;
  const [metric, setMetric] = useState<ChartMetric>("reach");
  const summary = history.summaries[range];
  const days = RANGE_DAYS[range];
  // The chart never claims a period it doesn't show: the range when stored days cover it, else 30 days.
  // Today without a stored value is pending: left out of the series (never a gap), said under the chart.
  const today = history.today;
  const reachChart = chartSeriesForRange({ range, reachDaily: history.reachDaily, graphSeries: props.reachSeries, today: today.day });
  const followersChart = chartSeriesForRange({ range, reachDaily: history.followersDaily ?? [], graphSeries: null, today: today.day });
  // The picker offers only metrics with a daily series (Reach always; Followers when days are stored).
  const hasFollowers = followersChart.series.some((p) => p.reach != null);
  const shownMetric: ChartMetric = metric === "followers" && hasFollowers ? "followers" : "reach";
  const chart = shownMetric === "reach" ? reachChart : followersChart;
  // Display only: every range is open (see rangeOpen); the lock is a label, nothing is hidden.
  const open = rangeOpen(range, props.plan);
  const inRange = postsInWindow(props.posts, days, now);
  const window = windowStats(props.posts, days, now);
  const typical = window.typicalReach ?? props.typicalReach;
  const driver = jumpDriver(inRange, typical, summary.reachChangePercent);
  const sentence =
    summary.reach != null
      ? insightsRangeSentence(formatCount(summary.reach), days, summary.reachChangePercent)
      : summary.missingDays != null && summary.missingDays > 0
        ? insightsMissingDaysSentence(summary.missingDays, days)
        : INSIGHTS_RANGE_EMPTY_SENTENCE;
  const mixes = resolveOwnerAudience(props.audience);
  const muted = props.offline ? "opacity-60" : "";

  if (!props.gridReady) return <InsightsLoading />;

  return (
    <div className="flex min-w-0 flex-col gap-8 max-lg:gap-6">
      {/* 16px from the picker row to the sentence (Product Designer, 2026-12-14). */}
      <div className="flex min-w-0 flex-col gap-4">
        <RangeControl phone value={range} onChange={props.onRangeChange} className="lg:hidden" />
        <div className="max-lg:hidden">
          <InsightsMeta refreshed={props.refreshed ?? null}>
            <RangeControl value={range} onChange={props.onRangeChange} />
          </InsightsMeta>
        </div>
      <div className="flex flex-col gap-2">
        <ShellSentence>{sentence}</ShellSentence>
        {driver ? <p className="type-lead max-w-3xl text-muted [overflow-wrap:anywhere]">{briefingOneReel(driver.kind, driver.caption)}</p> : null}
      </div>
      </div>
      <div className={muted}>
        <NumbersRow
          loading={props.retrieving}
          numbers={rangeNumbers({
            range,
            history,
            followers: props.user.followers,
            typicalReach: props.typicalReach,
            engagementRate: props.engagementRate,
            insightsPostCount: props.insightsPostCount,
            window,
          })}
        />
      </div>
      <div className={`flex min-w-0 flex-col gap-3 ${muted}`}>
        {hasFollowers ? (
        <SegmentedControl
          aria-label={METRIC_PICKER_LABEL}
          size="md"
          value={shownMetric}
          className="w-fit"
          onValueChange={(v) => {
            if (v === "reach" || v === "followers") setMetric(v);
          }}
        >
          <SegmentedControl.Item value="reach">{METRIC_REACH}</SegmentedControl.Item>
          <SegmentedControl.Item value="followers">{METRIC_FOLLOWERS}</SegmentedControl.Item>
        </SegmentedControl>
        ) : null}
        <ReachChart
          series={chart.series}
          typicalReach={shownMetric === "reach" ? props.typicalReach : null}
          hasInsights={props.hasInsights}
          retrieving={props.retrieving}
          title={(shownMetric === "reach" ? RANGE_CHART_TITLES : METRIC_FOLLOWERS_TITLES)[chart.covers]}
          todayPending={shownMetric === "reach" ? today.reachPending : today.followersPending}
          {...(shownMetric === "followers"
            ? { subtitle: NEW_FOLLOWERS_CHART_SUBTITLE, seriesLabel: CHART_SERIES_NEW_FOLLOWERS }
            : {})}
        />
        {shownMetric === "reach" ? <BestDayLine series={chart.series} posts={props.posts} typicalReach={props.typicalReach} /> : null}
      </div>
      <div className={`flex min-w-0 flex-col gap-8 max-lg:gap-6 min-[1280px]:flex-row ${muted}`}>
        <WhoSawCard percent={props.nonFollowerReachPercent ?? null} reach={history.summaries["30d"].reach} />
        <TopCitiesCard city={mixes.city} country={mixes.country} />
        <AgeGenderCard age={mixes.age} gender={mixes.gender} />
      </div>
      <div className={muted}>
        <PostsWork posts={inRange} typicalReach={typical} typicalSaves={props.typicalSaves} />
      </div>
      {open ? <WeekTable weeks={weeksForRange(history.weeks, range)} lockNote={rangeShowsProLock(range) ? "open" : "free"} today={today} /> : null}
    </div>
  );
}
