import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import * as copy from "./copy";
import { assemblePublicKit, selectKitPosts, selectSixPosts } from "./kit";
import { inKitPostWindow, kitPostDate, kitPostsHeading, kitPostsPick } from "./kit-posts";
import { kitFixturePosts } from "./preview-kit-posts";
import { RANDY_AT_PRESETS, lowPreviewPosts } from "./preview-low-insights";
import type { Media } from "./schema";
import { seedOwnerMedia, seedUser } from "./seed";
import { todaySentence } from "./shell-today";

const DAY = 86_400_000;
const NOW = new Date(RANDY_AT_PRESETS.mid!); // 2026-12-15 10:00 America/Chicago
const ago = (days: number, now = NOW) => new Date(now.getTime() - days * DAY).toISOString();
const post = (id: string, posted_at: string, saves: number | null = 3): Media =>
  ({ ...seedOwnerMedia[0]!, id, posted_at, saves, reach: saves == null ? null : 90 }) as Media;
const heading = (media: Media[], now = NOW) => {
  const { posts, pick } = selectKitPosts(media, now);
  return { ...kitPostsHeading(posts, pick, now), pick, posts };
};

describe("kit posts: title and label follow the real selection (Product Designer, 2026-12-15)", () => {
  it("strings as written", () => {
    assert.equal(copy.KIT_POSTS_TITLE_RECENT, "Recent posts");
    assert.equal(copy.KIT_POSTS_TITLE, "Posts");
    assert.equal(copy.KIT_POSTS_SAVED_30D, "Most saved, last 30 days");
    assert.equal(copy.KIT_POSTS_LIKED_30D, "Most liked, last 30 days");
    assert.equal(copy.KIT_POSTS_SAVED, "Most saved");
    assert.equal(copy.KIT_POSTS_LIKED, "Most liked");
  });

  it("all posts older than 30 days, every post shown (the Randy fixture, 2 posts): Posts, no label, Dec 2025", () => {
    const h = heading(lowPreviewPosts(seedOwnerMedia, NOW));
    assert.equal(h.pick, "all");
    assert.deepEqual([h.title, h.label], ["Posts", null]);
    assert.deepEqual(h.posts.map((p) => kitPostDate(p.posted_at, NOW)), ["Oct 31", "Dec\u00a02025"]);
  });

  it("all posts older than 30 days, more than six: ranked across all posts → Posts, Most saved", () => {
    const media = [40, 50, 60, 70, 80, 90, 100, 400].map((d, i) => post(`o${i}`, ago(d), i));
    const h = heading(media);
    assert.equal(h.pick, "ranked");
    assert.deepEqual([h.title, h.label], ["Posts", "Most saved"]);
    assert.ok(!h.posts.some((p) => p.id === "o0" || p.id === "o1"), "the two least saved are left out");
  });

  it("every post inside, more than six: ranking left some out → Recent posts, Most saved, last 30 days (kit-ranked fixture)", () => {
    const h = heading(kitFixturePosts(seedOwnerMedia, "kit-ranked", NOW));
    assert.equal(h.pick, "recent");
    assert.deepEqual([h.title, h.label], ["Recent posts", "Most saved, last 30 days"]);
    assert.equal(h.posts.length, 6);
  });

  it("every post inside, six or fewer: nothing left out → Recent posts, no label", () => {
    const h = heading([post("a", ago(1)), post("b", ago(29))]);
    assert.deepEqual([h.pick, h.title, h.label], ["all", "Recent posts", null]);
  });

  it("mixed (some recent, older fill), more than six: Posts, no label (kit-mixed fixture)", () => {
    const h = heading(kitFixturePosts(seedOwnerMedia, "kit-mixed", NOW));
    assert.equal(h.pick, "mixed");
    assert.deepEqual([h.title, h.label], ["Posts", null]);
    assert.equal(h.posts.filter((p) => inKitPostWindow(p, NOW)).length, 3, "every recent post shows first");
  });

  it("six or more recent among more posts, older left out: still the recent ranking", () => {
    const media = [...[1, 2, 3, 4, 5, 6].map((d) => post(`r${d}`, ago(d))), post("old", ago(90), 99)];
    assert.deepEqual([heading(media).pick, heading(media).label], ["recent", "Most saved, last 30 days"]);
  });

  it("no posts at all: nothing is drawn", () => {
    assert.deepEqual(selectSixPosts([], NOW), []);
    assert.equal(kitPostsPick(0, 0), "all");
    assert.match(readFileSync("components/kit-profile.tsx", "utf8"), /if \(posts\.length === 0\) return null;/);
  });

  it("no saves and no reach on the shown posts: likes did the ranking → Most liked", () => {
    const recent = [1, 2, 3, 4, 5, 6, 7].map((d, i) => ({ ...post(`l${d}`, ago(d), null), like_count: i }));
    assert.equal(heading(recent).label, "Most liked, last 30 days");
    const older = [40, 50, 60, 70, 80, 90, 100].map((d, i) => ({ ...post(`k${d}`, ago(d), null), like_count: i }));
    assert.equal(heading(older).label, "Most liked");
  });

  it("no saves but reach decided the order (QA probe: 8 older, reach rising, likes falling): no label", () => {
    const media = Array.from({ length: 8 }, (_, i) => ({
      ...post(`q${i}`, ago(40 + i), null),
      reach: 100 + i * 50,
      like_count: 100 - i * 10,
    }));
    const h = heading(media);
    assert.equal(h.pick, "ranked");
    assert.deepEqual(h.posts.map((p) => p.id), ["q7", "q6", "q5", "q4", "q3", "q2"], "reach ordered them, not likes");
    assert.deepEqual([h.title, h.label], ["Posts", null]);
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
      assert.equal(kitPostsHeading([edge], "all", now).title, "Recent posts");
      assert.equal(kitPostsHeading([edge, past], "all", now).title, "Posts");
      assert.deepEqual(selectSixPosts([past, edge], now).map((p) => p.id), ["edge", "past"]);
    });
  }

  it("the window is 30 × 24 hours, also across the US fall-back day", () => {
    const now = new Date("2026-11-15T10:00:00-06:00");
    assert.equal(inKitPostWindow(post("x", "2026-10-16T11:00:00-05:00"), now), true);
    assert.equal(inKitPostWindow(post("y", "2026-10-16T09:59:59-05:00"), now), false);
  });

  it("one instant per page: the kit carries the one its posts were chosen at, and every route passes it", () => {
    const kit = assemblePublicKit(seedUser!, lowPreviewPosts(seedOwnerMedia, NOW), NOW)!;
    assert.equal(kit.postsAt, NOW.toISOString());
    assert.equal(kit.postsPick, "all");
    assert.match(readFileSync("lib/public-kit-view.ts", "utf8"), /postsAt: kit\.postsAt/);
    const pitch = readFileSync("app/k/[handle]/[slug]/page.tsx", "utf8");
    assert.match(pitch, /postsAt=\{kit\.postsAt\}/);
    assert.doesNotMatch(pitch, /now=\{new Date\(\)\}/);
  });
});

