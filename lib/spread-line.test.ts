import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { freshReachFollowType, lastPostWithShares, nonFollowerPhrase, spreadLine } from "./spread-line";

const NOW = new Date("2026-12-18T15:00:00Z");
const split = (follower: number, non_follower: number, until = "2026-12-17") => ({ follower, non_follower, since: "2026-11-20", until });
const post = (posted_at: string, shares: number | null) => ({ posted_at, shares });

describe("spread line (Insights shares line)", () => {
  it("both facts, as two sentences", () => {
    assert.equal(
      spreadLine({ posts: [post("2026-12-10T12:00:00Z", 14), post("2026-12-01T12:00:00Z", 30)], reachFollowType: split(250, 750), now: NOW }),
      "Your last post was shared 14 times. In the last 28 days, 3 of every 4 people your posts reached don’t follow you.",
    );
  });

  it("shares only, and once", () => {
    assert.equal(spreadLine({ posts: [post("2026-12-10T12:00:00Z", 1)], reachFollowType: null, now: NOW }), "Your last post was shared once.");
    assert.equal(spreadLine({ posts: [post("2026-12-10T12:00:00Z", 1_204)], reachFollowType: undefined, now: NOW }), "Your last post was shared 1,204 times.");
  });

  it("28-day share only", () => {
    assert.equal(
      spreadLine({ posts: [], reachFollowType: split(500, 500), now: NOW }),
      "In the last 28 days, half the people your posts reached don’t follow you.",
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
      "In the last 28 days, 9 of every 10 people your posts reached don’t follow you.",
    );
  });

  it("fractions round to the nearest named one, with the ends worded", () => {
    assert.equal(nonFollowerPhrase(10), "most people your posts reached already follow you");
    assert.equal(nonFollowerPhrase(19.9), "most people your posts reached already follow you");
    assert.equal(nonFollowerPhrase(22), "1 of every 4 people your posts reached doesn’t follow you");
    assert.equal(nonFollowerPhrase(31), "1 of every 3 people your posts reached doesn’t follow you");
    assert.equal(nonFollowerPhrase(47), "half the people your posts reached don’t follow you");
    assert.equal(nonFollowerPhrase(64), "2 of every 3 people your posts reached don’t follow you");
    assert.equal(nonFollowerPhrase(71), "3 of every 4 people your posts reached don’t follow you");
    assert.equal(nonFollowerPhrase(79), "4 of every 5 people your posts reached don’t follow you");
    assert.equal(nonFollowerPhrase(93), "9 of every 10 people your posts reached don’t follow you");
    assert.equal(nonFollowerPhrase(96), "almost everyone your posts reached doesn’t follow you");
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
    assert.match(card, /whoSawNotFollowing\(compactCount\(split\.non_follower\)\)/);
    assert.match(card, /whoSawFollowers\(compactCount\(split\.follower\)\)/);
    assert.match(card, /WHO_SAW_WINDOW/);
    assert.doesNotMatch(card, /reach \*|\* pct|\/ 100\)/, "no estimated count");
    const copy = await import("./copy");
    assert.equal(copy.WHO_SAW_WINDOW, "Last 28 days");
  });
});
