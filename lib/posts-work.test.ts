// Posts that did the work (Insights row 9, piece 4): the sort's data rules and the small numbers.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sharesPerThousandReached, timesTypical, topPosts, type BriefingPost } from "./insights-briefing";
import { POSTS_WORK_SHARES_LINE, postsWorkLine, postsWorkNone, sharesPerThousand } from "./copy";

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
