// Posts that did the work (Insights row 9, piece 4): the sort's data rules and the small numbers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  SHARES_RATE_MIN_REACH,
  TYPICAL_MIN_POSTS,
  postTileDetail,
  postsInWindow,
  sharesPerThousandReached,
  timesTypical,
  topPosts,
  type BriefingPost,
} from "./insights-briefing";
import { POSTS_WORK_SHARES_LINE, postTileTimes, postsWorkLine, postsWorkNone, sharesPerThousand } from "./copy";
import { typicalFromPosts } from "./engagement";
import { RANGE_DAYS } from "./insights-range";
import { selectSixPosts } from "./kit";
import { RANDY_AT_PRESETS, lowPreviewDaily, lowPreviewPosts, lowPreviewVariant } from "./preview-low-insights";
import { seedOwnerMedia } from "./seed";
import { buildInsightsHistory, dailyPoints, snapshotToday } from "./week-rows";

const post = (id: string, over: Partial<BriefingPost>): BriefingPost =>
  ({
    id,
    posted_at: "2026-12-10T12:00:00Z",
    media_type: "IMAGE",
    product_type: "FEED",
    caption: id,
    r2_key: "",
    reach: null,
    saves: null,
    shares: null,
    like_count: 0,
    comments_count: 0,
    ...over,
  }) as BriefingPost;

describe("Posts that did the work: poster row rules", () => {
  it("a post with no number for the sort is left out of it, never ranked as 0", () => {
    const posts = [
      post("a", { reach: 900, saves: 12, shares: null }),
      post("b", { reach: 400, saves: null, shares: 3 }),
      post("c", { reach: null, saves: 40, shares: 0 }),
    ];
    assert.deepEqual(topPosts(posts, "reach").map((p) => p.id), ["a", "b"]);
    assert.deepEqual(topPosts(posts, "saves").map((p) => p.id), ["c", "a"]);
    assert.deepEqual(topPosts(posts, "shares").map((p) => p.id), ["b", "c"], "0 shares is a number; null is not");
  });

  it("top five only, highest first", () => {
    const posts = Array.from({ length: 8 }, (_, i) => post(`p${i}`, { reach: (i + 1) * 100 }));
    assert.deepEqual(topPosts(posts, "reach").map((p) => p.reach), [800, 700, 600, 500, 400]);
  });

  it("shares per 1,000 reached: the post's own shares over its own reach, worded by the spec", () => {
    assert.equal(sharesPerThousand(sharesPerThousandReached({ shares: 240, reach: 8_400 })!), "29 per 1,000 reached");
    assert.equal(sharesPerThousand(sharesPerThousandReached({ shares: 1, reach: 92 })!), "11 per 1,000 reached");
    assert.equal(sharesPerThousand(sharesPerThousandReached({ shares: 3, reach: 6_000 })!), "under 1 per 1,000 reached");
    assert.equal(sharesPerThousand(sharesPerThousandReached({ shares: 0, reach: 500 })!), "0 per 1,000 reached");
    assert.equal(sharesPerThousand(sharesPerThousandReached({ shares: 5_000, reach: 4_000 })!), "1,250 per 1,000 reached");
    assert.equal(sharesPerThousandReached({ shares: 4, reach: null }), null, "no reach: no small number, never estimated");
    assert.equal(sharesPerThousandReached({ shares: 4, reach: 0 }), null);
    assert.equal(sharesPerThousandReached({ shares: null, reach: 900 }), null);
  });

  it("times typical for reach and saves", () => {
    assert.equal(timesTypical(8_400, 3_000), "2.8");
    assert.equal(timesTypical(92, 91), "1");
    assert.equal(timesTypical(92, null), null);
  });

  it("section lines", () => {
    assert.equal(postsWorkLine("reach", "3K"), "Ranked by reach. Each shows how it did against your typical 3K.");
    assert.equal(postsWorkLine("saves", null), "Ranked by saves.");
    assert.equal(POSTS_WORK_SHARES_LINE, "Ranked by shares. The small number is shares for every 1,000 people reached.");
    assert.equal(postsWorkNone("shares"), "Instagram sent no shares numbers for the posts in this range.");
  });

  it("the tile picture: WMDS Media with the post type fallback, never a bare img", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(process.cwd(), "components/shell/insights-briefing.tsx"), "utf8");
    const row = src.slice(src.indexOf("export function PostsWork"));
    assert.match(row, /<Media[\s\S]*fallback=\{<PostTypeIcon post=\{post\} \/>\}/);
    assert.match(row, /publicObjectUrl\(post\.r2_key\) \|\| undefined/);
    assert.doesNotMatch(row, /<img /);
  });
});

