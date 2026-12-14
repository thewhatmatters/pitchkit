"use client";

import { Lock } from "lucide-react";
import { OwnerChrome } from "@/components/owner-chrome";
import { NumbersRow, ShellSentence } from "@/components/shell/today-view";
import { WeekTable } from "@/components/shell/week-table";
import { SegmentedControl } from "@/components/wmds";
import {
  INSIGHTS_RANGE_EMPTY_SENTENCE,
  RANGE_CONTROL_LABEL,
  RANGE_CHART_TITLES,
  RANGE_LABELS,
  RANGE_SHORT_LABELS,
  STAT_ENGAGEMENT,
  STAT_FOLLOWERS,
  STAT_OF_PEOPLE_REACHED,
  STAT_TYPICAL_REACH,
  insightsMissingDaysSentence,
  insightsRangeSentence,
  statFollowersIn,
  statMedianOf,
  statReachFor,
  statVsBefore,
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
import { signed, type TodayNumber } from "@/lib/shell-today";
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
   * Phones: 44px items that hug their labels. The labels follow the space the control has (a container
   * query on its wrapper, not the viewport): full labels when the column is at least 26rem, else
   * 7d / 30d / 90d / 1y, with the full names kept as the accessible names.
   */
  phone?: boolean;
}) {
  const control = (
    <SegmentedControl
      aria-label={RANGE_CONTROL_LABEL}
      size={phone ? "lg" : "md"}
      value={value}
      className={phone ? undefined : className}
      onValueChange={(next) => {
        if (isInsightsRange(next)) onChange(next);
      }}
    >
      {INSIGHTS_RANGES.map((range) => (
        <SegmentedControl.Item key={range} value={range} start={rangeShowsProLock(range) ? <Lock aria-hidden /> : undefined}>
          {phone ? (
            <>
              <span className="@max-[26rem]:sr-only">{RANGE_LABELS[range]}</span>
              <span aria-hidden className="@min-[26rem]:hidden">
                {RANGE_SHORT_LABELS[range]}
              </span>
            </>
          ) : (
            RANGE_LABELS[range]
          )}
        </SegmentedControl.Item>
      ))}
    </SegmentedControl>
  );
  return phone ? <div className={`@container w-full min-w-0 ${className ?? ""}`}>{control}</div> : control;
}

function rangeNumbers(input: {
  range: InsightsRange;
  history: InsightsHistory;
  followers: number;
  typicalReach: number | null;
  engagementRate: number | null;
  insightsPostCount: number;
}): TodayNumber[] {
  const s = input.history.summaries[input.range];
  const days = RANGE_DAYS[input.range];
  return [
    {
      label: statReachFor(RANGE_LABELS[input.range]),
      value: s.reach != null ? compactCount(s.reach) : null,
      context: s.reachChangePercent != null ? statVsBefore(`${s.reachChangePercent > 0 ? "+" : ""}${s.reachChangePercent}%`, days) : null,
    },
    {
      label: STAT_TYPICAL_REACH,
      value: input.typicalReach != null ? compactCount(input.typicalReach) : null,
      context: input.insightsPostCount > 0 ? statMedianOf(input.insightsPostCount) : null,
    },
    {
      label: STAT_FOLLOWERS,
      value: formatCount(input.followers),
      context: s.followersChange != null ? statFollowersIn(signed(s.followersChange), days) : null,
    },
    {
      label: STAT_ENGAGEMENT,
      value: input.engagementRate != null ? formatEngagementRate(input.engagementRate) : null,
      context: input.engagementRate != null ? STAT_OF_PEOPLE_REACHED : null,
    },
  ];
}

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
}) {
  const { range, history } = props;
  const summary = history.summaries[range];
  // The chart never claims a period it doesn't show: the range when stored days cover it, else 30 days.
  const chart = chartSeriesForRange({ range, reachDaily: history.reachDaily, graphSeries: props.reachSeries });
  // Display only: every range is open (see rangeOpen); the lock is a label, nothing is hidden.
  const open = rangeOpen(range, props.plan);
  const sentence =
    summary.reach != null
      ? insightsRangeSentence(formatCount(summary.reach), RANGE_DAYS[range], summary.reachChangePercent)
      : summary.missingDays != null && summary.missingDays > 0
        ? insightsMissingDaysSentence(summary.missingDays, RANGE_DAYS[range])
        : INSIGHTS_RANGE_EMPTY_SENTENCE;
  return (
    <OwnerChrome
      user={props.user}
      posts={props.posts}
      onPostsChange={props.onPostsChange}
      engagementRate={props.engagementRate}
      typicalReach={props.typicalReach}
      typicalSaves={props.typicalSaves}
      reachSeries={chart.series}
      reachTitle={RANGE_CHART_TITLES[chart.covers]}
      hasInsights={props.hasInsights}
      audience={props.audience}
      gridReady={props.gridReady}
      retrieving={props.retrieving}
      top={
        <div className="col-span-full flex min-w-0 flex-col gap-6">
          <RangeControl phone value={range} onChange={props.onRangeChange} className="lg:hidden" />
          <div className="max-lg:hidden">
            <RangeControl value={range} onChange={props.onRangeChange} />
          </div>
          <ShellSentence>{sentence}</ShellSentence>
          <NumbersRow
            loading={props.retrieving}
            numbers={rangeNumbers({
              range,
              history,
              followers: props.user.followers,
              typicalReach: props.typicalReach,
              engagementRate: props.engagementRate,
              insightsPostCount: props.insightsPostCount,
            })}
          />
        </div>
      }
      bottom={open ? <WeekTable weeks={weeksForRange(history.weeks, range)} lockNote={rangeShowsProLock(range) ? "open" : "free"} /> : null}
    />
  );
}