describe("kit post dates: month and day this year, month and year otherwise (America/Los_Angeles)", () => {
  it("this year keeps the day; another year is month and year only", () => {
    assert.equal(kitPostDate("2026-10-31T18:00:00.000Z", NOW), "Oct 31");
    assert.equal(kitPostDate("2025-12-17T16:00:00.000Z", NOW), "Dec\u00a02025");
    assert.equal(kitPostDate("not-a-date", NOW), "");
  });
  it("New Year: 6 pm Central Dec 31 is still Dec 31 in Pacific, so a December post is this year", () => {
    const now = new Date("2026-12-31T18:00:00-06:00"); // Jan 1 00:00 UTC
    assert.equal(kitPostDate("2026-12-05T18:00:00.000Z", now), "Dec 5");
  });
  it("New Year: midnight Pacific turns the year", () => {
    const before = new Date("2026-12-31T23:59:59-08:00");
    const after = new Date("2027-01-01T00:00:00-08:00");
    assert.equal(kitPostDate("2026-12-05T18:00:00.000Z", before), "Dec 5");
    assert.equal(kitPostDate("2026-12-05T18:00:00.000Z", after), "Dec\u00a02026");
  });
  it("New Year: Jan 1 00:00 UTC is still the old year in Pacific; a post at that instant is Dec 31", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    assert.equal(kitPostDate("2027-01-01T00:00:00Z", now), "Dec 31");
    assert.equal(kitPostDate("2026-06-01T18:00:00Z", now), "Jun 1");
  });
  it("the kit card uses it with the posts' own instant", () => {
    const src = readFileSync("components/kit-profile.tsx", "utf8");
    assert.match(src, /kitPostDate\(post\.posted_at, now\)/);
    assert.match(src, /kitPostsHeading\(posts, pick, now\)/);
    assert.match(src, /const now = new Date\(at\);/);
    assert.doesNotMatch(src, /last 30 days/);
  });
});

describe("Typical reach context", () => {
  it("singular for one post", () => {
    assert.match(readFileSync("components/kit-profile.tsx", "utf8"), /postCount === 1 \? "post" : "posts"/);
  });
});

describe("Kit page first sentence: daily reach, never people", () => {
  const base = { variant: "first" as const, firstName: "Randy", posts: [], typicalReach: null, reach7: null, now: NOW };
  it("a whole 30-day total", () => {
    assert.equal(
      todaySentence({ ...base, reach30: 9 }),
      "You’re connected, Randy. Your daily reach added up to 9 over the last 30 days, and your kit already says so.",
    );
  });
  it("a partial total uses the Insights dates (and missing days)", () => {
    assert.equal(
      todaySentence({ ...base, reach30: 8, reach30Partial: { start: "Nov 15", end: "Dec 13", missing: 0 } }),
      "You’re connected, Randy. Your daily reach added up to 8 from Nov 15 to Dec 13, and your kit already says so.",
    );
    assert.equal(
      todaySentence({ ...base, reach30: 8, reach30Partial: { start: "Nov 15", end: "Dec 13", missing: 1 } }),
      "You’re connected, Randy. Your daily reach added up to 8 from Nov 15 to Dec 13, with 1 day missing, and your kit already says so.",
    );
  });
  it("no total: no number", () => {
    assert.equal(todaySentence({ ...base, reach30: null }), "You’re connected, Randy. Your kit is live and already says what Instagram shows.");
  });
  it("the owner page takes the 30-day dates from the same coverage as Insights", () => {
    assert.match(readFileSync("components/owner-workspace.tsx", "utf8"), /reach30Partial: rangePartial\(insightsHistory, "30d"\)/);
    assert.doesNotMatch(readFileSync("lib/copy.ts", "utf8"), /reached \$\{reach\} people/);
  });
});

describe("post cards in a row stay aligned when an eyebrow wraps", () => {
  it("each card's header, image and footer are subgrid rows of the list", () => {
    const src = readFileSync("components/kit-profile.tsx", "utf8");
    assert.match(src, /<li key=\{post\.id\} className="row-span-3 grid min-w-0 grid-rows-subgrid">/);
    assert.match(src, /<Card as="article" variant="outlined" shape="rounded" className="row-span-3 grid grid-rows-subgrid">/);
  });
});
