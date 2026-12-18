import { plural } from "./plural";

/**
 * Suggested rates (V1-PLAN-2026-12 §7). ONE config file for the model.
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ CPM table SIGNED OFF by Randy 2026-12-11, as drafted (§10 question 3).   │
 * │ Range rule: option A, Randy 2026-12-17 (docs/DECISIONS.md #26): the low  │
 * │ end prices at the band's Mid CPM, the high end at its High CPM.          │
 * │ Sources: the one-line `source` notes on each band below (Researcher's    │
 * │ 2026-12-10 CPM table; the full report is no longer kept). Approved as    │
 * │ is: Reel mid $22 (Kolect accepted fees), perpetual +60% (Aspire micro),  │
 * │ whitelisting 25%/month.                                                  │
 * │ Change a number → bump RATE_MODEL_VERSION (old cards keep theirs).       │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Suggestions are shown to the creator only. Brands only ever see the price
 * the creator set. Client-safe: no SQL / KV imports.
 */

import { engagementPercent, engagementRate, formatEngagementRate, median } from "./engagement";
import type { Media } from "./schema";

export const RATE_MODEL_VERSION = "mid-high-2026-12-17";
export const RATE_MODEL_PENDING_SIGNOFF = false;

export const RATE_DELIVERABLES = ["reel", "feed", "carousel", "story"] as const;
export type RateDeliverable = (typeof RATE_DELIVERABLES)[number];

export const RATE_DELIVERABLE_LABELS: Record<RateDeliverable, string> = {
  reel: "Reel",
  feed: "Feed post",
  carousel: "Carousel",
  story: "Story",
};

/** Plural for the reasoning line ("your median Reel reach"). */
const FORMAT_NOUN: Record<RateDeliverable, [string, string]> = {
  reel: ["Reel", "Reels"],
  feed: ["feed post", "feed posts"],
  carousel: ["carousel", "carousels"],
  story: ["Story", "Stories"],
};

export type CpmBand = { low: number; mid: number; high: number; source: string };

/** USD per 1,000 people reached, Instagram micro tier (10K–100K). */
export const CPM_BANDS: Record<RateDeliverable, CpmBand> = {
  reel: {
    low: 15,
    mid: 22,
    high: 56,
    source: "Later micro $15–25 (Jul 2026); Kolect Instagram micro median $21.69 (accepted fees); Virev micro Reel median $56",
  },
  carousel: {
    low: 10,
    mid: 15,
    high: 37,
    source: "Reel band × 0.67 (Aspire micro carousel $500 ÷ Reel $750); no measured carousel CPM",
  },
  feed: {
    low: 8,
    mid: 12,
    high: 30,
    source: "Reel band × 0.53 (Aspire micro static $400 ÷ Reel $750); InfluencerFee feed $12–25",
  },
  story: {
    low: 8,
    mid: 20,
    high: 50,
    source: "InfluencerFee Stories $8–18; Modash Stories $20–50 (thin)",
  },
};

/**
 * Engagement steps (InfluenceFlow modifiers). Engagement may only lift a rate within the High cap.
 * Since option A (2026-12-17) the high end already sits at High CPM, so Engagement rate no longer
 * moves the numbers; the step only words the reasoning line.
 */
export const ENGAGEMENT_STEPS: { minRate: number; multiplier: number; label: string }[] = [
  { minRate: 0.05, multiplier: 1.5, label: "5% and over" },
  { minRate: 0.03, multiplier: 1.3, label: "3–5%" },
  { minRate: 0.01, multiplier: 1, label: "1–3%" },
  { minRate: 0, multiplier: 1, label: "under 1%" },
];

/** Add-on defaults (Aspire medians; IMH for whitelisting). Never folded into the base price. */
export const USAGE_ONE_MONTH_PCT_DEFAULT = 25;
export const USAGE_PERPETUAL_PCT_DEFAULT = 60;
export const WHITELISTING_PCT_OF_BASE_DEFAULT = 25;
export const RATE_VALID_DAYS_DEFAULT = 30;

/** Reach window and minimum posts per format before a suggestion shows. */
export const RATE_WINDOW_DAYS = 90;
export const RATE_MIN_POSTS = 3;
/** Stories need the creator's own story history first (§7). */
export const STORY_HISTORY_DAYS_REQUIRED = 14;

export type RateInputs = {
  medianReach: number;
  posts: number;
  windowDays: number;
  engagementRate: number | null;
  cpmLow: number;
  cpmHigh: number;
};

export type RateSuggestion =
  | { status: "ok"; low: number; high: number; inputs: RateInputs; reasoning: string }
  | { status: "insufficient"; reasoning: string };

export function deliverableOf(post: Pick<Media, "media_type" | "product_type">): RateDeliverable {
  if (post.product_type === "REELS" || post.media_type === "VIDEO") return "reel";
  if (post.media_type === "CAROUSEL") return "carousel";
  return "feed";
}

function roundTo5(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}

const usd = (value: number) => `$${value.toLocaleString("en-US")}`;

/**
 * Engagement step for a rate (decimal, 0.061 = 6.1%). Compares the SHOWN number (one decimal, half
 * up, `engagementPercent`) with the bands, so 2.95% shows "3.0%" and gets the 3–5% wording.
 */
export function engagementStep(rate: number | null) {
  if (rate == null) return null;
  const shown = engagementPercent(rate);
  return ENGAGEMENT_STEPS.find((step) => shown >= Number((step.minRate * 100).toPrecision(12))) ?? null;
}

