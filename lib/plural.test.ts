import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { kitSentence } from "./kit-layout";
import { countLabel, plural } from "./plural";
import { todayFirstSentence } from "./copy";
import { compactCount } from "./kit-layout";
import { suggestRate } from "./rate-model";
import type { Media } from "./schema";
import { railSentence } from "./shell-today";

const text = (parts: ReturnType<typeof kitSentence>) =>
  parts.map((p) => (typeof p === "string" ? p : p.strong)).join("");

describe("plural: counts read right at 0, 1 and 2", () => {
  for (const [one, many] of [
    ["like", "likes"],
    ["comment", "comments"],
    ["save", "saves"],
    ["share", "shares"],
    ["view", "views"],
    ["post", "posts"],
    ["follower", "followers"],
    ["day", "days"],
    ["person", "people"],
  ] as const) {
    it(`${one} / ${many}`, () => {
      assert.equal(countLabel("0", 0, one, many), `0 ${many}`);
      assert.equal(countLabel("1", 1, one, many), `1 ${one}`);
      assert.equal(countLabel("2", 2, one, many), `2 ${many}`);
    });
  }

  it("the noun follows the real count, not the compact label", () => {
    assert.equal(countLabel("1K", 1000, "comment", "comments"), "1K comments");
    assert.equal(plural("follows", "follow", 1), "follows");
    assert.equal(plural("follows", "follow", 2), "follow");
  });
});

describe("kit and rail sentences", () => {
  it("kit sentence: 0, 1 and 2 followers; 1 and 2 people reached", () => {
    const base = { name: "Sam", typicalReach: null };
    assert.equal(text(kitSentence({ ...base, followers: 0 })), "0 people follow Sam on Instagram.");
    assert.equal(text(kitSentence({ ...base, followers: 1 })), "1 person follows Sam on Instagram.");
    assert.equal(text(kitSentence({ ...base, followers: 2 })), "2 people follow Sam on Instagram.");
    assert.match(text(kitSentence({ ...base, followers: 2, typicalReach: 1 })), /A typical post reaches 1 person\b/);
    assert.match(text(kitSentence({ ...base, followers: 2, typicalReach: 2 })), /A typical post reaches 2 people\b/);
  });

  it("rail sentence: 0, 1 and 2 followers; 1 person reached", () => {
    const base = { typicalReach: null, nonFollowerReachPercent: null };
    assert.equal(railSentence({ ...base, followers: 0 }), "0 followers on Instagram.");
    assert.equal(railSentence({ ...base, followers: 1 }), "1 follower on Instagram.");
    assert.equal(railSentence({ ...base, followers: 2 }), "2 followers on Instagram.");
    assert.equal(railSentence({ typicalReach: 1, nonFollowerReachPercent: null, followers: 5 }), "A typical post reaches 1 person.");
  });
});

describe("post counts use the helper (components can't render under this runner)", () => {
  it("kit posts, post rows and the identity strip never hard-code a plural noun after a count", () => {
    const kit = readFileSync("components/kit-profile.tsx", "utf8");
    assert.doesNotMatch(kit, /<\/span> (likes|comments)\b/);
    assert.match(kit, /plural\("comment", "comments", post\.comments_count\)/);
    assert.match(kit, /plural\("like", "likes", post\.like_count\)/);
    const grid = readFileSync("components/post-grid.tsx", "utf8");
    assert.doesNotMatch(grid, /\} (likes|comments|saves)`/);
    const strip = readFileSync("components/creator-identity-strip.tsx", "utf8");
    assert.doesNotMatch(strip, /\} followers`/);
  });
});

describe("typical saves, first-run reach, rate reasoning", () => {
  it("kit typical saves: 0 saves, 1 save, 1.5 saves, 2 saves", () => {
    const line = (n: number) => `${compactCount(n)} ${plural("save", "saves", n)} on a typical post`;
    assert.equal(line(0), "0 saves on a typical post");
    assert.equal(line(1), "1 save on a typical post");
    assert.equal(line(1.5), "1.5 saves on a typical post");
    assert.equal(line(2), "2 saves on a typical post");
    const kit = readFileSync("components/kit-profile.tsx", "utf8");
    assert.match(kit, /\{plural\("save", "saves", typicalSaves\)\} on a typical post/);
    assert.doesNotMatch(kit, /<\/span> saves on a typical post/);
  });

  it("first-run sentence: 0 people, 1 person, 2 people, 1,000 people", () => {
    assert.match(todayFirstSentence("Sam", "0"), /reached 0 people in/);
    assert.match(todayFirstSentence("Sam", "1"), /reached 1 person in/);
    assert.match(todayFirstSentence("Sam", "2"), /reached 2 people in/);
    assert.match(todayFirstSentence("Sam", "1,000"), /reached 1,000 people in/);
  });

  it("rate reasoning: median reach of 1 person, 2 people", () => {
    const now = new Date("2026-12-11T12:00:00.000Z");
    const reel = (id: number, reach: number): Media => ({
      id: `m${id}`, user_id: "u1", ig_media_id: `ig${id}`, permalink: "", posted_at: "2026-12-01T00:00:00.000Z",
      media_type: "VIDEO", product_type: "REELS", caption: null, r2_key: "k", like_count: 1, comments_count: 0,
      reach, saves: 0, shares: 0, impressions: null, fetched_at: "2026-12-11T00:00:00.000Z",
      insights_fetched_at: "2026-12-11T00:00:00.000Z", hidden_from_kit_at: null,
    });
    const reasoning = (reach: number) => {
      const s = suggestRate("reel", [1, 2, 3].map((i) => reel(i, reach)), now);
      assert.equal(s.status, "ok");
      return s.reasoning;
    };
    assert.match(reasoning(1), /median Reel reach of 1 person over/);
    assert.match(reasoning(2), /median Reel reach of 2 people over/);
  });
});
