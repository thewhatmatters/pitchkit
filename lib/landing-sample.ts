/**
 * Every rate figure on the landing page, derived from ONE sample kit through the real rate model
 * (`rateRange` in lib/rate-model.ts), so the page can never show a rate the product would not give
 * that kit. lib/landing-sample.test.ts fails if a displayed figure drifts from the model.
 *
 * SAMPLE: invented creator (Noor Haddad, @noor.eats), labelled as a sample on the page.
 */
import { engagementGuidance, rateRange, type RateDeliverable } from "./rate-model";

export const SAMPLE_KIT = {
  /** Median Reel reach (people). */
  medianReach: 11_200,
  /** Engagement rate as a decimal: 6.1%. */
  engagementRate: 0.061,
} as const;

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const rangeText = (r: { low: number; high: number }) => `${usd(r.low)}–${usd(r.high)}`;

function range(deliverable: RateDeliverable) {
  return rateRange(deliverable, SAMPLE_KIT.medianReach);
}

export const sampleReel = range("reel");
export const sampleCarousel = range("carousel");
export const sampleFeed = range("feed");

/**
 * The sample pitch offers a Reel + carousel at one price the creator set. It must sit inside the
 * model's summed range for those two formats (checked by the test).
 */
export const SAMPLE_PITCH = {
  offer: "Reel + carousel",
  price: 450,
  priceText: usd(450),
  /** The summed suggestion the price is checked against. */
  suggested: { low: sampleReel.low + sampleCarousel.low, high: sampleReel.high + sampleCarousel.high },
} as const;

/**
 * Story is left out: the model only prices Stories after 14 days of captured Stories, and Pitchkit
 * doesn't capture Stories yet, so no honest sample Story rate exists.
 */
export const SAMPLE_FORMATS = [
  { name: "Feed post", price: rangeText(sampleFeed) },
  { name: "Carousel", price: rangeText(sampleCarousel) },
] as const;

export const SAMPLE_REEL_RANGE = rangeText(sampleReel);
/** Where to start in the range: the rounded rate and the model's own sentence for it (never moves the numbers). */
export const SAMPLE_GUIDANCE = engagementGuidance(SAMPLE_KIT.engagementRate)!;

export const SAMPLE_CPM = `${usd(sampleReel.cpmLow)}–${usd(sampleReel.cpmHigh)} per 1,000`;

/**
 * The decorative rate scale: five even steps that include the range ends (one step below the low end,
 * the two ends, the middle, one step above the high end). The band runs from 25% to 75%.
 */
export function sampleScale() {
  const step = (sampleReel.high - sampleReel.low) / 2;
  const ticks = [-1, 0, 1, 2, 3].map((k) => sampleReel.low + k * step);
  return { ticks: ticks.map(usd), bandLeft: 25, bandWidth: 50 };
}
