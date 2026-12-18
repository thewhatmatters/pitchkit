import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { freshReachFollowType, lastPostWithShares, nonFollowerPercent, spreadLine, whoSawView } from "./spread-line";

const NOW = new Date("2026-12-18T15:00:00Z");
const split = (follower: number, non_follower: number, until = "2026-12-17") => ({ follower, non_follower, since: "2026-11-20", until });
const post = (posted_at: string, shares: number | null) => ({ posted_at, shares });

describe("spread line (Insights shares line)", () => {
  it("both facts, as two sentences", () => {
    assert.equal(
      spreadLine({ posts: [post("2026-12-10T12:00:00Z", 14), post("2026-12-01T12:00:00Z", 30)], reachFollowType: split(250, 750), now: NOW }),
      "Your last post was shared 14 times. In the last 28 days, 75% of the people your posts reached don’t follow you.",
    );
  });

  it("shares only, and once", () => {
    assert.equal(spreadLine({ posts: [post("2026-12-10T12:00:00Z", 1)], reachFollowType: null, now: NOW }), "Your last post was shared once.");
    assert.equal(spreadLine({ posts: [post("2026-12-10T12:00:00Z", 1_204)], reachFollowType: undefined, now: NOW }), "Your last post was shared 1,204 times.");
  });

  it("28-day share only", () => {
    assert.equal(
      spreadLine({ posts: [], reachFollowType: split(500, 500), now: NOW }),
      "In the last 28 days, 50% of the people your posts reached don’t follow you.",
    );
  });

  it("neither: no line (the 97-follower account: no follow-type split, no shares)", () => {
    assert.equal(spreadLine({ posts: [post("2026-10-01T12:00:00Z", 0), post("2026-11-01T12:00:00Z", null)], reachFollowType: null, now: NOW }), null);
  });

  it("the last post is the newest with a shares number; one without a number is skipped, never 0", () => {
    const posts = [post("2026-12-18T10:00:00Z", null), post("2026-12-12T10:00:00Z", 6), post("2026-12-14T10:00:00Z", null)];
    assert.equal(lastPostWithShares(posts)?.shares, 6);
    assert.equal(spreadLine({ posts, reachFollowType: null, now: NOW }), "Your last post was shared 6 times.");
  });

  it("zero shares on the last post: no shares clause, no older post instead", () => {
    const posts = [post("2026-12-15T10:00:00Z", 0), post("2026-12-01T10:00:00Z", 40)];
    assert.equal(spreadLine({ posts, reachFollowType: null, now: NOW }), null);
    assert.equal(
      spreadLine({ posts, reachFollowType: split(100, 900), now: NOW }),
      "In the last 28 days, 90% of the people your posts reached don’t follow you.",
    );
  });

  it("the sentence prints the card's own rounded percent; under 20% and over 95% keep their sentences", () => {
    const line = (f: number, n: number) => spreadLine({ posts: [], reachFollowType: split(f, n), now: NOW });
    assert.equal(line(810, 190), "In the last 28 days, most people your posts reached already follow you.");
    assert.equal(line(800, 200), "In the last 28 days, 20% of the people your posts reached don’t follow you.");
    assert.equal(line(290, 710), "In the last 28 days, 71% of the people your posts reached don’t follow you.");
    assert.equal(line(50, 950), "In the last 28 days, 95% of the people your posts reached don’t follow you.");
    assert.equal(line(40, 960), "In the last 28 days, almost everyone your posts reached doesn’t follow you.");
  });

  it("the line and the card state one number: computed once", () => {
    for (const [f, n] of [[290, 710], [333, 667], [17_800, 43_600], [10, 20], [1, 2_000], [123, 457]] as const) {
      const s = split(f, n);
      const view = whoSawView(s);
      assert.equal(view?.kind, "share");
      const pct = nonFollowerPercent(s);
      assert.equal(view?.kind === "share" ? view.percent : null, pct);
      const text = spreadLine({ posts: [], reachFollowType: s, now: NOW })!;
      if (pct >= 20 && pct <= 95) assert.ok(text.includes(`${pct}% of the people`), `${text} ≠ ${pct}%`);
    }
  });

  it("a split that stopped refreshing is not the last 28 days", () => {
    assert.ok(freshReachFollowType(split(1, 3, "2026-12-15"), NOW));
    assert.equal(freshReachFollowType(split(1, 3, "2026-12-14"), NOW), null);
    assert.equal(freshReachFollowType(split(0, 0), NOW), null);
    assert.equal(freshReachFollowType({ follower: 1 }, NOW), null);
  });

  it("never words cause and effect or reposts", () => {
    const line = spreadLine({ posts: [post("2026-12-10T12:00:00Z", 14)], reachFollowType: split(250, 750), now: NOW })!;
    for (const word of ["because", " so ", "brought", "repost", "viral"]) assert.ok(!line.includes(word), word);
  });
});

