// The Insights summary sentence: every date state × every range, small base, no previous period, and
// the "clearly drove it" rule. Viewer in America/Chicago (Randy), early morning and late evening.
process.env.TZ = "America/Chicago";

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DRIVER_RULE, jumpDriver, type BriefingPost } from "./insights-briefing";
import { reachTileLine } from "./insights-coverage";
import { insightsSentence } from "./insights-sentence";
import { INSIGHTS_RANGES, RANGE_DAYS } from "./insights-range";
import { compactCount } from "./kit-layout";
import { PREVIEW_LOW_FOLLOWERS, RANDY_AT_PRESETS, lowPreviewDaily } from "./preview-low-insights";
import {
  COMPARE_REPORTED_DAYS,
  alignedPreviousReach,
  buildInsightsHistory,
  dailyPoints,
  rangeSummary,
  snapshotToday,
  windowEnd,
  type DailyPoint,
} from "./week-rows";

const DAY = 86_400_000;
const add = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
const span = (days: number) => (days === 365 ? "the last year" : `the last ${days} days`);
const before = (days: number) => (days === 365 ? "the year before" : `the ${days} days before`);

/** 800 days of reach: `current` per day in the last `days`, `previous` per day before that. */
function rows(today: string, opts: { current: number; previous: number; days: number; stored?: (day: string) => boolean; history?: number }): DailyPoint[] {
  const out: DailyPoint[] = [];
  const n = opts.history ?? 800;
  for (let i = n; i >= 0; i--) {
    const day = add(today, -i);
    if (opts.stored && !opts.stored(day)) continue;
    out.push({ day, reach: i < opts.days + 1 ? opts.current : opts.previous, followers: 5 });
  }
  return out;
}

const post = (id: string, reach: number | null, over: Partial<BriefingPost> = {}): BriefingPost => ({
  id,
  posted_at: "2026-12-10T12:00:00Z",
  media_type: "VIDEO",
  product_type: "REELS",
  caption: "Five breakfast tacos under $4",
  reach,
  saves: 1,
  shares: 1,
  like_count: 1,
  comments_count: 1,
  r2_key: "k",
  permalink: "https://instagram.com/p/x",
  ...over,
});
const clearPosts = [post("top", 6400), post("b", 900), post("c", 1000), post("d", 1100)];

