import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { KIT_POSTS_LIKED, KIT_POSTS_LIKED_30D, KIT_POSTS_SAVED, KIT_POSTS_SAVED_30D } from "./copy";
import { assemblePublicKit, selectSixPosts } from "./kit";
import { inKitPostWindow, kitPostsLabel } from "./kit-posts";
import { formatPostedAtShort } from "./posted-at";
import { RANDY_AT_PRESETS, lowPreviewPosts } from "./preview-low-insights";
import type { Media } from "./schema";
import { seedOwnerMedia, seedUser } from "./seed";

const DAY = 86_400_000;
const NOW = new Date(RANDY_AT_PRESETS.mid!); // 2026-12-15 10:00 America/Chicago
const ago = (days: number, now = NOW) => new Date(now.getTime() - days * DAY).toISOString();
const post = (id: string, posted_at: string, saves: number | null = 3): Media =>
  ({ ...seedOwnerMedia[0]!, id, posted_at, saves, reach: saves == null ? null : 90 }) as Media;

describe("kit Recent posts: the label never claims a window the posts don't meet", () => {
  it("all posts older than 30 days (the Randy fixture): no window, and the year-old post keeps its year", () => {
    const posts = lowPreviewPosts(seedOwnerMedia, NOW);
    assert.ok(posts.every((p) => !inKitPostWindow(p, NOW)));
    const kit = assemblePublicKit(seedUser!, posts, NOW)!;
    assert.equal(kit.posts.length, 2, "selectSixPosts still fills from older posts");
    assert.equal(kitPostsLabel(kit.posts, NOW), KIT_POSTS_SAVED);
    assert.equal(KIT_POSTS_SAVED, "Most saved posts");
    const dates = posts.map((p) => formatPostedAtShort(p.posted_at, NOW));
    assert.deepEqual(dates, ["Oct 31", "Dec 17, 2025"]);
  });

  it("some inside, some older: no window (the fill is older posts)", () => {
    const posts = selectSixPosts([post("a", ago(3)), post("b", ago(10)), post("c", ago(40)), post("d", ago(400))], NOW);
    assert.deepEqual(posts.map((p) => p.id).slice(0, 2).sort(), ["a", "b"], "in-window posts first");
    assert.equal(kitPostsLabel(posts, NOW), KIT_POSTS_SAVED);
  });

  it("every shown post inside: the window holds", () => {
    const posts = selectSixPosts([1, 2, 3, 4, 5, 6, 7].map((d) => post(`p${d}`, ago(d))), NOW);
    assert.equal(posts.length, 6);
    assert.equal(kitPostsLabel(posts, NOW), KIT_POSTS_SAVED_30D);
    assert.equal(KIT_POSTS_SAVED_30D, "Most saved, last 30 days");
  });

  it("two posts, both inside: the window holds (fewer than six is fine)", () => {
    assert.equal(kitPostsLabel([post("a", ago(1)), post("b", ago(29))], NOW), KIT_POSTS_SAVED_30D);
  });

  it("no posts at all: the section is not drawn, and the label names no window", () => {
    assert.deepEqual(selectSixPosts([], NOW), []);
    assert.equal(kitPostsLabel([], NOW), KIT_POSTS_SAVED.replace("saved", "liked"));
    assert.equal(kitPostsLabel([], NOW), KIT_POSTS_LIKED);
    assert.match(readFileSync("components/kit-profile.tsx", "utf8"), /if \(posts\.length === 0\) return null;/);
  });

  it("no Instagram saves on the shown posts: the order falls to likes, so the label says liked", () => {
    assert.equal(kitPostsLabel([post("a", ago(2), null)], NOW), KIT_POSTS_LIKED_30D);
    assert.equal(kitPostsLabel([post("a", ago(50), null)], NOW), KIT_POSTS_LIKED);
  });

  for (const [zone, now] of [
    ["America/Chicago", new Date("2026-12-15T10:00:00-06:00")],
    ["UTC", new Date("2026-12-15T16:00:00Z")],
    ["America/Chicago, late (next UTC date)", new Date("2026-12-15T22:30:00-06:00")],
  ] as const) {
    it(`exactly at the 30-day boundary (${zone}): an instant, the same in every zone`, () => {
      const edge = post("edge", new Date(now.getTime() - 30 * DAY).toISOString());
      const past = post("past", new Date(now.getTime() - 30 * DAY - 1).toISOString());
      assert.equal(inKitPostWindow(edge, now), true);
      assert.equal(inKitPostWindow(past, now), false);
      assert.equal(kitPostsLabel([edge], now), KIT_POSTS_SAVED_30D);
      assert.equal(kitPostsLabel([edge, past], now), KIT_POSTS_SAVED);
      assert.deepEqual(selectSixPosts([past, edge], now).map((p) => p.id), ["edge", "past"]);
    });
  }

  it("the window is 30 × 24 hours, also across the US fall-back day", () => {
    const now = new Date("2026-11-15T10:00:00-06:00"); // CST; 30 days back is Oct 16, CDT
    assert.equal(inKitPostWindow(post("x", "2026-10-16T11:00:00-05:00"), now), true);
    assert.equal(inKitPostWindow(post("y", "2026-10-16T09:59:59-05:00"), now), false);
  });
});

describe("kit post dates keep the year unless it is this year", () => {
  it("drops the year in now's year, keeps it otherwise (UTC)", () => {
    assert.equal(formatPostedAtShort("2026-10-09T14:00:00.000Z", NOW), "Oct 9");
    assert.equal(formatPostedAtShort("2025-12-17T14:00:00.000Z", NOW), "Dec 17, 2025");
    assert.equal(formatPostedAtShort("not-a-date", NOW), "");
  });
  it("the kit uses it, and its label comes from kitPostsLabel (no hard-coded window)", () => {
    const src = readFileSync("components/kit-profile.tsx", "utf8");
    assert.match(src, /formatPostedAtShort\(post\.posted_at, now\)/);
    assert.match(src, /kitPostsLabel\(posts, now\)/);
    assert.doesNotMatch(src, /last 30 days/);
  });
});

describe("Kit page sentence: 'in the last 30 days' only for a whole 30-day total", () => {
  it("passes a partial 30-day reach as null (the sentence then names no window)", () => {
    assert.match(readFileSync("components/owner-workspace.tsx", "utf8"), /reach30: insightsHistory\.summaries\["30d"\]\.partial \? null :/);
  });
});
