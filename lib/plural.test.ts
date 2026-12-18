import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { kitSentence } from "./kit-layout";
import { countLabel, plural } from "./plural";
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