for (const [when, at] of [["early morning", RANDY_AT_PRESETS.early!], ["late evening", RANDY_AT_PRESETS.late!]] as const) {
  const now = new Date(at);
  const today = snapshotToday(now);
  describe(`sentence, Central ${when} (Instagram today ${today})`, () => {
    for (const range of INSIGHTS_RANGES) {
      const days = RANGE_DAYS[range];
      // Windows end on yesterday when today has no value (today in progress), on today once stored.
      it(`${range}: full days (today stored) — total and percent equal the tile`, () => {
        const daily = rows(today, { current: 100, previous: 80, days: days - 1 });
        const h = buildInsightsHistory({ daily, media: [], today });
        const s = h.summaries[range];
        assert.equal(s.partial, null);
        const total = 100 * days;
        const pct = Math.round(((100 - 80) / 80) * 100);
        assert.equal(s.reachChangePercent, pct);
        const out = insightsSentence({ summary: s, days, today, postsInRange: [] });
        assert.equal(out.lead, `Your daily reach added up to ${total.toLocaleString("en-US")} over ${span(days)}, ${pct}% more than ${before(days)}.`);
        assert.equal(out.rest, null, "plain summary: nothing stands out");
        assert.equal(reachTileLine(s, range, today), `+${pct}% vs previous`, "same percent on the tile");
      });
      it(`${range}: today in progress — today is never a zero; the window ends yesterday and compares`, () => {
        const daily = rows(today, { current: 100, previous: 80, days }).filter((p) => p.day !== today);
        assert.equal(windowEnd(daily, null, today), add(today, -1));
        const h = buildInsightsHistory({ daily, media: [], today });
        const s = h.summaries[range];
        assert.equal(s.partial, null);
        assert.equal(s.reach, 100 * days, "every summed day is a reported day");
        const out = insightsSentence({ summary: s, days, today, postsInRange: clearPosts });
        assert.match(out.lead, /% more than/);
        assert.equal(out.rest, "Most of the jump came from one Reel: Five breakfast tacos under $4.");
      });
      it(`${range}: yesterday pending — partial total names its dates and compares like with like`, () => {
        const daily = rows(today, { current: 100, previous: 80, days }).filter((p) => p.day !== today && p.day !== add(today, -1));
        const h = buildInsightsHistory({ daily, media: [], today });
        const s = h.summaries[range];
        assert.ok(s.partial);
        // The k reported days against the previous period's first k days (Product Designer, 2026-12-18).
        const pct = Math.round(((100 - 80) / 80) * 100);
        assert.equal(s.reachChangePercent, pct);
        assert.equal(s.alignedPrevious?.days, days - 1);
        const end = add(today, -2);
        const start = add(today, -days);
        const pFrom = add(start, -days);
        const pTo = add(pFrom, days - 2);
        const withYear = (d: string) => `${md(d)}${d.slice(0, 4) !== today.slice(0, 4) ? `, ${d.slice(0, 4)}` : ""}`;
        const out = insightsSentence({ summary: s, days, today, postsInRange: clearPosts });
        assert.equal(
          out.lead,
          `Your daily reach added up to ${(100 * (days - 1)).toLocaleString("en-US")} from ${withYear(start)} to ${md(end)}, ${pct}% more than ${withYear(pFrom)} to ${md(pTo)}.`,
        );
        assert.equal(reachTileLine(s, range, today), `${withYear(start)} to ${md(end)} · +${pct}% vs ${withYear(pFrom)} to ${md(pTo)}`, "tile agrees");
        assert.ok(out.rest, "the lead states the rise, so the clear driver is named");
      });
      it(`${range}: a real past gap — counted as missing, never filled, no comparison`, () => {
        const gap = add(today, -5);
        const daily = rows(today, { current: 100, previous: 80, days: days - 1, stored: (d) => d !== gap });
        const s = buildInsightsHistory({ daily, media: [], today }).summaries[range];
        assert.equal(s.reach, 100 * (days - 1), "the gap is not filled");
        const out = insightsSentence({ summary: s, days, today, postsInRange: clearPosts });
        assert.match(out.lead, /, with 1 day missing\.$/);
        assert.equal(out.rest, null);
      });
      it(`${range}: no previous period (history shorter than the range) — no comparison`, () => {
        const daily = rows(today, { current: 100, previous: 100, days: days - 1, history: Math.min(days - 2, 20) });
        const s = buildInsightsHistory({ daily, media: [], today }).summaries[range];
        assert.equal(s.previousReach, null);
        const out = insightsSentence({ summary: s, days, today, postsInRange: clearPosts });
        assert.doesNotMatch(out.lead, /%/);
        assert.equal(out.rest, null);
      });
    }
  });
}

describe("small base (PERCENT_MIN_BASE = 30, lib/percent.ts)", () => {
  const today = "2026-12-15";
  it("no percent on a previous total under 30: plain lead, tile says Up from, no driver", () => {
    const daily = rows(today, { current: 2, previous: 0, days: 6 }).map((p, i) => (p.day < add(today, -6) && i % 7 === 0 ? { ...p, reach: 1 } : p));
    const s = buildInsightsHistory({ daily, media: [], today }).summaries["7d"];
    assert.ok(s.previousReach != null && s.previousReach < 30);
    assert.equal(s.reachChangePercent, null);
    const out = insightsSentence({ summary: s, days: 7, today, postsInRange: clearPosts });
    assert.equal(out.lead, "Your daily reach added up to 14 over the last 7 days.");
    assert.equal(out.rest, null);
    assert.match(reachTileLine(s, "7d", today)!, /^Up from \d+ the 7 days before$/);
  });
});

describe("the Randy fixture: 97 followers, 2 old posts, yesterday pending, today in progress", () => {
  for (const at of ["early", "late"] as const) {
    it(`Central ${at}: partial totals with dates, no percent, no post named, nothing from followers`, () => {
      const now = new Date(RANDY_AT_PRESETS[at]!);
      const today = snapshotToday(now);
      const h = buildInsightsHistory({ daily: dailyPoints(lowPreviewDaily(now)), media: [], today });
      // Under 100 (insights-view followersUnder100): no daily follower numbers in the fixture.
      assert.ok(PREVIEW_LOW_FOLLOWERS < 100 && !(h.followersDaily ?? []).some((p) => p.reach != null));
      for (const range of INSIGHTS_RANGES) {
        const s = h.summaries[range];
        const out = insightsSentence({ summary: s, days: RANGE_DAYS[range], today, postsInRange: [] });
        assert.equal(out.rest, null);
        assert.doesNotMatch(out.lead, /%|follower/);
        if (s.reach != null) {
          assert.ok(out.lead.includes(s.reach.toLocaleString("en-US")), "the lead's total is the tile's");
          assert.equal(compactCount(s.reach), s.reach.toLocaleString("en-US"), "small totals read the same on the tile");
          assert.match(out.lead, new RegExp(`to ${md(add(today, -2))}\\.$`), "ends on the last reported day");
        }
      }
      assert.equal(insightsSentence({ summary: h.summaries["30d"], days: 30, today, postsInRange: [] }).lead, `Your daily reach added up to 8 from ${md(add(today, -30))} to ${md(add(today, -2))}.`);
    });
  }
});

