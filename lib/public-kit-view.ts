/**
 * The one data shaping for the public kit's page body. `/k/[handle]` (brands) and `/kit-preview` (the
 * owner's Kit page phone frame) both render `KitProfileLayout` with what `publicKitLayoutProps` returns,
 * so the preview can never show something the public page would not (lib/public-kit-view.test.ts).
 */

import type { KitProfileLayoutProps } from "@/components/kit-profile";
import { assemblePublicKit, type PublicKit } from "./kit";
import { followerHistoryPoints, kitExtrasFromStored, type FollowerHistoryPoint } from "./kit-layout";
import type { PitchKitTheme } from "./kit-profile";
import {
  parseKitSample,
  SAMPLE_AUDIENCE,
  SAMPLE_EXTRAS,
  SAMPLE_PAST_BRANDS,
  SAMPLE_PITCH,
  SAMPLE_QUOTE,
  sampleFollowerMonths,
} from "./kit-sample";
import { publicRates } from "./rate-card";
import { DEMO_HANDLE, seedOwnerMedia } from "./seed";
import { toClientUser } from "./schema";

export type KitSampleQuery = { sample?: string; theme?: string; state?: string; at?: string };

/** Preview-only sample (seed `demo`, no live Instagram secrets): every section, any theme. */
export function publicKitSample(handle: string, query: KitSampleQuery, liveSecrets: boolean) {
  return handle === DEMO_HANDLE && !liveSecrets ? parseKitSample(query.sample, query.theme) : null;
}

export type PublicKitView = { theme: PitchKitTheme; layout: KitProfileLayoutProps };

/**
 * `loaded` is `loadPublicKit(...)` (hidden posts already out, null when the kit is offline). `signedIn`
 * only decides the "Make your own kit" link, which a signed-in visitor never sees.
 */
export function publicKitLayoutProps(input: {
  loaded: PublicKit;
  now: Date;
  sample: ReturnType<typeof publicKitSample>;
  /** `loadKitFollowerHistory(user.id)`; ignored for the sample. */
  followerHistory: FollowerHistoryPoint[];
  signedIn: boolean;
}): PublicKitView {
  const { loaded, now, sample } = input;
  // The sample uses the owner seed rows, which carry example Insights (reach, saves).
  const kit = sample
    ? (assemblePublicKit(loaded.user, seedOwnerMedia, now, { intro: loaded.intro, theme: loaded.theme }) ?? loaded)
    : loaded;
  const storedRates = publicRates(loaded.rate_card, now);
  return {
    theme: sample?.theme ?? kit.theme,
    layout: {
      user: toClientUser(kit.user),
      posts: kit.posts,
      postsPick: kit.postsPick,
      postsAt: kit.postsAt,
      engagementRate: kit.engagementRate,
      typicalReach: kit.typicalReach,
      typicalSaves: kit.typicalSaves,
      hasInsights: kit.hasInsights,
      audience: sample ? SAMPLE_AUDIENCE : kit.audience,
      intro: kit.intro,
      pastBrands: sample ? SAMPLE_PAST_BRANDS : kit.past_brands,
      theme: sample?.theme ?? kit.theme,
      followerHistory: sample ? followerHistoryPoints(sampleFollowerMonths(now)) : input.followerHistory,
      extras: sample
        ? {
            ...SAMPLE_EXTRAS,
            // Stored rates win over the sample ones once the demo owner saves some.
            rates: storedRates ?? (sample.mode === "pitch" ? SAMPLE_QUOTE : SAMPLE_EXTRAS.rates),
          }
        : kitExtrasFromStored({ ...kit, rates: storedRates }),
      pitch: sample?.mode === "pitch" ? SAMPLE_PITCH : null,
      showCreateBand: !input.signedIn,
    },
  };
}