/**
 * The one source for the guidance sentence, per band (Product Designer, 2026-12-17). It names the band,
 * never the number shown beside it, and reads lower case inside the sentence.
 */
const GUIDANCE_SENTENCE: Record<string, string> = {
  "5% and over": "A rate of 5% and over backs asking near the top.",
  "3–5%": "A rate of 3 to 5% backs asking near the top.",
  "1–3%": "A rate under 3% points to starting nearer the low end.",
  "under 1%": "A rate under 3% points to starting nearer the low end.",
};

/**
 * Where in the range to start, from Engagement rate. Guidance only: it never changes the numbers.
 * `shown` is the rounded rate, and the sentence is chosen from that same rounded value.
 */
export function engagementGuidance(rate: number | null): { shown: string; sentence: string } | null {
  const step = engagementStep(rate);
  if (rate == null || step == null) return null;
  const shown = formatEngagementRate(rate);
  return {
    shown,
    sentence: GUIDANCE_SENTENCE[step.label],
  };
}

/**
 * The range math alone: median reach ÷ 1,000 × CPM, low end at the band's Mid CPM, high end at its
 * High CPM (option A, Randy 2026-12-17), rounded to $5 with a $5 floor. Engagement can only lift
 * within the High cap, and the high end is already there, so it doesn't enter the math. `suggestRate`
 * and the landing page's sample rate card both use it, so the sample can't drift from the real model.
 */
export function rateRange(deliverable: RateDeliverable, medianReach: number) {
  const band = CPM_BANDS[deliverable];
  const cpmLow = band.mid;
  const cpmHigh = band.high;
  const low = roundTo5((medianReach / 1000) * cpmLow);
  const high = Math.max(low, roundTo5((medianReach / 1000) * cpmHigh));
  return { low, high, cpmLow, cpmHigh };
}

/**
 * One deliverable's suggested range: median reach ÷ 1,000 × CPM.
 * Low end at the band's Mid CPM, high end at High (see `rateRange`). Rounded to
 * $5. Story waits for story history.
 */
export function suggestRate(
  deliverable: RateDeliverable,
  media: readonly Media[],
  now: Date,
  options: { storyHistoryDays?: number } = {},
): RateSuggestion {
  if (deliverable === "story") {
    const days = options.storyHistoryDays ?? 0;
    if (days < STORY_HISTORY_DAYS_REQUIRED) {
      return {
        status: "insufficient",
        reasoning: `Story rates unlock after ${STORY_HISTORY_DAYS_REQUIRED} days of captured Stories. Pitchkit doesn't capture Stories yet.`,
      };
    }
  }
  // The window ends at the newest stored fetch (≈ now for a creator polled hourly), so a
  // stale snapshot still prices on the 90 days its numbers cover.
  const since = windowEnd(media, now) - RATE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const recent = media.filter((post) => new Date(post.posted_at).getTime() >= since);
  const format = recent.filter(
    (post) => deliverableOf(post) === deliverable && post.reach != null && post.reach > 0,
  );
  const [one, many] = FORMAT_NOUN[deliverable];
  if (format.length < RATE_MIN_POSTS) {
    return {
      status: "insufficient",
      reasoning: `Needs at least ${RATE_MIN_POSTS} ${many} with Insights in the last ${RATE_WINDOW_DAYS} days (you have ${format.length}). Set your own price for now.`,
    };
  }
  const medianReach = median(format.map((post) => post.reach!))!;
  const rate = engagementRate(recent);
  const { low, high, cpmLow, cpmHigh } = rateRange(deliverable, medianReach);
  const guidance = engagementGuidance(rate);
  const engagementNote = guidance ? ` ${guidance.sentence}` : "";
  return {
    status: "ok",
    low,
    high,
    inputs: { medianReach, posts: format.length, windowDays: RATE_WINDOW_DAYS, engagementRate: rate, cpmLow, cpmHigh },
    reasoning:
      `Based on your median ${one} reach of ${Math.round(medianReach).toLocaleString("en-US")} ${plural("person", "people", Math.round(medianReach))} ` +
      `over the last ${RATE_WINDOW_DAYS} days (${format.length} ${many}), at ${usd(cpmLow)}–${usd(cpmHigh)} per 1,000 people reached.` +
      engagementNote,
  };
}

function windowEnd(media: readonly Media[], now: Date): number {
  let latest = 0;
  for (const post of media) {
    const stamp = Date.parse(post.insights_fetched_at ?? post.fetched_at ?? "");
    if (Number.isFinite(stamp) && stamp > latest) latest = stamp;
  }
  return latest > 0 ? Math.min(latest, now.getTime()) : now.getTime();
}

export function suggestRates(
  media: readonly Media[],
  now: Date,
  options: { storyHistoryDays?: number } = {},
): Record<RateDeliverable, RateSuggestion> {
  return Object.fromEntries(
    RATE_DELIVERABLES.map((d) => [d, suggestRate(d, media, now, options)]),
  ) as Record<RateDeliverable, RateSuggestion>;
}

/** Days of captured Story history. No story capture until v1.1, so 0. */
export function storyHistoryDays(): number {
  return 0;
}

export function storyRateUnlocked(days = storyHistoryDays()): boolean {
  return days >= STORY_HISTORY_DAYS_REQUIRED;
}
