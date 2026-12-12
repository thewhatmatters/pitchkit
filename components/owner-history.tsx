"use client";

import type { ComponentProps, CSSProperties } from "react";
import {
  PATTERN_CARD_WELL_CLASS,
  PATTERN_EMPTY_BODY_CLASS,
  PATTERN_EMPTY_TITLE_CLASS,
  PATTERN_HEADER_COPY_CLASS,
  PATTERN_HEADER_SECTION_CLASS,
  PATTERN_REACH_CHART_MIN_HEIGHT,
  PATTERN_REACH_EMPTY_COPY_CLASS,
  PATTERN_REACH_EMPTY_WELL_CLASS,
  PATTERN_SUPPORTING_CLASS,
} from "@/components/pattern-tokens";
import {
  Badge,
  Card,
  Chart,
  PageHeader,
  cardSubtitleClasses,
  cardTitleClasses,
  chartSeriesConfigFromKeys,
} from "@/components/wmds";
import { formatCount, formatEngagementRate } from "@/lib/engagement";
import {
  followersChange,
  formatDayRange,
  formatMonthRange,
  type HistoryMonthRow,
  type OwnerHistory,
} from "@/lib/owner-history";

const NO_DATA = "No data";
const DASH = "—";

function count(value: number | null): string {
  return value == null ? DASH : formatCount(value);
}

/** Same `noData` forwarding as ReachChart (pinned WMDS types lag the runtime prop). */
function HistoryCartesianChart(
  props: ComponentProps<typeof Chart.Cartesian> & { noData: { label: string } },
) {
  return <Chart.Cartesian {...(props as ComponentProps<typeof Chart.Cartesian>)} />;
}

function EmptyWell({ title, body }: { title: string; body: string }) {
  return (
    <div
      className={PATTERN_REACH_EMPTY_WELL_CLASS}
      style={{ minHeight: PATTERN_REACH_CHART_MIN_HEIGHT } satisfies CSSProperties}
    >
      <div className={PATTERN_REACH_EMPTY_COPY_CLASS}>
        <Badge variant="neutral" emphasis="muted">{NO_DATA}</Badge>
        <h3 className={PATTERN_EMPTY_TITLE_CLASS}>{title}</h3>
        <p className={PATTERN_EMPTY_BODY_CLASS}>{body}</p>
      </div>
    </div>
  );
}

function FollowersCard({ history }: { history: OwnerHistory }) {
  const data = history.followers.map((point) => ({
    date: new Date(`${point.day}T00:00:00.000Z`),
    followers: point.followers,
  }));
  const config = chartSeriesConfigFromKeys([{ key: "followers", label: "Followers" }]);
  const first = history.followers[0]?.day;
  const last = history.followers[history.followers.length - 1]?.day;
  const change = followersChange(history.followers);
  return (
    <Card variant="outlined" shape="rounded" bodyTerminal className="col-span-full min-w-0" data-history="followers">
      <Card.Header
        start={
          <>
            <h2 className={cardTitleClasses}>Followers over time</h2>
            {change ? (
              <p className="type-body text-fg tabular-nums" data-history="followers-change">
                {formatCount(change.first)} → {formatCount(change.last)} (
                {change.delta >= 0 ? "+" : "−"}
                {formatCount(Math.abs(change.delta))})
              </p>
            ) : null}
            <p className={cardSubtitleClasses}>
              {first && last
                ? `${formatDayRange(first, last)}. From Instagram, saved daily. Gaps are days we have no data for.`
                : "Saved daily from Instagram once your history starts."}
            </p>
          </>
        }
        end={null}
      />
      <Card.Body>
        {data.length >= 2 ? (
          <div className={PATTERN_CARD_WELL_CLASS}>
            <HistoryCartesianChart
              data={data}
              config={config}
              seriesKeys={["followers"]}
              periodKind="month"
              minHeight={PATTERN_REACH_CHART_MIN_HEIGHT}
              animate="none"
              noData={{ label: NO_DATA }}
              aria-label="Followers over time"
            />
          </div>
        ) : (
          <EmptyWell
            title="No follower history yet"
            body="Pitchkit saves your follower count every day after you connect Instagram."
          />
        )}
      </Card.Body>
    </Card>
  );
}