describe("Posts that did the work: small base (as-built rules 2026-12-18)", () => {
  const basis = (posts: number) => ({ value: 1_000, posts });
  it("per 1,000 reached only on a post that reached 1,000 or more", () => {
    assert.equal(SHARES_RATE_MIN_REACH, 1000);
    assert.equal(postTileDetail({ reach: 999, saves: null, shares: 9 }, "shares", basis(0)), null);
    assert.deepEqual(postTileDetail({ reach: 1_000, saves: null, shares: 9 }, "shares", basis(0)), { kind: "shares", ratio: 9 });
    assert.deepEqual(postTileDetail({ reach: 1_001, saves: null, shares: 0 }, "shares", basis(0)), { kind: "shares", ratio: 0 });
    assert.equal(postTileDetail({ reach: null, saves: null, shares: 9 }, "shares", basis(9)), null);
  });
  it("× typical only when typical is the median of five posts or more", () => {
    assert.equal(TYPICAL_MIN_POSTS, 5);
    const p = { reach: 2_800, saves: 30, shares: null };
    assert.equal(postTileDetail(p, "reach", basis(4)), null);
    assert.deepEqual(postTileDetail(p, "reach", basis(5)), { kind: "times", times: "2.8" });
    assert.deepEqual(postTileDetail(p, "reach", basis(6)), { kind: "times", times: "2.8" });
    assert.equal(postTileDetail(p, "saves", { value: 10, posts: 4 }), null);
    assert.deepEqual(postTileDetail(p, "saves", { value: 10, posts: 5 }), { kind: "times", times: "3" });
    assert.equal(postTileDetail(p, "reach", { value: null, posts: 9 }), null);
  });
  it("a multiple that rounds to 1 reads about typical", () => {
    assert.equal(postTileTimes(timesTypical(1_040, 1_000)!), "about typical");
    assert.equal(postTileTimes(timesTypical(950, 1_000)!), "about typical");
    assert.equal(postTileTimes(timesTypical(1_050, 1_000)!), "1.1× typical");
    assert.equal(postTileTimes(timesTypical(940, 1_000)!), "0.9× typical");
  });
  it("the line drops its second sentence when no tile shows a detail", () => {
    const src = readSrc("components/shell/insights-briefing.tsx");
    assert.match(src, /!details\.some\(Boolean\)\s*\?\s*postsWorkLine\(word, null\)/);
    assert.equal(postsWorkLine("shares", null), "Ranked by shares.");
  });
  it("picture failed: no scrim, number in ink, detail muted", () => {
    const src = readSrc("components/shell/insights-briefing.tsx");
    const tile = src.slice(src.indexOf("function PostTile"));
    assert.match(tile, /failed \? "text-fg" : `\$\{TILE_SCRIM\} text-on-accent`/);
    assert.match(src, /const TILE_SCRIM =\s*"bg-\[linear-gradient\(to_top,var\(--color-overlay\)[^"]*var\(--color-overlay\)[^"]*\]"/);
    assert.match(tile, /failed \? "text-muted" : ""/);
    assert.match(tile, /onError=\{\(\) => setFailedSrc\(src \?\? null\)\}/);
  });
});

describe("Randy-like fixtures", () => {
  const now = new Date(RANDY_AT_PRESETS.early!);
  const today = snapshotToday(now);
  it("real shape: six posts, newest April 2024, none in any range; week rows count 0; typical is the median of 2", () => {
    const posts = lowPreviewPosts(seedOwnerMedia, now);
    assert.equal(posts.length, 6);
    assert.equal(posts[0]!.posted_at.slice(0, 10), "2024-04-28");
    for (const days of Object.values(RANGE_DAYS)) assert.equal(postsInWindow(posts, days, now).length, 0, `${days} days`);
    const h = buildInsightsHistory({ daily: dailyPoints(lowPreviewDaily(now)), media: posts, reachSeries: null, today });
    assert.ok(h.weeks.length > 0 && h.weeks.every((w) => w.posts === 0));
    const six = selectSixPosts(posts, now);
    assert.equal(six.filter((p) => p.reach != null && p.reach > 0).length, 2, "Typical reach: median of your last 2 posts");
    assert.equal(typicalFromPosts(six).typicalReach, 91);
  });
  it("randy-small: two posts in 90 days and Year, numbers alone (reach under 1,000, typical from 2 posts)", () => {
    assert.equal(lowPreviewVariant("randy-small"), "small");
    const posts = lowPreviewPosts(seedOwnerMedia, now, "in-range");
    assert.equal(postsInWindow(posts, 30, now).length, 0);
    for (const days of [90, 365]) {
      const inRange = postsInWindow(posts, days, now);
      assert.equal(inRange.length, 2);
      const typ = { value: typicalFromPosts(inRange).typicalReach, posts: 2 };
      for (const sort of ["reach", "saves", "shares"] as const)
        for (const p of topPosts(inRange, sort)) assert.equal(postTileDetail(p, sort, typ), null, `${days} ${sort}`);
    }
  });
});

function readSrc(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}
