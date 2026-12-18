"use client";

import { useState, type ReactNode } from "react";
import { InsightsLoading } from "@/components/insights-loading";
import { ReachChart, type ReachChartCompare } from "@/components/reach-chart";
import { AgeGenderCard, BestDayLine, PostsWork, SpreadLine, TopCitiesCard, WhoSawCard } from "@/components/shell/insights-briefing";
import { freshReachFollowType, spreadLine } from "@/lib/spread-line";
import type { ReachFollowType } from "@/lib/reach-follow-type";
import { resolveOwnerAudience } from "@/lib/audience";
import { engagementBasisLine, percentChange, postsInWindow, signedPercent, signedPoints, typicalBasisLabel, windowStats, type TypicalBasisLabel } from "@/lib/insights-briefing";
import { insightsSentence } from "@/lib/insights-sentence";
import { NumbersRow } from "@/components/shell/today-view";
import { WeekTable } from "@/components/shell/week-table";
import { SegmentedControl, Skeleton, Switch } from "@/components/wmds";
import {
  INSIGHTS_META,
  RANGE_CONTROL_LABEL,
  RANGE_CHART_TITLES,
  RANGE_LABELS,
  RANGE_SHORT_LABELS,
  STAT_ENGAGEMENT,
  STAT_FOLLOWERS,
  STAT_OF_PEOPLE_REACHED,
  STAT_FOLLOWERS_UNDER_100,
  statDailyReachFor,
  statMedianOfLast,
  statMedianOfNewest,
  keepDatesTogether,
  STAT_TYPICAL_REACH,
  METRIC_FOLLOWERS_TITLES,
  NEW_FOLLOWERS_CHART_SUBTITLE,
  CHART_SERIES_NEW_FOLLOWERS,
  statNewFollowers,
  changeVsPrevious,
  shellRefreshed,
  statMedianOf,
  chartCompareLabel,
  compareSwitchLabel,
  previousPeriodLabel,
} from "@/lib/copy";
import { utcMonthDay, utcMonthDayYear, utcMonthYear } from "@/lib/date-format";
import { formatCount, formatEngagementRate } from "@/lib/engagement";
import {
  INSIGHTS_RANGES,
  RANGE_DAYS,
  isInsightsRange,
  rangeOpen,
  type InsightsRange,
} from "@/lib/insights-range";
import { excludeHiddenFromPublicKit, selectSixPosts, type KitAudience } from "@/lib/kit";
import { rangeReachFigure } from "@/lib/insights-reach";
import { compactCount } from "@/lib/kit-layout";
import type { ReachPoint } from "@/lib/reach-series";
import type { ClientUser, Media } from "@/lib/schema";
import type { TodayNumber } from "@/lib/shell-today";
import { chartSeriesForRange, previousPeriodSeries, seriesCoversRange, weeksForRange, type InsightsHistory } from "@/lib/week-rows";
import { chartCoverage, reachTileLine, reachTileParts } from "@/lib/insights-coverage";

/** 7 days, 30 days, 90 days and Year: all open to everyone (Randy, 2026-12-15: no lock, no Pro label until Pro exists). */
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
        <SegmentedControl.Item key={range} value={range}>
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

/**
 * Compare to previous period (WMDS Switch). Desktop: switch then label, beside the range picker
 * (Wonder "03 Insights" Desktop, Range Controls). Phones: one full-width 44px row under the range
 * picker, label left and switch right (`layout="settings"`).
 */