function MonthRow({ row }: { row: HistoryMonthRow }) {
  return (
    <tr className="border-t border-border align-top" data-month={row.month}>
      <th scope="row" className="py-2 pr-4 text-left font-normal">
        <span className="flex flex-col gap-1">
          <span className="flex items-center gap-2">
            {row.label}
            {row.partial ? (
              <Badge variant="neutral" emphasis="muted">
                Partial
              </Badge>
            ) : null}
          </span>
          <span className="text-muted whitespace-nowrap">{formatMonthRange(row.from, row.to)}</span>
          {row.partial ? (
            <span className="text-muted whitespace-nowrap">
              {row.daysWithData} of {row.daysInMonth} days
            </span>
          ) : null}
        </span>
      </th>
      <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">
        {row.followersStart == null && row.followersEnd == null
          ? DASH
          : `${count(row.followersStart)} → ${count(row.followersEnd)}`}
      </td>
      <td className="py-2 pr-4 text-right tabular-nums">{count(row.reachTotal)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{row.posts}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{count(row.medianReachReel)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{count(row.medianReachFeed)}</td>
      <td className="py-2 pr-4 text-right tabular-nums">{count(row.medianReachCarousel)}</td>
      <td className="py-2 text-right tabular-nums">
        {row.engagementRate == null ? DASH : formatEngagementRate(row.engagementRate)}
      </td>
    </tr>
  );
}

function followersRange(row: HistoryMonthRow): string {
  return row.followersStart == null && row.followersEnd == null
    ? DASH
    : `${count(row.followersStart)} → ${count(row.followersEnd)}`;
}

/** Phones: one stacked block per month instead of a sideways-scrolling table. */
function MonthBlock({ row }: { row: HistoryMonthRow }) {
  const items: [string, string][] = [
    ["Followers", followersRange(row)],
    ["Reach", count(row.reachTotal)],
    ["Posts", String(row.posts)],
    ["Median Reel reach", count(row.medianReachReel)],
    ["Median post reach", count(row.medianReachFeed)],
    ["Median carousel reach", count(row.medianReachCarousel)],
    ["Engagement rate", row.engagementRate == null ? DASH : formatEngagementRate(row.engagementRate)],
  ];
  return (
    <li className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0" data-month={row.month}>
      <span className="flex flex-wrap items-center gap-2">
        <span className="type-body text-fg">{row.label}</span>
        {row.partial ? (
          <Badge variant="neutral" emphasis="muted">
            Partial
          </Badge>
        ) : null}
      </span>
      <span className="type-body text-muted">
        {formatMonthRange(row.from, row.to)}
        {row.partial ? ` · ${row.daysWithData} of ${row.daysInMonth} days` : ""}
      </span>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 type-body">
        {items.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right tabular-nums text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

function MonthsCard({ months }: { months: HistoryMonthRow[] }) {
  return (
    <Card variant="outlined" shape="rounded" bodyTerminal className="col-span-full min-w-0" data-history="months">
      <Card.Header
        start={
          <>
            <h2 className={cardTitleClasses}>Monthly history</h2>
            <p className={cardSubtitleClasses}>
              Closed on the 3rd of the next month. Partial months are missing days or are your first month; we never fill gaps.
            </p>
          </>
        }
        end={null}
      />
      <Card.Body>
        {months.length === 0 ? (
          <EmptyWell
            title="No closed months yet"
            body="Your first month closes on the 3rd of next month."
          />
        ) : (
          <>
          <ul className="flex flex-col px-3 pb-3 md:hidden" aria-label="Monthly Instagram history">
            {months.map((row) => (
              <MonthBlock key={row.month} row={row} />
            ))}
          </ul>
          <div className="hidden overflow-x-auto p-3 md:block">
            <table className="w-full min-w-[720px] type-body">
              <caption className="sr-only">Monthly Instagram history</caption>
              <thead>
                <tr className="text-muted">
                  <th scope="col" className="pb-2 pr-4 text-left font-normal">Month</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Followers</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Reach</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Posts</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Median Reel reach</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Median post reach</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Median carousel reach</th>
                  <th scope="col" className="pb-2 text-right font-normal">Engagement rate</th>
                </tr>
              </thead>
              <tbody>
                {months.map((row) => (
                  <MonthRow key={row.month} row={row} />
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card.Body>
    </Card>
  );
}

/** Owner History tab: only what account_daily / account_monthly hold. */
export function OwnerHistoryView({ history }: { history: OwnerHistory }) {
  return (
    <>
      <section className={PATTERN_HEADER_SECTION_CLASS}>
        <PageHeader variant="page" as="h1" title="History" />
        <div className={PATTERN_HEADER_COPY_CLASS}>
          <p className={PATTERN_SUPPORTING_CLASS}>
            {history.dailyRange
              ? `Saved from Instagram, ${formatDayRange(history.dailyRange.from, history.dailyRange.to)}. Only you see this.`
              : "Saved from Instagram every day after you connect. Only you see this."}
          </p>
        </div>
      </section>
      <FollowersCard history={history} />
      <MonthsCard months={history.months} />
    </>
  );
}
