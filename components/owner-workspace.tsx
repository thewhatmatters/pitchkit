"use client";

import { useEffect, useState } from "react";
import {
  CREATOR_INSIGHTS_BODY_BAND_CLASS,
  CREATOR_INSIGHTS_BODY_INNER_CLASS,
  CREATOR_INSIGHTS_HEADER_BAND_CLASS,
  CREATOR_INSIGHTS_PAGE_CLASS,
  OWNER_BAR_CLASS,
} from "@/components/pattern-tokens";
import { OwnerChrome } from "@/components/owner-chrome";
import { OwnerNav, type OwnerView } from "@/components/owner-nav";
import { OwnerHistoryView } from "@/components/owner-history";
import { OwnerPitchKit } from "@/components/owner-pitchkit";
import { OwnerPitches } from "@/components/owner-pitches";
import { TokenStatusBanner } from "@/components/token-status-banner";
import { EMPTY_OWNER_HISTORY, type OwnerHistory, type TokenBanner } from "@/lib/owner-history";
import { SupportFooter } from "@/components/support-footer";
import type { KitAudience } from "@/lib/kit";
import type { PitchSummary } from "@/lib/pitch-views";
import { followerHistoryPoints, type FollowerHistoryPoint, type KitRates } from "@/lib/kit-layout";
import type { KitDetails, PastBrand, PitchKitTheme } from "@/lib/kit-profile";
import type { RateCard } from "@/lib/rate-card";
import type { ReachPoint } from "@/lib/reach-series";
import type { ClientUser, Media } from "@/lib/schema";

type OwnerWorkspaceProps = {
  defaultMenuOpen?: boolean;
  user: ClientUser;
  ownerPosts: Media[];
  engagementRate: number | null;
  typicalReach: number | null;
  typicalSaves: number | null;
  reachSeries?: ReachPoint[] | null;
  hasInsights: boolean;
  audience?: KitAudience | null;
  intro?: string | null;
  pastBrands?: readonly PastBrand[];
  details?: KitDetails;
  nonFollowerReachPercent?: number | null;
  rateCard?: RateCard | null;
  /** Demo preview only (`?sample=kit`): rates the PitchKit tab shows until real ones are saved. */
  sampleRates?: KitRates | null;
  /** Demo preview only: the kit's follower history (otherwise from `history.months`). */
  kitFollowerHistory?: FollowerHistoryPoint[];
  theme?: PitchKitTheme;
  gridReady: boolean;
  retrieving?: boolean;
  history?: OwnerHistory;
  tokenBanner?: TokenBanner | null;
  /** The account's sign-in email (email accounts only): offered as the contact email when the kit has none. */
  signInEmail?: string | null;
  /** `?view=history|pitchkit|pitches` deep link; default Insights. */
  defaultView?: OwnerView;
  /** Pitch rows when SQL is available; null hides the Pitches tab. */
  pitches?: PitchSummary[] | null;
};

/**
 * Pattern — creator Insights Show code (`examples-pitchkit--creator-insights`)
 * plus Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`).
 * One shell: SegmentedControl toggles Insights vs the owner kit so the
 * selected-pill motion can play. No hard `/insights` ↔ `/k/…` nav.
 */
export function OwnerWorkspace({
  user,
  ownerPosts,
  engagementRate,
  typicalReach,
  typicalSaves,
  reachSeries,
  hasInsights,
  audience,
  intro = null,
  pastBrands = [],
  theme,
  details,
  nonFollowerReachPercent = null,
  rateCard = null,
  sampleRates = null,
  kitFollowerHistory,
  gridReady,
  retrieving = false,
  defaultMenuOpen = false,
  history = EMPTY_OWNER_HISTORY,
  tokenBanner = null,
  signInEmail = null,
  defaultView = "insights",
  pitches = null,
}: OwnerWorkspaceProps) {
  // The page only deep-links `pitches` when rows loaded (SQL available).
  const [view, setView] = useState<OwnerView>(defaultView);
  const [posts, setPosts] = useState(ownerPosts);

  useEffect(() => {
    setPosts(ownerPosts);
  }, [ownerPosts]);

  const nav = (
    <div className={CREATOR_INSIGHTS_HEADER_BAND_CLASS}>
      <OwnerNav
        user={user}
        posts={posts}
        view={view}
        onViewChange={setView}
        defaultMenuOpen={defaultMenuOpen}
        showPitches={pitches != null}
      />
    </div>
  );

  if (view === "pitchkit") {
    // The kit is full bleed in its own theme (owner edit-mode spec): the nav stays on the page grid above it.
    // One `<main>` holds the nav, kit and footer, the same landmarks as the other segments: OwnerNav's
    // `<header>` and SupportFooter's `<footer>` sit inside it, so neither is a second banner/contentinfo.
    return (
      <main className="min-h-screen bg-body">
        <div className={OWNER_BAR_CLASS}>{nav}</div>
        <OwnerPitchKit
          user={user}
          posts={posts}
          onPostsChange={setPosts}
          engagementRate={engagementRate}
          typicalReach={typicalReach}
          typicalSaves={typicalSaves}
          hasInsights={hasInsights}
          audience={audience}
          intro={intro}
          pastBrands={pastBrands}
          theme={theme}
          details={details}
          rateCard={rateCard}
          sampleRates={sampleRates}
          nonFollowerReachPercent={nonFollowerReachPercent}
          followerHistory={
            kitFollowerHistory ??
            followerHistoryPoints(
              history.months.map((m) => ({ month: m.month, followersEnd: m.followersEnd, partial: m.partial })),
            )
          }
          tokenBanner={tokenBanner ? <TokenStatusBanner banner={tokenBanner} /> : null}
          signInEmail={signInEmail}
        />
        <SupportFooter />
      </main>
    );
  }

  return (
    <main className={CREATOR_INSIGHTS_PAGE_CLASS}>
      {nav}
      <div className={CREATOR_INSIGHTS_BODY_BAND_CLASS}>
        <div className={CREATOR_INSIGHTS_BODY_INNER_CLASS}>
          <TokenStatusBanner banner={tokenBanner} />
          {view === "pitches" && pitches != null ? (
            <OwnerPitches initialPitches={pitches} rateCard={rateCard} />
          ) : view === "history" ? (
            <OwnerHistoryView history={history} />
          ) : (
            <OwnerChrome
              user={user}
              posts={posts}
              onPostsChange={setPosts}
              engagementRate={engagementRate}
              typicalReach={typicalReach}
              typicalSaves={typicalSaves}
              reachSeries={reachSeries}
              hasInsights={hasInsights}
              audience={audience}
              gridReady={gridReady}
              retrieving={retrieving}
            />
          )}
        </div>
      </div>
      <SupportFooter />
    </main>
  );
}