describe("clearly drove it (DRIVER_RULE)", () => {
  it("states the rule", () => {
    assert.deepEqual({ ...DRIVER_RULE }, { minChangePercent: 10, minPosts: 3, timesOthersMedian: 2, timesRunnerUp: 1.5 });
  });
  it("names the top post when every condition holds", () => {
    assert.deepEqual(jumpDriver(clearPosts, 38), { kind: "Reel", caption: "Five breakfast tacos under $4", id: "top" });
  });
  it("nothing stands out → null", () => {
    assert.equal(jumpDriver(clearPosts, 9), null, "rise under 10%");
    assert.equal(jumpDriver(clearPosts, -20), null, "reach down");
    assert.equal(jumpDriver(clearPosts, null), null, "no stated percent");
    assert.equal(jumpDriver([post("a", 6400), post("b", 900)], 38), null, "fewer than 3 posts with reach");
    assert.equal(jumpDriver([post("a", 6400), post("b", 900), post("c", null), post("d", null)], 38), null, "posts without Insights don't count");
    assert.equal(jumpDriver([post("a", 1900), post("b", 1000), post("c", 1000)], 38), null, "under 2× the others' median");
    assert.equal(jumpDriver([post("a", 6400), post("b", 5000), post("c", 1000), post("d", 900)], 38), null, "two posts did well: under 1.5× the runner-up");
  });
  it("no caption → the kind alone; a carousel is named as one", () => {
    const out = insightsSentence({
      summary: { days: 7, reach: 1000, previousReach: 500, reachChangePercent: 100, newFollowers: null, posts: 4, missingDays: 0, partial: null, mostMissing: false },
      days: 7,
      today: "2026-12-15",
      postsInRange: [post("a", 6400, { caption: null, media_type: "CAROUSEL", product_type: "FEED" }), post("b", 900), post("c", 1000)],
    });
    assert.equal(out.lead, "Your daily reach added up to 1,000 over the last 7 days, 100% more than the 7 days before.");
    assert.equal(out.rest, "Most of the jump came from one carousel.");
    assert.equal(out.driverPostId, "a");
  });
});

describe("like with like (COMPARE_REPORTED_DAYS, on since 2026-12-18)", () => {
  const today = "2026-12-15";
  it("is on", () => assert.equal(COMPARE_REPORTED_DAYS, true));
  it("day 1 against day 1: k reported days vs the previous period's first k days", () => {
    const values = new Map<string, number>();
    for (let i = 0; i < 80; i++) values.set(add(today, -i), i < 31 ? 100 : 50);
    const from = add(today, -29);
    const to = add(today, -2);
    const a = alignedPreviousReach((d) => values.get(d), from, to, 30, today);
    assert.deepEqual(a, { days: 28, from: add(from, -30), to: add(from, -3), previousReach: 50 * 28 });
  });
  it("null when either side has a gap or the previous side is before the history", () => {
    const values = new Map<string, number>();
    for (let i = 0; i < 80; i++) values.set(add(today, -i), 10);
    values.delete(add(today, -40));
    assert.equal(alignedPreviousReach((d) => values.get(d), add(today, -29), add(today, -2), 30, today), null);
    assert.equal(alignedPreviousReach((d) => values.get(d), add(today, -6), add(today, -2), 7, today)?.days, 5);
    assert.equal(alignedPreviousReach((d) => (d >= add(today, -10) ? 10 : undefined), add(today, -6), add(today, -2), 7, today), null);
  });
  it("on: a pending-only partial total compares and names the dates; tile and sentence agree", () => {
    const end = add(today, -1); // window end when today has no value
    const daily = rows(today, { current: 100, previous: 50, days: 7 }).filter((p) => p.day < add(today, -1));
    const s = rangeSummary({ daily, media: [], today: end, instagramToday: today, days: 7, compareReportedDays: true });
    assert.ok(s.partial && s.alignedPrevious);
    assert.equal(s.alignedPrevious.days, 6);
    assert.equal(s.reach, 600);
    assert.equal(s.previousReach, 300);
    assert.equal(s.reachChangePercent, 100);
    const out = insightsSentence({ summary: s, days: 7, today, postsInRange: clearPosts });
    assert.equal(out.lead, "Your daily reach added up to 600 from Dec 8 to Dec 13, 100% more than Dec 1 to Dec 6.");
    assert.equal(reachTileLine(s, "7d", today), "Dec 8 to Dec 13 · +100% vs Dec 1 to Dec 6");
    assert.ok(out.rest);
    // The default is on: the same comparison without the flag.
    assert.equal(rangeSummary({ daily, media: [], today: end, instagramToday: today, days: 7 }).reachChangePercent, 100);
    // Off: the same data never compares.
    const off = rangeSummary({ daily, media: [], today: end, instagramToday: today, days: 7, compareReportedDays: false });
    assert.equal(off.reachChangePercent, null);
    assert.equal(off.alignedPrevious, undefined);
  });
  it("on: a real gap still never compares", () => {
    const daily = rows(today, { current: 100, previous: 50, days: 7 }).filter((p) => p.day < add(today, -1) && p.day !== add(today, -4));
    const s = rangeSummary({ daily, media: [], today: add(today, -1), instagramToday: today, days: 7, compareReportedDays: true });
    assert.equal(s.reachChangePercent, null);
  });
});