function CompareSwitch({
  range,
  checked,
  onChange,
  phone = false,
}: {
  range: InsightsRange;
  checked: boolean;
  onChange: (on: boolean) => void;
  phone?: boolean;
}) {
  return (
    <Switch
      data-compare-switch=""
      label={compareSwitchLabel(RANGE_LABELS[range])}
      layout={phone ? "settings" : "inline"}
      size="sm"
      checked={checked}
      onChange={(e) => onChange(e.currentTarget.checked)}
      className={phone ? "min-h-11" : "min-h-11 w-auto"}
    />
  );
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

/**
 * Under 100 followers Instagram sends no daily follower numbers and no audience: detected from the
 * data (a total under 100 and no stored daily follower value), never from a named account.
 */
export function followersUnder100(followers: number, history: InsightsHistory): boolean {
  return followers < 100 && !(history.followersDaily ?? []).some((p) => p.reach != null);
}

function rangeNumbers(input: {
  range: InsightsRange;
  history: InsightsHistory;
  followers: number;
  typicalReach: number | null;
  engagementRate: number | null;
  /** Posts behind the kit's typical (the fallback when the range has no post with reach). */
  kitTypicalPostCount: number;
  /** How the Typical reach tile names the kit's posts behind the fallback typical. */
  kitTypicalBasis: TypicalBasisLabel | null;
  /** Daily reach and Followers are tabs (the new-followers series covers the range, 100+ followers). */
  tabs: boolean;
  under100: boolean;
  window: ReturnType<typeof windowStats>;
  /** Instagram's today, for coverage dates. */
  today: string;
}): TodayNumber[] {
  // Order (Product Designer, Metric tabs 2026-12-18): Daily reach, Followers, Typical reach, Engagement rate.
  const s = input.history.summaries[input.range];
  const w = input.window;
  const figure = rangeReachFigure(s, input.range);
  // Typical reach and Engagement rate follow the range when it has posts with Insights; else the
  // kit's 30-day figures (no change line then: there is no previous period to compare).
  const typical = w.typicalReach ?? input.typicalReach;
  const rate = w.engagementRate ?? input.engagementRate;
  const typicalChange = w.typicalReach != null ? percentChange(w.typicalReach, w.previousTypicalReach) : null;
  const rateChange = w.engagementRate != null ? signedPoints(w.engagementRate, w.previousEngagementRate) : null;
  return [
    {
      tab: input.tabs ? "reach" : undefined,
      label: statDailyReachFor(RANGE_LABELS[input.range]),
      value: figure != null ? compactCount(figure.value) : null,
      // Like with like: two lines (the comparison, then the dates muted under it).
      ...(() => {
        const parts = reachTileParts(s, input.range, input.today);
        return parts
          ? { context: parts.change, detail: parts.dates, spoken: parts.spoken }
          : { context: (() => { const line = reachTileLine(s, input.range, input.today); return line ? keepDatesTogether(line) : null; })() };
      })(),
      info: figure?.kind === "sum" ? "dailyReach" : undefined,
    },
    {
      tab: input.tabs ? "followers" : undefined,
      label: STAT_FOLLOWERS,
      value: formatCount(input.followers),
      // The sum of daily new followers in the range (follows only): never shown as a net change.
      context: input.under100
        ? STAT_FOLLOWERS_UNDER_100
        : s.newFollowers != null
          ? statNewFollowers(formatCount(s.newFollowers))
          : null,
      // The info names the new-followers line only when the tile shows it.
      info: !input.under100 && s.newFollowers != null ? "followers" : "followersNoLine",
    },
    {
      label: STAT_TYPICAL_REACH,
      value: typical != null ? compactCount(typical) : null,
      context:
        typicalChange != null
          ? changeVsPrevious(signedPercent(typicalChange))
          : w.typicalReach != null
            ? statMedianOf(w.postCount)
            : input.kitTypicalBasis == null
              ? null
              : input.kitTypicalBasis.kind === "last"
                ? statMedianOfLast(input.kitTypicalBasis.posts)
                : statMedianOfNewest(input.kitTypicalBasis.posts, utcMonthYear(input.kitTypicalBasis.newest)),
      info: "typical",
    },
    {
      label: STAT_ENGAGEMENT,
      value: rate != null ? formatEngagementRate(rate) : null,
      context:
        rate == null
          ? null
          : rateChange != null
            ? changeVsPrevious(rateChange)
            : w.engagementRate == null && input.kitTypicalBasis != null
              ? engagementBasisLine(input.kitTypicalBasis)
              : STAT_OF_PEOPLE_REACHED,
    },
  ];
}

type ChartMetric = "reach" | "followers";

/** The chart under the metric tabs is their one panel. */
const METRIC_PANEL_ID = "insights-metric-panel";
const metricTabId = (metric: ChartMetric) => `insights-metric-tab-${metric}`;

export function InsightsView(props: {
  range: InsightsRange;
  onRangeChange: (range: InsightsRange) => void;
  /** Compare to previous period (session state held with the range). */
  compare: boolean;
  onCompareChange: (on: boolean) => void;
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
  plan: string | null;
  /** Instagram's own 28-day follower / non-follower reach counts (Who saw card, shares line). */
  reachFollowType?: ReachFollowType | null;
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
  // Metric tabs (Daily reach, Followers): only where Instagram sends daily new followers (100 followers
  // and up) and the stored series covers the range (Compare's rule). Otherwise every tile is plain, no
  // tablist, and the reach chart shows alone.
  const under100 = followersUnder100(props.user.followers, history);
  const followerTabs =
    !under100 &&
    followersChart.series.some((p) => p.reach != null) &&
    seriesCoversRange(followersChart.series, history.followersDaily ?? [], RANGE_DAYS[range]);
  const shownMetric: ChartMetric = metric === "followers" && followerTabs ? "followers" : "reach";
  const chart = shownMetric === "reach" ? reachChart : followersChart;
  // The previous period, day 1 against day 1. Only when the history covers all of it (a new account, a
  // history shorter than the range or starting inside the previous period: no switch, never disabled). Reach only: on New followers the switch is hidden and keeps its state.
  const previous = previousPeriodSeries({
    series: reachChart.series,
    days,
    reachDaily: history.reachDaily,
    graphSeries: props.reachSeries,
  });
  const showCompare = shownMetric === "reach" && previous != null;
  const compareChart: ReachChartCompare | null = (() => {
    if (!showCompare || !props.compare || !previous) return null;
    const date = range === "year" ? utcMonthDayYear : utcMonthDay;
    const label = previousPeriodLabel(RANGE_LABELS[range]);
    return {
      points: previous.points,
      label,
      ariaLabel: (base) =>
        chartCompareLabel({
          label: base.replace(/\.$/, ""),
          previousLabel: label,
          from: date(previous.from),
          to: date(previous.to),
          gapDays: previous.gapDays,
        }),
    };
  })();
  // Display only: every range is open (see rangeOpen); the lock is a label, nothing is hidden.
  const open = rangeOpen(range, props.plan);
  const inRange = postsInWindow(props.posts, days, now);
  const window = windowStats(props.posts, days, now);
  const typical = window.typicalReach ?? props.typicalReach;
  // The kit's typical is the median of its six posts with reach (selectSixPosts): count those.
  const kitShown = excludeHiddenFromPublicKit(props.posts);
  const kitSix = selectSixPosts(kitShown, now);
  const kitTypicalPosts = kitSix.filter((p) => p.reach != null && p.reach > 0);
  const kitTypicalPostCount = kitTypicalPosts.length;
  const kitTypicalBasis = typicalBasisLabel(kitTypicalPosts, kitShown, now);
  // Typical saves is the median of the same six posts' saves (typicalFromPosts): count those.
  const kitTypicalSavesPostCount = kitSix.filter((p) => p.saves != null && p.saves > 0).length;
  const figure = rangeReachFigure(summary, range);
  // One sentence: the range headline, then (muted) the post that clearly drove a rise it states.
  const sentence = insightsSentence({ summary, days, today: today.day, postsInRange: inRange });
  const pendingDays = shownMetric === "reach" ? today.reachPendingDays : today.followersPendingDays;
  const coverage = chartCoverage(chart.series, pendingDays, today.day);
  const mixes = resolveOwnerAudience(props.audience);
  // Instagram's 28-day split, only while it still covers the last 28 days (a failed poll keeps the old one).
  const followType = freshReachFollowType(props.reachFollowType ?? null, now);
  // The shares line: the last post's shares, then the 28-day non-follower share; two facts, or none.
  const spread = spreadLine({ posts: props.posts, reachFollowType: followType, now });
  const muted = props.offline ? "opacity-60" : "";

  if (!props.gridReady) return <InsightsLoading />;

  return (
    <div className="flex min-w-0 flex-col gap-8 max-lg:gap-6">
      {/* 16px from the picker row to the sentence (Product Designer, 2026-12-14). */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-col lg:hidden">
          <RangeControl phone value={range} onChange={props.onRangeChange} />
          {showCompare ? <CompareSwitch phone range={range} checked={props.compare} onChange={props.onCompareChange} /> : null}
        </div>
        <div className="max-lg:hidden">
          <InsightsMeta refreshed={props.refreshed ?? null}>
            <div className="flex items-center gap-4">
              {showCompare ? <CompareSwitch range={range} checked={props.compare} onChange={props.onCompareChange} /> : null}
              <RangeControl value={range} onChange={props.onRangeChange} />
            </div>
          </InsightsMeta>
        </div>
      {/* The sentence follows the tiles: while they show their loading state (Refresh), it does too, so
          it never states a number the page isn't showing. The text keeps its place (invisible), so
          nothing below moves when it returns. */}
      <div className="relative min-w-0" aria-busy={props.retrieving || undefined}>
        <p
          data-insights-sentence=""
          className={`type-display-3 font-normal text-pretty text-fg [--font-display-weight:400] [overflow-wrap:anywhere] ${props.retrieving ? "invisible" : ""}`}
        >
          {sentence.lead}
          {sentence.rest ? <span className="text-muted"> {sentence.rest}</span> : null}
        </p>
        {props.retrieving ? (
          // One bar per text line (line box ≈ 0.8em bar + 0.4em gap); the box clips to the sentence's own
          // height, so the bar count follows the line count at every width.
          <div data-insights-sentence-loading="" aria-hidden className="type-display-3 absolute inset-0 flex flex-col gap-[0.4em] overflow-hidden pt-[0.2em]">
            {[100, 100, 100, 100, 100, 60].map((w, i) => (
              <Skeleton key={i} width={`${w}%`} height="0.8em" radius="element" index={i} />
            ))}
          </div>
        ) : null}
      </div>
      {spread ? <SpreadLine text={spread} muted={props.offline || props.retrieving} /> : null}
      </div>
      <div className={muted}>
        <NumbersRow
          loading={props.retrieving}
          tabs={followerTabs ? { value: shownMetric, onChange: setMetric, panelId: METRIC_PANEL_ID } : null}
          numbers={rangeNumbers({
            range,
            history,
            followers: props.user.followers,
            typicalReach: props.typicalReach,
            engagementRate: props.engagementRate,
            kitTypicalPostCount,
            kitTypicalBasis,
            tabs: followerTabs,
            under100,
            window,
            today: today.day,
          })}
        />
      </div>
      {/* With tabs the chart is their panel (WMDS Stat.Tab `panelId`); without, a plain block. */}
      <div
        className={`flex min-w-0 flex-col gap-3 ${muted}`}
        {...(followerTabs
          ? { id: METRIC_PANEL_ID, role: "tabpanel", "aria-labelledby": metricTabId(shownMetric) }
          : {})}
      >
        <ReachChart
          series={chart.series}
          hasInsights={props.hasInsights}
          retrieving={props.retrieving}
          title={(shownMetric === "reach" ? RANGE_CHART_TITLES : METRIC_FOLLOWERS_TITLES)[chart.covers]}
          pendingDays={pendingDays}
          pendingNote={coverage.pendingNote}
          gapNote={coverage.gapNote}
          coverageLabel={coverage.label}
          plotStoredDays
          compare={compareChart}
          {...(shownMetric === "followers"
            ? { subtitle: NEW_FOLLOWERS_CHART_SUBTITLE, seriesLabel: CHART_SERIES_NEW_FOLLOWERS }
            : {})}
        />
        {shownMetric === "reach" ? (
          <BestDayLine series={chart.series} posts={props.posts} typicalReach={props.typicalReach} typicalPosts={kitTypicalPostCount} />
        ) : null}
      </div>
      <div className={`flex min-w-0 flex-col gap-8 max-lg:gap-6 min-[1280px]:flex-row ${muted}`}>
        <WhoSawCard split={followType} />
        <TopCitiesCard city={mixes.city} country={mixes.country} under100={under100} />
        <AgeGenderCard age={mixes.age} gender={mixes.gender} under100={under100} />
      </div>
      <div className={muted}>
        <PostsWork
          posts={inRange}
          typicalReach={{ value: typical, posts: window.typicalReach != null ? window.postCount : kitTypicalPostCount }}
          typicalSaves={{ value: props.typicalSaves, posts: kitTypicalSavesPostCount }}
        />
      </div>
      {open ? <WeekTable weeks={weeksForRange(history.weeks, range)} today={today} showFollowers={!under100} /> : null}
    </div>
  );
}
