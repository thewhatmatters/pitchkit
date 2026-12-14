import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cutCaption,
  jumpDriver,
  largestAgeBand,
  percentChange,
  postsInWindow,
  signedPercent,
  signedPoints,
  timesTypical,
  topPosts,
  type BriefingPost,
} from "./insights-briefing";

const post = (over: Partial<BriefingPost>): BriefingPost => ({
  id: "p",
  posted_at: "2026-12-10T12:00:00Z",
  media_type: "VIDEO",
  product_type: "REELS",
  caption: "Five breakfast tacos under $4, made in one pan before school",
  reach: 1000,
  saves: 10,
  shares: 2,
  like_count: 1,
  comments_count: 1,
  r2_key: "k",
  permalink: "https://instagram.com/p/x",
  ...over,
});
const now = new Date("2026-12-14T00:00:00Z");

describe("insights briefing", () => {
  it("windows posts by range and the period before", () => {
    const posts = [post({ id: "a" }), post({ id: "b", posted_at: "2026-12-01T00:00:00Z" })];
    assert.deepEqual(postsInWindow(posts, 7, now).map((p) => p.id), ["a"]);
    assert.deepEqual(postsInWindow(posts, 7, now, 1).map((p) => p.id), ["b"]);
    assert.deepEqual(postsInWindow(posts, 30, now).map((p) => p.id), ["a", "b"]);
  });

  it("cuts captions at 40 characters", () => {
    assert.ok(cutCaption("Five breakfast tacos under $4, made in one pan")!.length <= 40);
    assert.equal(cutCaption("  "), null);
    assert.equal(cutCaption("Short one"), "Short one");
  });

  it("names the jump only when reach is up and one post reached 2× typical", () => {
    const posts = [post({ reach: 6400 }), post({ id: "b", reach: 900 })];
    assert.deepEqual(jumpDriver(posts, 2000, 38), { kind: "Reel", caption: "Five breakfast tacos under $4, made in…" });
    assert.equal(jumpDriver(posts, 2000, -5), null);
    assert.equal(jumpDriver(posts, 2000, null), null);
    assert.equal(jumpDriver(posts, 4000, 38), null);
  });

  it("writes change lines with sign and words", () => {
    assert.equal(signedPercent(percentChange(138, 100)!), "+38%");
    assert.equal(signedPercent(-9), "−9%");
    assert.equal(percentChange(5, 0), null);
    assert.equal(signedPoints(0.046, 0.05), "−0.4 pts");
    assert.equal(signedPoints(0.05, null), null);
    assert.equal(timesTypical(6400, 2000), "3.2");
  });

  it("ranks posts by the chosen number", () => {
    const posts = [post({ id: "a", saves: 3 }), post({ id: "b", saves: 9 }), post({ id: "c", saves: null })];
    assert.deepEqual(topPosts(posts, "saves").map((p) => p.id), ["b", "a"]);
  });

  it("says half only when the largest age band is about half", () => {
    assert.deepEqual(largestAgeBand([{ label: "25-34", percent: 51 }, { label: "18-24", percent: 20 }]), { band: "25–34", percent: 51, half: true });
    assert.equal(largestAgeBand([{ label: "25-34", percent: 38 }])!.half, false);
    assert.equal(largestAgeBand([]), null);
  });
});
