import type { RankedShare } from "./audience";
import { inKitPostWindow, kitPostsPick, type KitPostsPick } from "./kit-posts";
import { engagementRate, typicalFromPosts } from "./engagement";
import { nonFollowerReachPercent } from "./reach-follow-type";
import { normalizeRateCard, type RateCard } from "./rate-card";
import {
  EMPTY_KIT_DETAILS,
  EMPTY_KIT_PROFILE,
  PITCHKIT_THEME_DEFAULT,
  type KitDetails,
  type KitProfile,
  type PastBrand,
  type PitchKitTheme,
} from "./kit-profile";
import { isUtcDay, shouldShowReachChart, type ReachPoint } from "./reach-series";
import type { Media, User } from "./schema";

export type { ReachPoint } from "./reach-series";
export { isUtcDay };


export type KitAudience = {
  country: RankedShare[];
  city: RankedShare[];
  age: RankedShare[];
  gender: RankedShare[];
};

export type PublicKit = {
  user: User;
  posts: Media[];
  /** How the posts were chosen (`selectKitPosts`). */
  postsPick: KitPostsPick;
  /** The instant the posts were chosen at: the page's title, label and dates use the same one. */
  postsAt: string;
  engagementRate: number | null;
  hasInsights: boolean;
  /**
   * One series: account reach (stories + ads).
   * Insights missing → omit (graph-unavailable). Unusable series → []
   * (insufficient-reach empty band). Do not zero-fill a missing window.
   */
  reach_series?: ReachPoint[];
  typicalReach: number | null;
  typicalSaves: number | null;
  /** Owner Insights only. Live Graph or empty — never EXAMPLE percents. */
  audience?: KitAudience;
  /** Pitchkit-owned intro. Empty → public omit. */
  intro: string | null;
  /** Ordered `{ id, name, logo_key?, result_label? }`. Empty → public omit. */
  past_brands: PastBrand[];
  /** Public kit appearance. Default paper. */
  theme: PitchKitTheme;
  /** Contact email, topics, city, reply note. Empty → omitted on the kit. */
  details: KitDetails;
  /** Percent of reached accounts that don't follow (stored follow-type split), or null. */
  nonFollowerReachPercent: number | null;
  /** The creator's stored rates, or null. Brands see only `publicRates(rate_card)`. */
  rate_card: RateCard | null;
};

export type AssembleKitOptions = {
  /** Seed/example or poll-derived. Ignored when Insights are missing. */
  reach_series?: ReachPoint[];
  audience?: KitAudience;
  intro?: string | null;
  past_brands?: PastBrand[];
  theme?: PitchKitTheme;
  details?: KitDetails;
  reach_follow_type?: unknown;
  rate_card?: RateCard | null;
};

/** Public kit reach well — always keep the Card. Chart only when plottable. */
export type PublicReachState = "resolved" | "insufficient";

export function publicReachState(
  hasInsights: boolean,
  series?: ReachPoint[] | null,
): PublicReachState {
  return hasInsights && shouldShowReachChart(series) ? "resolved" : "insufficient";
}

export function kitPath(handle: string) {
  return `/k/${handle}`;
}

/** Missing Insights sort last, then saves, reach, likes (all descending). */
export function compareMediaRank(a: Media, b: Media): number {
  const saves = compareNullableDesc(a.saves, b.saves);
  if (saves !== 0) {
    return saves;
  }

  const reach = compareNullableDesc(a.reach, b.reach);
  if (reach !== 0) {
    return reach;
  }

  return b.like_count - a.like_count;
}

function compareNullableDesc(a: number | null, b: number | null): number {
  if (a == null && b == null) {
    return 0;
  }
  if (a == null) {
    return 1;
  }
  if (b == null) {
    return -1;
  }
  return b - a;
}

/** Public kit only: drop hidden rows before `selectSixPosts`. */
export function excludeHiddenFromPublicKit(media: Media[]): Media[] {
  return media.filter((row) => row.hidden_from_kit_at == null);
}

/**
 * Six posts: last 30 days, ranked saves then reach then likes.
 * Fill from older fetched posts only if we do not have six in-window.
 */
export function selectSixPosts(media: Media[], now: Date = new Date()): Media[] {
  return selectKitPosts(media, now).posts;
}

/** `selectSixPosts` plus how the six were chosen (`KitPostsPick`: the kit's posts title and label follow it). */
export function selectKitPosts(media: Media[], now: Date = new Date()): { posts: Media[]; pick: KitPostsPick } {
  const inWindow: Media[] = [];
  const older: Media[] = [];

  for (const row of media) {
    if (inKitPostWindow(row, now)) {
      inWindow.push(row);
    } else {
      older.push(row);
    }
  }

  const picked = [...inWindow].sort(compareMediaRank).slice(0, 6);
  if (picked.length < 6) {
    picked.push(...[...older].sort(compareMediaRank).slice(0, 6 - picked.length));
  }

  return { posts: picked, pick: kitPostsPick(media.length, inWindow.length) };
}

/** Insights missing → hide Engagement rate (or —); hide reach, saves, and the chart. */
export function kitHasInsights(posts: Media[]): boolean {
  return posts.some(
    (post) =>
      post.insights_fetched_at != null ||
      post.reach != null ||
      post.saves != null ||
      post.shares != null ||
      post.impressions != null,
  );
}

export function assemblePublicKit(
  user: User,
  media: Media[],
  now: Date = new Date(),
  options: AssembleKitOptions = {},
): PublicKit | null {
  if (user.disconnected_at) {
    return null;
  }

  const { posts, pick: postsPick } = selectKitPosts(media, now);
  const typical = typicalFromPosts(posts);
  const hasInsights = kitHasInsights(posts);

  return {
    user,
    posts,
    postsPick,
    postsAt: now.toISOString(),
    engagementRate: engagementRate(posts),
    hasInsights,
    typicalReach: typical.typicalReach,
    typicalSaves: typical.typicalSaves,
    // Insights missing → omit (graph-unavailable). Unusable series → [] (empty band).
    ...(hasInsights
      ? {
          reach_series: shouldShowReachChart(options.reach_series)
            ? (options.reach_series ?? [])
            : [],
        }
      : {}),
    ...(options.audience ? { audience: options.audience } : {}),
    intro: options.intro ?? EMPTY_KIT_PROFILE.intro,
    past_brands: options.past_brands ?? EMPTY_KIT_PROFILE.past_brands,
    theme: options.theme ?? PITCHKIT_THEME_DEFAULT,
    details: options.details ?? { ...EMPTY_KIT_DETAILS, topics: [] },
    nonFollowerReachPercent: hasInsights ? nonFollowerReachPercent(options.reach_follow_type) : null,
    rate_card: options.rate_card ? normalizeRateCard(options.rate_card) : null,
  };
}

export function attachKitProfile<T extends object>(kit: T, profile: KitProfile): T & KitProfile {
  return {
    ...kit,
    intro: profile.intro,
    past_brands: profile.past_brands,
    theme: profile.theme,
    details: profile.details,
  };
}
