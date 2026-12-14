/**
 * Demo/preview-only kit fixture for `/k/demo?sample=kit|pitch&theme=paper|studio|report`
 * (no live Instagram secrets — same gate as `/insights?history=sample`).
 * Fills the sections live kits can't show yet (rates M3; contact, topics, city;
 * audience on the seed) so every theme can be checked with every section.
 * SAMPLE: invented rates, contact and audience. Never shown for a live creator.
 */

import type { KitAudience } from "./kit";
import type { FollowerHistoryMonth, KitExtras, KitRates } from "./kit-layout";
import { isPitchKitTheme, type PitchKitTheme } from "./kit-profile";
import type { PastBrand } from "./kit-profile";

export type KitSampleMode = "kit" | "pitch";

export function parseKitSample(
  sample: string | undefined,
  theme: string | undefined,
): { mode: KitSampleMode; theme: PitchKitTheme | null } | null {
  if (sample !== "kit" && sample !== "pitch") return null;
  return { mode: sample, theme: isPitchKitTheme(theme) ? theme : null };
}

export const SAMPLE_AUDIENCE: KitAudience = {
  city: [
    { label: "Austin, Texas", percent: 38 },
    { label: "San Antonio, Texas", percent: 9 },
    { label: "Houston, Texas", percent: 7 },
    { label: "Dallas, Texas", percent: 6 },
    { label: "Round Rock, Texas", percent: 4 },
  ],
  age: [
    { label: "25-34", percent: 46 },
    { label: "18-24", percent: 21 },
    { label: "35-44", percent: 19 },
    { label: "45-54", percent: 9 },
    { label: "55-64", percent: 5 },
  ],
  country: [
    { label: "United States", percent: 91 },
    { label: "Mexico", percent: 3 },
    { label: "Canada", percent: 2 },
  ],
  gender: [
    { label: "F", percent: 64 },
    { label: "M", percent: 34 },
    { label: "U", percent: 2 },
  ],
};

/** Month closes, oldest first; the last month is still open (partial). */
export function sampleFollowerMonths(now: Date): FollowerHistoryMonth[] {
  const ends = [14_100, 14_800, 15_600, 16_300, 17_400, 18_400];
  return ends.map((followersEnd, index) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (ends.length - index), 1));
    return { month: d.toISOString().slice(0, 10), followersEnd, partial: false };
  });
}

export const SAMPLE_RATES: KitRates = {
  currency: "USD",
  validUntil: "Jan 9, 2027",
  items: [
    { name: "Reel", detail: "Up to 60 seconds, one round of changes", price: "$400–$500" },
    { name: "Feed post", detail: "One photo", price: "$250–$300" },
    { name: "Carousel", detail: "Up to 10 slides", price: "$300–$350" },
    { name: "Story set", detail: "3 frames with a link sticker", price: "$150–$180" },
  ],
  addOns: [
    { name: "Paid usage", price: "+25% a month · +50% for good" },
    { name: "Whitelisting", price: "$150 a month" },
  ],
  from: "$150",
};

export const SAMPLE_QUOTE: KitRates = {
  currency: "USD",
  validUntil: "Jan 9, 2027",
  items: [
    { name: "Reel", detail: "Sunday dinner for four, 45–60 seconds", price: "$450" },
    { name: "Story set", detail: "3 frames, posted the same week", price: "$160" },
  ],
  addOns: [{ name: "Paid usage, 30 days", price: "+$150" }],
  total: "$610",
  quote: true,
};

export const SAMPLE_EXTRAS: KitExtras = {
  city: "Austin, Texas",
  topics: ["Austin food", "Weeknight cooking", "Cheap eats"],
  contactEmail: "hello@example.com",
  replyNote: "Usually replies within 2 days",
  rates: SAMPLE_RATES,
  nonFollowerReachPercent: 71,
};

export const SAMPLE_PITCH = {
  brandName: "Sample Cast Iron Co.",
  note: "I cook with your cast iron most weeks already. I’d love to do a Reel on a $20 Sunday dinner for four, filmed at home.",
  validUntil: "Jan 9, 2027",
};

/** Long result labels, so the Chip wrap shows at 375px. */
export const SAMPLE_PAST_BRANDS: PastBrand[] = [
  { id: "sample-grain", name: "Sample Grain Co.", result_label: "24K reach · 312 taps" },
  { id: "barton-bean", name: "Barton Bean Roasters", result_label: "140 code redemptions" },
  { id: "sample-corner-market", name: "Sample Corner Market" },
];