describe("Who saw card prints Instagram's own 28-day counts (2026-12-18)", () => {
  it("no product of a reach sum and a share; the counts come from the follow-type split, labelled 28 days", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "components/shell/insights-briefing.tsx"), "utf8");
    const card = src.slice(src.indexOf("export function WhoSawCard"), src.indexOf("export function SpreadLine"));
    assert.match(card, /whoSawNotFollowing\(compactCount\(view\.notFollowing\)\)/);
    assert.match(card, /whoSawFollowers\(compactCount\(view\.followers\)\)/);
    assert.match(card, /WHO_SAW_WINDOW/);
    assert.doesNotMatch(card, /reach \*|\* pct|\/ 100\)/, "no estimated count");
    const copy = await import("./copy");
    assert.equal(copy.WHO_SAW_WINDOW, "Last 28 days");
  });
});

describe("small base: a follow-type split under PERCENT_MIN_BASE (Randy's real account, 2026-12-18)", async () => {
  const { PERCENT_MIN_BASE } = await import("./percent");
  const { whoSawView } = await import("./spread-line");
  const sharesPost = [post("2026-12-10T12:00:00Z", 2)];

  it("reuses the Insights percent floor (30)", () => {
    assert.equal(PERCENT_MIN_BASE, 30);
  });

  it("Randy's 5 not following / 3 followers: no ratio sentence; the card shows the two counts alone", () => {
    assert.equal(spreadLine({ posts: sharesPost, reachFollowType: split(3, 5), now: NOW }), "Your last post was shared 2 times.");
    assert.equal(spreadLine({ posts: [], reachFollowType: split(3, 5), now: NOW }), null);
    assert.deepEqual(whoSawView(split(3, 5)), { kind: "counts", notFollowing: 5, followers: 3 });
  });

  it("just under the floor (29): counts only, no ratio sentence", () => {
    assert.equal(spreadLine({ posts: [], reachFollowType: split(10, 19), now: NOW }), null);
    assert.deepEqual(whoSawView(split(10, 19)), { kind: "counts", notFollowing: 19, followers: 10 });
  });

  it("exactly at the floor (30): the share, as before", () => {
    assert.equal(
      spreadLine({ posts: [], reachFollowType: split(10, 20), now: NOW }),
      "In the last 28 days, 67% of the people your posts reached don’t follow you.",
    );
    assert.deepEqual(whoSawView(split(10, 20)), { kind: "share", percent: 67, notFollowing: 20, followers: 10 });
  });

  it("just over the floor (31): the share, as before", () => {
    assert.equal(
      spreadLine({ posts: [], reachFollowType: split(10, 21), now: NOW }),
      "In the last 28 days, 68% of the people your posts reached don’t follow you.",
    );
    assert.deepEqual(whoSawView(split(10, 21)), { kind: "share", percent: 68, notFollowing: 21, followers: 10 });
  });

  it("no split, or an empty one: no card", () => {
    assert.equal(whoSawView(null), null);
    assert.equal(whoSawView(split(0, 0)), null);
  });

  it("the card's small-base branch has no percent, bar or brands line", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "components/shell/insights-briefing.tsx"), "utf8");
    const counts = src.slice(src.indexOf('if (view.kind === "counts")'), src.indexOf("return (\n    <BriefCard title={WHO_SAW_TITLE} end={end}>\n      <p data-who-saw=\"share\""));
    assert.match(counts, /WHO_SAW_SMALL_BASE\.notFollowing/);
    assert.match(counts, /WHO_SAW_SMALL_BASE\.followers/);
    assert.match(counts, /WHO_SAW_SMALL_BASE\.helper/);
    assert.match(counts, /<DescriptionList/);
    const code = counts.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    assert.doesNotMatch(code, /<Meter|WHO_SAW_LINE|percent|%/);
  });

  it("the Randy-like fixture carries the real-shaped small split", async () => {
    const { lowPreviewReachFollowType } = await import("./preview-low-insights");
    const s = lowPreviewReachFollowType(NOW);
    assert.equal(s.follower, 3);
    assert.equal(s.non_follower, 5);
    assert.equal(s.until, "2026-12-17");
  });
});
