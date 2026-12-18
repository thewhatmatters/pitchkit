import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { EMPTY_AUDIENCE, persistOwnerRateCard, readGraphSnapshot, writeGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import { normalizeRateCard, parseRatesBody, publicRates, type RateCard } from "./rate-card";
import {
  CPM_BANDS,
  engagementGuidance,
  engagementStep,
  rateRange,
  RATE_MODEL_PENDING_SIGNOFF,
  RATE_MODEL_VERSION,
  suggestRate,
  suggestRates,
} from "./rate-model";
import { buildRateCard, saveOwnerRates } from "./rates-route";
import type { Media, User } from "./schema";
import { seedOwnerMedia } from "./seed";
import { createMemorySqlStore, resetSqlStoreForTests, setSqlStoreForTests } from "./sql-store";
import { loadPublicKit } from "./store";

const NOW = new Date("2026-12-11T12:00:00.000Z");

function post(id: number, partial: Partial<Media>): Media {
  return {
    id: `m${id}`,
    user_id: "u1",
    ig_media_id: `ig${id}`,
    permalink: "",
    posted_at: "2026-12-01T00:00:00.000Z",
    media_type: "VIDEO",
    product_type: "REELS",
    caption: null,
    r2_key: "k",
    like_count: 100,
    comments_count: 10,
    reach: 10_000,
    saves: 50,
    shares: 10,
    impressions: null,
    fetched_at: "2026-12-11T00:00:00.000Z",
    insights_fetched_at: "2026-12-11T00:00:00.000Z",
    hidden_from_kit_at: null,
    ...partial,
  };
}

function liveUser(): User {
  return {
    id: "11111111-2222-4333-8444-555555555555",
    ig_user_id: "1789",
    handle: "noor.eats",
    name: "Noor Haddad",
    avatar_r2_key: null,
    followers: 18_400,
    media_count: 120,
    token_encrypted: null,
    refresh_encrypted: null,
    token_expires_at: null,
    connected_at: "2026-09-14T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "MEDIA_CREATOR",
    disclosure_version: 1,
  };
}

afterEach(() => {
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  setHiddenKitNamespaceForTests(undefined);
});

describe("rate model (CPM table signed off 2026-12-11, option A 2026-12-17)", () => {
  it("is one versioned, signed-off table", () => {
    assert.equal(RATE_MODEL_VERSION, "mid-high-2026-12-17");
    assert.equal(RATE_MODEL_PENDING_SIGNOFF, false);
    assert.deepEqual([CPM_BANDS.reel.low, CPM_BANDS.reel.mid, CPM_BANDS.reel.high], [15, 22, 56]);
    const source = readFileSync(join(process.cwd(), "lib/rate-model.ts"), "utf8");
    assert.match(source, /SIGNED OFF by Randy 2026-12-11/);
    assert.doesNotMatch(source, /researcher\/files/, "no citation to the deleted researcher report");
    assert.match(source, /docs\/DECISIONS\.md/);
  });

  it("option A: feed post figures Randy signed off (docs/DECISIONS.md #26)", () => {
    const feed = (reach: number) => {
      const r = rateRange("feed", reach);
      return [r.low, r.high];
    };
    assert.deepEqual(feed(1_810), [20, 55]); // 1.81 × $12 = $21.72, 1.81 × $30 = $54.30
    assert.deepEqual(feed(10_000), [120, 300]);
    assert.deepEqual(feed(50_000), [600, 1_500]);
  });

  it("small amounts round to $5 with a $5 floor, never a low above the high", () => {
    assert.deepEqual(rateRange("feed", 100), { low: 5, high: 5, cpmLow: 12, cpmHigh: 30 });
    assert.deepEqual(rateRange("feed", 300), { low: 5, high: 10, cpmLow: 12, cpmHigh: 30 });
    assert.deepEqual(rateRange("reel", 0), { low: 5, high: 5, cpmLow: 22, cpmHigh: 56 });
  });

  it("median reach ÷ 1,000 × CPM, low at Mid, high at High; Engagement rate never lifts past High", () => {
    // Engagement (100 + 10 + 50 + 10) / 10,000 = 1.7%.
    const reels = [post(1, { reach: 9_000 }), post(2, { reach: 10_000 }), post(3, { reach: 11_000 })];
    const s = suggestRate("reel", reels, NOW);
    assert.equal(s.status, "ok");
    assert.ok(s.status === "ok");
    assert.equal(s.low, 220); // 10 × $22
    assert.equal(s.high, 560); // 10 × $56
    assert.deepEqual([s.inputs.cpmLow, s.inputs.cpmHigh], [22, 56]);
    assert.match(s.reasoning, /median Reel reach of 10,000 people over the last 90 days \(3 Reels\), at \$22–\$56 per 1,000/);
    assert.match(s.reasoning, /per 1,000 people reached\. A rate under 3% points to starting nearer the low end\.$/);
    assert.doesNotMatch(s.reasoning, /1\.7%|Engagement rate/);

    // 6% engagement: same numbers (already at the High cap), stronger wording.
    const engaged = reels.map((p) => ({ ...p, saves: 450 }));
    const e = suggestRate("reel", engaged, NOW);
    assert.ok(e.status === "ok");
    assert.deepEqual([e.low, e.high], [220, 560]);
    assert.match(e.reasoning, / A rate of 5% and over backs asking near the top\.$/);
  });

  it("a small account (97 followers, 2 posts, low reach) gets no suggestion, only the reason", () => {
    const two = [
      post(1, { media_type: "IMAGE", product_type: "FEED", reach: 40 }),
      post(2, { media_type: "IMAGE", product_type: "FEED", reach: 25 }),
    ];
    const all = suggestRates(two, NOW);
    for (const d of ["reel", "feed", "carousel"] as const) assert.equal(all[d].status, "insufficient");
    assert.match(all.feed.reasoning, /Needs at least 3 feed posts with Insights in the last 90 days \(you have 2\)/);
  });

  it("Engagement rate rounds to one decimal half up first, then picks the wording from that number", () => {
    const SENTENCE: Record<string, string> = {
      "5% and over": "A rate of 5% and over backs asking near the top.",
      "3–5%": "A rate of 3 to 5% backs asking near the top.",
      "1–3%": "A rate under 3% points to starting nearer the low end.",
      "under 1%": "A rate under 3% points to starting nearer the low end.",
    };
    const cases: [number, string, string][] = [
      [0.0094, "0.9%", "under 1%"],
      [0.0095, "1.0%", "1–3%"],
      [0.0294, "2.9%", "1–3%"],
      [0.0295, "3.0%", "3–5%"],
      [0.0299, "3.0%", "3–5%"],
      [0.03, "3.0%", "3–5%"],
      [0.0494, "4.9%", "3–5%"],
      [0.0495, "5.0%", "5% and over"],
      [0.05, "5.0%", "5% and over"],
    ];
    for (const [rate, shown, label] of cases) {
      const g = engagementGuidance(rate);
      assert.ok(g, String(rate));
      assert.equal(g.shown, shown, `shown for ${rate}`);
      assert.equal(engagementStep(rate)?.label, label, `band for ${rate}`);
      // The sentence names the band chosen from the shown number, never the number itself.
      assert.ok(!g.sentence.includes(shown), `sentence repeats the number: ${g.sentence}`);
      assert.equal(g.sentence, SENTENCE[label], `sentence for ${rate}`);
    }
    assert.equal(engagementGuidance(null), null);
  });

  it("the rates editor's reasoning picks the band from the rounded rate (2.95% → 3.0% → 3 to 5% sentence)", () => {
    // (100 + 10 + 165 + 20) / 10,000 = 2.95%
    const reels = [1, 2, 3].map((i) => post(i, { saves: 165, shares: 20 }));
    const s = suggestRate("reel", reels, NOW);
    assert.ok(s.status === "ok");
    assert.match(s.reasoning, / A rate of 3 to 5% backs asking near the top\.$/);
  });

  it("figures unchanged from #122 (guidance never moves the numbers)", () => {
    const r = (d: "feed" | "reel", reach: number) => {
      const x = rateRange(d, reach);
      return [x.low, x.high];
    };
    assert.deepEqual(r("feed", 1_810), [20, 55]);
    assert.deepEqual(r("feed", 10_000), [120, 300]);
    assert.deepEqual(r("reel", 10_000), [220, 560]);
    assert.deepEqual(r("reel", 11_200), [245, 625]);
  });

  it("needs 3 posts of the format in the 90 days before the newest fetch", () => {
    const old = [1, 2, 3].map((i) => post(i, { posted_at: "2026-08-01T00:00:00.000Z" }));
    assert.equal(suggestRate("reel", old, NOW).status, "insufficient");
    assert.equal(suggestRate("carousel", [post(1, {})], NOW).status, "insufficient");
  });

  it("story waits for 2 weeks of captured Stories", () => {
    const s = suggestRate("story", [1, 2, 3].map((i) => post(i, {})), NOW);
    assert.equal(s.status, "insufficient");
    assert.match(s.reasoning, /14 days of captured Stories/);
  });

  it("prices the demo's feed posts and explains the rest", () => {
    const all = suggestRates(seedOwnerMedia, NOW);
    assert.equal(all.feed.status, "ok");
    assert.equal(all.reel.status, "insufficient");
  });
});

describe("rate card", () => {
  const body = {
    rows: [
      { deliverable: "reel", price: 450, visible: true },
      { deliverable: "feed", price: "$250", visible: true },
      { deliverable: "carousel", price: null, visible: true },
      { deliverable: "story", price: 160, visible: true },
    ],
    usage_lines: [
      { kind: "one_month", percent: 25 },
      { kind: "perpetual", percent: 60 },
    ],
    whitelisting_monthly: 150,
    valid_days: 30,
  };

  it("parses the owner POST; story price is dropped while locked; bad prices are refused", () => {
    const parsed = parseRatesBody(body);
    assert.ok(parsed.ok);
    assert.deepEqual(
      parsed.value.rows.map((r) => [r.deliverable, r.price]),
      [
        ["reel", 450],
        ["feed", 250],
        ["carousel", null],
        ["story", null],
      ],
    );
    assert.deepEqual(parseRatesBody({ rows: [{ deliverable: "reel", price: "abc" }] }), { ok: false, error: "invalid_price" });
    assert.equal(parseRatesBody({ rows: [{ deliverable: "tiktok", price: 1 }] }).ok, false);
    assert.equal(parseRatesBody({ rows: "x" }).ok, false);
  });

  it("brands see only creator prices, add-on lines and valid-until", () => {
    const parsed = parseRatesBody(body);
    assert.ok(parsed.ok);
    const card = buildRateCard(parsed.value, seedOwnerMedia, NOW);
    const feed = card.rows.find((r) => r.deliverable === "feed")!;
    assert.equal(feed.model_version, RATE_MODEL_VERSION);
    assert.ok(feed.suggested_low != null && feed.inputs != null);
    const view = publicRates(card, NOW)!;
    assert.deepEqual(
      view.items.map((i) => [i.name, i.price]),
      [
        ["Reel", "$450"],
        ["Feed post", "$250"],
      ],
    );
    assert.deepEqual(
      view.addOns.map((a) => a.price),
      ["+25% of the price", "+60% of the price", "$150 a month"],
    );
    assert.equal(view.validUntil, "Jan 10, 2027");
    assert.equal(view.from, "$250");
    // Nothing about suggestions reaches brands.
    assert.doesNotMatch(JSON.stringify(view), /suggest|cpm|median|draft/i);
    // Expired → no valid-until; hidden rows → omitted; nothing priced → null.
    assert.equal(publicRates(card, new Date("2027-02-01T00:00:00.000Z"))!.validUntil, null);
    assert.equal(publicRates({ ...card, rows: card.rows.map((r) => ({ ...r, visible: false })) }, NOW), null);
  });

  it("normalizes stored garbage to an empty card", () => {
    assert.deepEqual(normalizeRateCard("x").rows, []);
    assert.equal(normalizeRateCard({ rows: [{ deliverable: "reel", price: -5 }] }).rows[0]!.price, null);
  });
});

describe("rate storage", () => {
  const card: RateCard = normalizeRateCard({
    rows: [{ deliverable: "reel", price: 450, visible: true }],
    usage_lines: [{ kind: "one_month", percent: 25 }],
    whitelisting_monthly: 150,
    valid_days: 30,
    updated_at: NOW.toISOString(),
  });

  it("KV: on the Graph snapshot, kept through a poll write, read by the public kit", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const user = liveUser();
    const snapshot = { user, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: NOW.toISOString() };
    await writeGraphSnapshot(snapshot);
    assert.equal(await persistOwnerRateCard({ handle: user.handle, userId: user.id }, card), true);
    await writeGraphSnapshot(snapshot);
    assert.deepEqual((await readGraphSnapshot(user.id))?.rate_card, card);
    assert.equal(publicRates((await loadPublicKit(user.handle, NOW))?.rate_card, NOW)?.items[0]?.price, "$450");
  });

  it("SQL: rate_cards rows", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const user = liveUser();
    await sql.upsertUser(user);
    assert.equal(await persistOwnerRateCard({ handle: user.handle, userId: user.id }, card), true);
    assert.deepEqual(await sql.readRateCard(user.id), card);
    assert.equal(sql.countRowsForUser(user.id).rate_cards, 1);
    assert.deepEqual((await readGraphSnapshot(user.id, "route"))?.rate_card, card);
    await sql.deleteUser(user.id);
    assert.equal(sql.countRowsForUser(user.id).rate_cards, 0);
  });

  it("owner save: 401 without a session, computes suggestions server-side", async () => {
    assert.deepEqual(await saveOwnerRates(null, {}, async () => []), { ok: false, error: "unauthenticated" });
    let saved: RateCard | null = null;
    const result = await saveOwnerRates(
      { handle: "demo", userId: "u" },
      { rows: [{ deliverable: "feed", price: 300, visible: true, suggested_low: 1 }], usage_lines: [], valid_days: 30 },
      async () => seedOwnerMedia,
      NOW,
      async (_s, c) => {
        saved = c;
        return true;
      },
    );
    assert.ok(result.ok);
    assert.ok(saved);
    const row = (saved as RateCard).rows[0]!;
    assert.notEqual(row.suggested_low, 1);
    assert.equal(row.price, 300);
  });
});
