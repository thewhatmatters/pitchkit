import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  audienceBars,
  firstName,
  followerHistoryPoints,
  hasRates,
  kitSentence,
  type SentencePart,
} from "./kit-layout";

const text = (parts: SentencePart[]) => parts.map((p) => (typeof p === "string" ? p : p.strong)).join("");

describe("kit sentence", () => {
  it("builds every clause from stored numbers", () => {
    const parts = kitSentence({
      name: "Noor",
      followers: 18_400,
      typicalReach: 11_200,
      nonFollowerReachPercent: 71,
      audience: {
        gender: [
          { label: "F", percent: 64 },
          { label: "M", percent: 34 },
        ],
        age: [{ label: "25-34", percent: 46 }],
        city: [{ label: "Austin, Texas", percent: 38 }],
      },
    });
    assert.equal(
      text(parts),
      "18.4K people follow Noor on Instagram. A typical post reaches 11.2K people, and 71% of them don’t follow yet. Of those followers, 64% are women, 46% are 25–34 and 38% live in Austin.",
    );
    assert.ok(parts.some((p) => typeof p !== "string" && p.strong === "11.2K people"));
  });

  it("omits reach, non-follower and audience clauses when missing", () => {
    assert.equal(
      text(kitSentence({ name: "@sam", followers: 950, typicalReach: null, audience: { gender: [], age: [], city: [] } })),
      "950 people follow @sam on Instagram.",
    );
    assert.equal(
      text(kitSentence({ name: "Sam", followers: 2000, typicalReach: 800, audience: { gender: [{ label: "U", percent: 90 }] } })),
      "2K people follow Sam on Instagram. A typical post reaches 800 people.",
    );
  });

  it("first name falls back to the handle", () => {
    assert.equal(firstName("Noor Haddad", "noor"), "Noor");
    assert.equal(firstName("  ", "noor"), "@noor");
    assert.equal(firstName(null, "noor"), "@noor");
  });
});

describe("audience bars", () => {
  it("keeps 3 countries, 5 of the rest, labels gender and age", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ label: `C${i}`, percent: 30 - i }));
    assert.equal(audienceBars(rows, "country").length, 3);
    assert.equal(audienceBars(rows, "city").length, 5);
    assert.deepEqual(audienceBars([{ label: "F", percent: 63.6 }], "gender"), [
      { label: "Women", value: 63.6, valueLabel: "64%" },
    ]);
    assert.equal(audienceBars([{ label: "18-24", percent: 20 }], "age")[0]!.label, "18–24");
    assert.deepEqual(audienceBars([], "city"), []);
  });
});

describe("follower history", () => {
  it("needs two full months and plots each close on the next 1st", () => {
    assert.deepEqual(
      followerHistoryPoints([
        { month: "2026-11-01", followersEnd: 18_400, partial: false },
        { month: "2026-12-01", followersEnd: 18_600, partial: true },
      ]),
      [],
    );
    const points = followerHistoryPoints([
      { month: "2026-11-01", followersEnd: 18_400, partial: false },
      { month: "2026-10-01", followersEnd: 17_400, partial: false },
      { month: "2026-09-01", followersEnd: null, partial: false },
    ]);
    assert.deepEqual(
      points.map((p) => [p.date.toISOString().slice(0, 10), p.followers]),
      [
        ["2026-11-01", 17_400],
        ["2026-12-01", 18_400],
      ],
    );
  });
});

describe("rates", () => {
  it("shows the card only with at least one line", () => {
    assert.equal(hasRates(null), false);
    assert.equal(hasRates({ currency: "USD", validUntil: null, items: [], addOns: [] }), false);
    assert.equal(hasRates({ currency: "USD", validUntil: null, items: [{ name: "Reel", price: "$400" }], addOns: [] }), true);
  });
});
