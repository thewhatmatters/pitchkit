"use client";

import { KitProfileLayout } from "@/components/kit-profile";
import { KIT_PAGE_CLASS, KIT_THEME_GROUND_CLASS } from "@/components/pattern-tokens";
import type { KitAudience } from "@/lib/kit";
import { excludeHiddenFromPublicKit, selectSixPosts } from "@/lib/kit";
import { kitExtrasFromStored, type FollowerHistoryPoint, type KitRates } from "@/lib/kit-layout";
import { PITCHKIT_WMDS_THEME, type KitDetails, type PastBrand, type PitchKitTheme } from "@/lib/kit-profile";
import { publicRates, type RateCard } from "@/lib/rate-card";
import type { ClientUser, Media } from "@/lib/schema";

/** Edit kit → Preview: the public kit exactly as a brand sees it (same layout, the owner's theme). */
export function KitPreview(props: {
  user: ClientUser;
  posts: Media[];
  engagementRate: number | null;
  typicalReach: number | null;
  typicalSaves: number | null;
  hasInsights: boolean;
  audience: KitAudience | null;
  intro: string | null;
  pastBrands: PastBrand[];
  theme: PitchKitTheme;
  details: KitDetails;
  rateCard: RateCard | null;
  sampleRates: KitRates | null;
  nonFollowerReachPercent: number | null;
  followerHistory: FollowerHistoryPoint[];
}) {
  const extras = kitExtrasFromStored({
    details: props.details,
    nonFollowerReachPercent: props.nonFollowerReachPercent,
    rates: publicRates(props.rateCard) ?? props.sampleRates,
  });
  return (
    <div data-theme={PITCHKIT_WMDS_THEME[props.theme]} data-kit="" className={KIT_THEME_GROUND_CLASS}>
      <div className={KIT_PAGE_CLASS}>
        <KitProfileLayout
          mode="public"
          user={props.user}
          posts={selectSixPosts(excludeHiddenFromPublicKit(props.posts))}
          engagementRate={props.engagementRate}
          typicalReach={props.typicalReach}
          typicalSaves={props.typicalSaves}
          hasInsights={props.hasInsights}
          audience={props.audience}
          intro={props.intro}
          pastBrands={props.pastBrands}
          theme={props.theme}
          followerHistory={props.followerHistory}
          extras={extras}
        />
      </div>
    </div>
  );
}
