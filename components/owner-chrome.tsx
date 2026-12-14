"use client";

import { useState, type ReactNode } from "react";
import { AudienceFit } from "@/components/audience-fit";
import { InsightsLoading } from "@/components/insights-loading";
import {
  PATTERN_DASHBOARD_GRID_CLASS,
  PATTERN_HEADER_COPY_CLASS,
  PATTERN_HEADER_SECTION_CLASS,
  PATTERN_METRICS_STACK_CLASS,
  PATTERN_SUPPORTING_CLASS,
} from "@/components/pattern-tokens";
import { Button, PageHeader } from "@/components/wmds";
import { InsightsStats } from "@/components/insights-stats";
import { ProofPosts } from "@/components/proof-posts";
import { ReachChart } from "@/components/reach-chart";
import { resolveOwnerAudience } from "@/lib/audience";
import { zonedMonthDayTime } from "@/lib/date-format";
import { useOwnerZone } from "@/components/use-owner-zone";
import { INSIGHTS_PRIVATE } from "@/lib/copy";
import { inventoryLastUpdated } from "@/lib/inventory";
import type { KitAudience } from "@/lib/kit";
import type { ReachPoint } from "@/lib/reach-series";
import type { ClientUser, Media } from "@/lib/schema";

type OwnerChromeProps = {
  user: ClientUser;
  posts: Media[];
  onPostsChange?: (posts: Media[] | ((current: Media[]) => Media[])) => void;
  engagementRate: number | null;
  typicalReach: number | null;
  typicalSaves: number | null;
  reachSeries?: ReachPoint[] | null;
  hasInsights: boolean;
  audience?: KitAudience | null;
  gridReady: boolean;
  retrieving?: boolean;
  /**
   * Shell C Insights tab: replaces the page header and the four Stats (the tab owns its H1, the
   * range sentence and the range numbers); `bottom` follows the posts (the week table).
   */
  top?: ReactNode;
  bottom?: ReactNode;
  /** Shell C: the reach chart's title for the series it is given (it follows the range). */
  reachTitle?: string;
};

function formatRefreshedAt(iso: string | null, timeZone: string | undefined): string | null {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  // Fixed parts, not toLocaleString: WebKit and V8 join date and time differently ("," vs " at").
  return zonedMonthDayTime(date, timeZone);
}

export function OwnerChrome({
  user,
  posts,
  onPostsChange,
  engagementRate,
  typicalReach,
  typicalSaves,
  reachSeries,
  hasInsights,
  audience,
  gridReady,
  retrieving: retrievingProp = false,
  top,
  bottom,
  reachTitle,
}: OwnerChromeProps) {
  const [refreshing, setRefreshing] = useState(false);
  const retrieving = retrievingProp || refreshing;
  const zone = useOwnerZone();
  const refreshed = formatRefreshedAt(inventoryLastUpdated(posts), zone);
  const mixes = resolveOwnerAudience(audience);

  if (!gridReady) {
    return <InsightsLoading />;
  }

  if (top !== undefined) {
    return (
      <>
        {top}
        <div className={PATTERN_DASHBOARD_GRID_CLASS}>
          <ReachChart series={reachSeries} typicalReach={typicalReach} hasInsights={hasInsights} retrieving={retrieving} title={reachTitle} />
          <AudienceFit country={mixes.country} city={mixes.city} age={mixes.age} gender={mixes.gender} retrieving={retrieving} />
        </div>
        <ProofPosts posts={posts} hasInsights={hasInsights} onPostsChange={onPostsChange} />
        {bottom}
      </>
    );
  }

  return (
    <>
      <section className={PATTERN_HEADER_SECTION_CLASS}>
        <PageHeader
          variant="page"
          as="h1"
          title="Insights"
          end={
            <form action="/insights" method="get" onSubmit={() => setRefreshing(true)}>
              <input type="hidden" name="refresh" value="1" />
              <Button type="submit" role="secondary" size="sm">
                Refresh
              </Button>
            </form>
          }
        />
        <div className={PATTERN_HEADER_COPY_CLASS}>
          <p className={PATTERN_SUPPORTING_CLASS}>
            {refreshed
              ? `Verified Instagram performance, refreshed ${refreshed}. ${INSIGHTS_PRIVATE}.`
              : `${INSIGHTS_PRIVATE}.`}
          </p>
        </div>
      </section>

      <div className={PATTERN_METRICS_STACK_CLASS}>
        <InsightsStats
          followers={user.followers}
          engagementRate={engagementRate}
          typicalReach={typicalReach}
          typicalSaves={typicalSaves}
          loading={retrieving}
        />

        <div className={PATTERN_DASHBOARD_GRID_CLASS}>
          <ReachChart
            series={reachSeries}
            typicalReach={typicalReach}
            hasInsights={hasInsights}
            retrieving={retrieving}
          />
          <AudienceFit
            country={mixes.country}
            city={mixes.city}
            age={mixes.age}
            gender={mixes.gender}
            retrieving={retrieving}
          />
        </div>
      </div>

      <ProofPosts posts={posts} hasInsights={hasInsights} onPostsChange={onPostsChange} />
    </>
  );
}
