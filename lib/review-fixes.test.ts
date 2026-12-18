/**
 * PR #79 review fixes: atomic rate replace, sub-dollar prices refused,
 * profile saves as patches, same-origin owner kit routes.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { emptySecrets, setSecretsForTests } from "./env";
import { readGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { kitProfileRoute, kitRatesRoute } from "./kit-owner-routes";
import { applyKitProfilePatch, EMPTY_KIT_PROFILE, parseKitProfileBody, type KitProfile } from "./kit-profile";
import { parseQuoteInput } from "./pitch-quote";
import type { SqlExecutor } from "./postgres";
import { normalizeRateCard, parseRatesBody } from "./rate-card";
import { DEMO_HANDLE, DEMO_USER_ID } from "./seed";
import { SESSION_COOKIE } from "./session";
import { mintSessionToken } from "./session-test-helpers";
import { createSqlStore, REPLACE_RATE_CARD_SQL } from "./sql-store";

describe("rates: atomic replace", () => {
  it("writes the whole card in ONE statement (delete-missing CTE + upsert)", async () => {
    const calls: string[] = [];
    const executor: SqlExecutor = {
      async query(text) {
        calls.push(text);
        return [];
      },
    };
    const card = normalizeRateCard({
      rows: [
        { deliverable: "reel", price: 450, visible: true },
        { deliverable: "feed", price: 250, visible: true },
      ],
      usage_lines: [{ kind: "one_month", percent: 25 }],
      valid_days: 30,
    });
    assert.equal(await createSqlStore(executor).replaceRateCard("u1", card), true);
    assert.deepEqual(calls, [REPLACE_RATE_CARD_SQL]);
    assert.match(REPLACE_RATE_CARD_SQL, /WITH input AS[\s\S]*removed AS \(\s*DELETE FROM rate_cards[\s\S]*INSERT INTO rate_cards[\s\S]*ON CONFLICT \(user_id, deliverable\) DO UPDATE/);
  });

  it("a failing statement reports false (old rows untouched: nothing ran before it)", async () => {
    const executor: SqlExecutor = {
      async query() {
        throw new Error("timeout");
      },
    };
    assert.equal(await createSqlStore(executor).replaceRateCard("u1", normalizeRateCard({ rows: [] })), false);
  });
});

describe("rates and quotes: prices under $1 are refused, never stored as $0", () => {
  it("rates body", () => {
    assert.deepEqual(parseRatesBody({ rows: [{ deliverable: "reel", price: "0.4" }] }), { ok: false, error: "invalid_price" });
    assert.deepEqual(parseRatesBody({ rows: [{ deliverable: "reel", price: 0.49 }] }), { ok: false, error: "invalid_price" });
    assert.deepEqual(
      parseRatesBody({ rows: [{ deliverable: "reel", price: 450 }], usage_lines: [{ kind: "one_month", percent: 0.3 }] }),
      { ok: false, error: "invalid_price" },
    );
    assert.deepEqual(parseRatesBody({ rows: [{ deliverable: "reel", price: 450 }], whitelisting_monthly: "0.2" }), {
      ok: false,
      error: "invalid_price",
    });
    const ok = parseRatesBody({ rows: [{ deliverable: "reel", price: "0.6" }] });
    assert.ok(ok.ok);
    assert.equal(ok.value.rows[0]!.price, 1);
    // A stored $0 (old KV data) reads as "not priced", never "$0".
    assert.equal(normalizeRateCard({ rows: [{ deliverable: "reel", price: 0 }] }).rows[0]!.price, null);
  });

  it("pitch quote", () => {
    assert.deepEqual(parseQuoteInput({ items: [{ name: "Reel", price: "0.4" }] }), { ok: false, error: "invalid_quote" });
    assert.deepEqual(parseQuoteInput({ items: [{ name: "Reel", price: 450 }], total: 0.2 }), { ok: false, error: "invalid_quote" });
  });
});

describe("kit profile saves are patches", () => {
  const stored: KitProfile = {
    intro: "Hi",
    past_brands: [{ id: "acme", name: "Acme" }],
    theme: "studio",
    details: { contact_email: "noor@example.com", topics: ["Food"], city: "Austin, Texas", reply_note: "2 days", place: null },
  };

  it("missing fields keep stored values; details merge field by field", () => {
    const older = parseKitProfileBody({ intro: "New intro", past_brands: [] });
    assert.ok(older.ok);
    assert.deepEqual(applyKitProfilePatch(stored, older.profile), {
      ...stored,
      intro: "New intro",
      past_brands: [],
    });
    const cityOnly = parseKitProfileBody({ details: { city: "Houston" } });
    assert.ok(cityOnly.ok);
    assert.deepEqual(applyKitProfilePatch(stored, cityOnly.profile).details, { ...stored.details, city: "Houston" });
    const cleared = parseKitProfileBody({ details: { contact_email: "" } });
    assert.ok(cleared.ok);
    assert.equal(applyKitProfilePatch(stored, cleared.profile).details.contact_email, null);
    assert.deepEqual(applyKitProfilePatch(EMPTY_KIT_PROFILE, {}), EMPTY_KIT_PROFILE);
  });
});

describe("owner kit routes", () => {
  let token: string;

  beforeEach(async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    setSecretsForTests(emptySecrets());
    token = await mintSessionToken(DEMO_HANDLE, DEMO_USER_ID);
  });

  afterEach(() => {
    setHiddenKitNamespaceForTests(undefined);
    setSecretsForTests(undefined);
  });

  function post(path: string, body: unknown, origin = "http://localhost"): Request {
    return new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { origin, cookie: `${SESSION_COOKIE}=${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("refuse a cross-origin or sibling-origin POST with 403, before reading the session", async () => {
    for (const route of [kitProfileRoute, kitRatesRoute]) {
      assert.equal((await route(post("/api/kit/x", {}, "https://evil.example"))).status, 403);
      assert.equal((await route(post("/api/kit/x", {}, "http://sub.localhost"))).status, 403);
    }
  });

  it("same-origin profile save keeps fields the body leaves out", async () => {
    const first = await kitProfileRoute(
      post("/api/kit/profile", { intro: "Hi", theme: "report", details: { contact_email: "hi@example.com", city: "Austin" } }),
    );
    assert.equal(first.status, 200);
    const second = await kitProfileRoute(post("/api/kit/profile", { intro: "Changed" }));
    assert.equal(second.status, 200);
    const stored = await readGraphSnapshot(DEMO_USER_ID, "route");
    assert.equal(stored?.intro, "Changed");
    assert.equal(stored?.theme, "report");
    assert.equal(stored?.details?.contact_email, "hi@example.com");
    assert.equal(stored?.details?.city, "Austin");
  });

  it("same-origin rates save works; a sub-dollar price is a 400 and leaves stored rates alone", async () => {
    const ok = await kitRatesRoute(post("/api/kit/rates", { rows: [{ deliverable: "reel", price: 450, visible: true }], valid_days: 30 }));
    assert.equal(ok.status, 200);
    const bad = await kitRatesRoute(post("/api/kit/rates", { rows: [{ deliverable: "reel", price: "0.4", visible: true }] }));
    assert.equal(bad.status, 400);
    assert.equal((await readGraphSnapshot(DEMO_USER_ID, "route"))?.rate_card?.rows[0]?.price, 450);
  });
});
