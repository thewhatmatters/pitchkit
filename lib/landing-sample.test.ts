import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  SAMPLE_CPM,
  SAMPLE_FORMATS,
  SAMPLE_GUIDANCE,
  SAMPLE_KIT,
  SAMPLE_PITCH,
  SAMPLE_REEL_RANGE,
  sampleScale,
} from "./landing-sample";
import { LANDING_RATES } from "./copy";
import { engagementGuidance, rateRange } from "./rate-model";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("landing sample rates come from the real model", () => {
  const { medianReach } = SAMPLE_KIT;
  const reel = rateRange("reel", medianReach);
  const carousel = rateRange("carousel", medianReach);
  const feed = rateRange("feed", medianReach);

  it("Reel, carousel and feed ranges match rateRange for the sample kit", () => {
    assert.deepEqual([reel.low, reel.high], [245, 625]);
    assert.equal(SAMPLE_REEL_RANGE, `$${reel.low}–$${reel.high}`);
    assert.equal(SAMPLE_CPM, `$${reel.cpmLow}–$${reel.cpmHigh} per 1,000`);
    assert.deepEqual(SAMPLE_FORMATS, [
      { name: "Feed post", price: `$${feed.low}–$${feed.high}` },
      { name: "Carousel", price: `$${carousel.low}–$${carousel.high}` },
    ]);
  });

  it("the card reads inputs first, then where to start; the sentence matches the shown rate", () => {
    assert.equal(SAMPLE_GUIDANCE.shown, "6.1%");
    assert.deepEqual(SAMPLE_GUIDANCE, engagementGuidance(SAMPLE_KIT.engagementRate));
    assert.equal(LANDING_RATES.whereToStartValue(SAMPLE_GUIDANCE.shown), "Engagement rate 6.1%");
    assert.equal(SAMPLE_GUIDANCE.sentence, "A rate of 5% and over backs asking near the top.");
    assert.ok(!SAMPLE_GUIDANCE.sentence.includes(SAMPLE_GUIDANCE.shown), "the sentence never repeats the number beside it");
    const page = read("components/landing-page.tsx");
    const reach = page.indexOf('"Typical Reel reach"');
    const priced = page.indexOf('"Priced at"');
    const start = page.indexOf("LANDING_RATES.whereToStart}");
    assert.ok(reach > 0 && reach < priced && priced < start, "Typical Reel reach, Priced at, then Where to start");
    assert.doesNotMatch(page, /\["Engagement rate",/, "Engagement rate is not one of the inputs");
  });

  it("landing body copy (Product Designer, 2026-12-17)", () => {
    assert.equal(
      LANDING_RATES.body,
      "Pitchkit suggests a range for each format from your typical reach. Your engagement rate shows where in the range to start.",
    );
  });

  it("the sample pitch price sits inside the model's Reel + carousel range", () => {
    assert.deepEqual(SAMPLE_PITCH.suggested, { low: reel.low + carousel.low, high: reel.high + carousel.high });
    assert.ok(SAMPLE_PITCH.price >= SAMPLE_PITCH.suggested.low && SAMPLE_PITCH.price <= SAMPLE_PITCH.suggested.high);
  });

  it("the scale's ticks are even steps that include both range ends", () => {
    const { ticks } = sampleScale();
    assert.equal(ticks[1], `$${reel.low}`);
    assert.equal(ticks[3], `$${reel.high}`);
  });

  it("the page and copy carry no hard-coded rate figures", () => {
    const landing = read("components/landing-page.tsx") + read("components/landing/hero-visual-a.tsx");
    const copy = read("lib/copy.ts");
    const landingCopy = copy.slice(copy.indexOf("export const LANDING_TITLE"));
    for (const src of [landing, landingCopy]) {
      // Only follower/reach sample stats and the plan prices may appear as literals.
      for (const m of src.matchAll(/\$\d[\d,]*/g)) assert.ok(["$0", "$9"].includes(m[0]), `hard-coded ${m[0]}`);
    }
  });
});