describe("caption punctuation and cutting (QA, Wolverine 2026-12-18)", () => {
  it("adds a full stop only when the caption doesn't end a sentence", async () => {
    const { briefingOneReel } = await import("./copy");
    assert.equal(briefingOneReel("Reel", "Tacos for everyone!"), "Most of the jump came from one Reel: Tacos for everyone!");
    // Punctuation inside a closing quote or bracket already ends the sentence (QA 2026-12-18).
    assert.equal(briefingOneReel("Reel", "She said “best tacos ever!”"), "Most of the jump came from one Reel: She said “best tacos ever!”");
    assert.equal(briefingOneReel("Reel", 'Try "the one."'), 'Most of the jump came from one Reel: Try "the one."');
    assert.equal(briefingOneReel("Reel", "Tacos (again!)"), "Most of the jump came from one Reel: Tacos (again!)");
    assert.equal(briefingOneReel("Reel", "She said “best tacos”"), "Most of the jump came from one Reel: She said “best tacos”.");
    assert.equal(briefingOneReel("Reel", "Best soup."), "Most of the jump came from one Reel: Best soup.");
    assert.equal(briefingOneReel("Reel", "Is it soup?"), "Most of the jump came from one Reel: Is it soup?");
    assert.equal(briefingOneReel("Reel", "And then…"), "Most of the jump came from one Reel: And then…");
    assert.equal(briefingOneReel("Reel", "And then..."), "Most of the jump came from one Reel: And then...");
    assert.equal(briefingOneReel("Reel", "Soup"), "Most of the jump came from one Reel: Soup.");
    assert.equal(briefingOneReel("post", null), "Most of the jump came from one post.");
  });
  const graphemes = (s: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s), (x) => x.segment);
  for (const [name, emoji] of [["an emoji", "🌮"], ["a flag", "🇲🇽"], ["a skin-tone emoji", "👍🏽"], ["a family emoji", "👨‍👩‍👧"]] as const) {
    it(`never splits ${name} at the cut`, async () => {
      const { cutCaption } = await import("./insights-briefing");
      // The emoji sits on the 39th visible character, the last one kept.
      const caption = `${"a".repeat(38)}${emoji}${"b".repeat(10)}`;
      const out = cutCaption(caption)!;
      assert.equal(out, `${"a".repeat(38)}${emoji}…`);
      assert.equal(graphemes(out).length, 40);
      // One past the cut: dropped whole, never half.
      const after = cutCaption(`${"a".repeat(39)}${emoji}${"b".repeat(10)}`)!;
      assert.equal(after, `${"a".repeat(39)}…`);
      assert.ok(!/[\uD800-\uDBFF]…$/.test(after), "no lone surrogate before the ellipsis");
    });
  }
  it("trims trailing space before the ellipsis and keeps short captions whole", async () => {
    const { cutCaption } = await import("./insights-briefing");
    assert.equal(cutCaption(`${"a".repeat(38)}  more words here`), `${"a".repeat(38)}…`);
    assert.equal(cutCaption("Tacos 🌮 for 👍🏽"), "Tacos 🌮 for 👍🏽");
  });
});
