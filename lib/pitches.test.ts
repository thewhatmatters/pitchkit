import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { emptySecrets, setSecretsForTests } from "./env";
import { setHiddenKitNamespaceForTests, type HiddenKitNamespace } from "./hidden-kit-kv";
import {
  createMemoryPitchStore,
  createPitch,
  createSqlPitchStore,
  isPitchSlug,
  makePitchSlug,
  parsePitchInput,
  randomSuffix,
  setPitchStoreForTests,
  slugBase,
  type MemoryPitchStore,
} from "./pitches";
import { archivePitchRoute, createPitchRoute, listPitchesRoute, unarchivePitchRoute, updatePitchRoute } from "./pitches-route";
import { devMemoryPitchesEnabled } from "./pitches";
import { parseQuoteInput, quoteFromRateCard, quoteRates } from "./pitch-quote";
import { normalizeRateCard } from "./rate-card";
import { DEMO_HANDLE, seedUser } from "./seed";
import { SESSION_COOKIE } from "./session";
import { PITCH_BRAND_REQUIRED } from "./copy";
import { mintSessionToken } from "./session-test-helpers";

function memoryKv(): HiddenKitNamespace {
  const data = new Map<string, string>();
  return {
    async get(key) { return data.get(key) ?? null; },
    async put(key, value) { data.set(key, value); },
    async delete(key) { data.delete(key); },
  };
}

const NOW = new Date("2026-12-10T20:00:00.000Z");

describe("pitch slugs", () => {
  it("brand name + 13 random base32 chars (65 bits), URL-safe", () => {
    assert.equal(slugBase("Glossier & Co."), "glossier-co");
    assert.equal(slugBase("Café Mädchen"), "cafe-madchen");
    assert.equal(makePitchSlug("Glossier", "7fk2qm9xt4hab"), "glossier-7fk2qm9xt4hab");
    assert.equal(makePitchSlug("!!!", "abcdefghijkm"), "pitch-abcdefghijkm");
    assert.ok(slugBase("x".repeat(200)).length <= 40);
    for (let i = 0; i < 200; i++) assert.match(randomSuffix(), /^[a-km-np-z2-9]{13}$/);
    assert.ok(!isPitchSlug("glossier-7fk2q"), "old 5-char suffix is not a pitch slug");
    assert.ok(isPitchSlug("glossier-7fk2qm9xt4hab"));
    assert.ok(!isPitchSlug("glossier"));
    assert.ok(!isPitchSlug("../etc-abcde/"));
  });

  it("suffixes are not predictable (no repeats in 2000 draws)", () => {
    const seen = new Set(Array.from({ length: 2000 }, () => randomSuffix()));
    assert.equal(seen.size, 2000);
  });

  it("retries on a slug collision and gives up after 5", async () => {
    const store = createMemoryPitchStore();
    const input = { brand_name: "Glossier", note: null, valid_until: null };
    const a = await createPitch(store, "u1", input, NOW, () => "aaaaaaaaaaaaa");
    assert.equal(a?.slug, "glossier-aaaaaaaaaaaaa");
    const suffixes = ["aaaaaaaaaaaaa", "bbbbbbbbbbbbb"];
    const b = await createPitch(store, "u2", input, NOW, () => suffixes.shift()!);
    assert.equal(b?.slug, "glossier-bbbbbbbbbbbbb");
    assert.equal(await createPitch(store, "u3", input, NOW, () => "aaaaaaaaaaaaa"), null);
  });
});

describe("pitch input", () => {
  it("trims brand, note; validates valid_until", () => {
    assert.deepEqual(parsePitchInput({ brand_name: "  Topo   Chico ", note: " Hi ", valid_until: "2027-01-31" }), {
      ok: true,
      input: { brand_name: "Topo Chico", note: "Hi", valid_until: "2027-01-31" },
    });
    assert.deepEqual(parsePitchInput({ brand_name: "" }), { ok: false, error: "brand_required" });
    assert.deepEqual(parsePitchInput({ brand_name: "x".repeat(81) }), { ok: false, error: "brand_too_long" });
    assert.deepEqual(parsePitchInput({ brand_name: "A", note: "x".repeat(501) }), { ok: false, error: "note_too_long" });
    assert.deepEqual(parsePitchInput({ brand_name: "A", valid_until: "2027-02-30" }), { ok: false, error: "invalid_valid_until" });
    assert.deepEqual(parsePitchInput(null), { ok: false, error: "invalid_body" });
  });
});

describe("SQL pitch store", () => {
  it("insert uses ON CONFLICT (slug) DO NOTHING; archive is owner-scoped", async () => {
    const seen: { text: string; values: readonly unknown[] }[] = [];
    const store = createSqlPitchStore({
      async query(text, values = []) {
        seen.push({ text, values });
        return [];
      },
    });
    assert.equal(await store.insertPitch("u1", { brand_name: "A", note: null, valid_until: null }, "a-abcdefghijkm", NOW.toISOString()), null);
    assert.match(seen[0]!.text, /ON CONFLICT \(slug\) DO NOTHING/);
    assert.equal(await store.archivePitch("u1", "p1", NOW.toISOString()), null);
    assert.match(seen[1]!.text, /WHERE id = \$2 AND user_id = \$1/);
  });
});

describe("owner pitch routes", () => {
  let store: MemoryPitchStore;
  let token: string;

  beforeEach(async () => {
    setHiddenKitNamespaceForTests(memoryKv());
    setSecretsForTests(emptySecrets());
    store = createMemoryPitchStore();
    setPitchStoreForTests(store);
    token = await mintSessionToken(DEMO_HANDLE, seedUser.id);
  });

  afterEach(() => {
    setPitchStoreForTests(undefined);
    setHiddenKitNamespaceForTests(undefined);
    setSecretsForTests(undefined);
  });

  function req(path: string, init: RequestInit & { cookie?: string | null } = {}): Request {
    const headers = new Headers(init.headers);
    if (init.cookie !== null) headers.set("cookie", `${SESSION_COOKIE}=${init.cookie ?? token}`);
    if (init.method === "POST") headers.set("origin", "http://localhost");
    return new Request(`http://localhost${path}`, { ...init, headers });
  }

  it("create → list → archive for the signed-in owner", async () => {
    const created = await createPitchRoute(
      req("/api/pitches", { method: "POST", body: JSON.stringify({ brand_name: "Glossier", note: "Spring launch" }) }),
      NOW,
    );
    assert.equal(created.status, 201);
    const { pitch } = (await created.json()) as { pitch: { id: string; slug: string; path: string; line: string } };
    assert.match(pitch.slug, /^glossier-[a-km-np-z2-9]{13}$/);
    assert.equal(pitch.path, `/k/demo/${pitch.slug}`);
    assert.equal(pitch.line, "Not opened yet");

    const list = await listPitchesRoute(req("/api/pitches"), NOW);
    const listed = (await list.json()) as { pitches: { id: string }[] };
    assert.deepEqual(listed.pitches.map((p) => p.id), [pitch.id]);

    const archived = await archivePitchRoute(
      req("/api/pitches/archive", { method: "POST", body: JSON.stringify({ pitchId: pitch.id }) }),
      NOW,
    );
    assert.equal(archived.status, 200);
    assert.equal(store.pitches.get(pitch.id)?.archived_at, NOW.toISOString());
  });

  it("no session → 401; cross-site POST → 403; another owner's pitch → 404", async () => {
    assert.equal((await listPitchesRoute(req("/api/pitches", { cookie: null }))).status, 401);
    const cross = new Request("http://localhost/api/pitches", {
      method: "POST",
      headers: { origin: "https://evil.example", cookie: `${SESSION_COOKIE}=${token}` },
      body: JSON.stringify({ brand_name: "X" }),
    });
    assert.equal((await createPitchRoute(cross)).status, 403);
    const other = await store.insertPitch("someone-else", { brand_name: "B", note: null, valid_until: null }, "b-abcdefghijkm", NOW.toISOString());
    const res = await archivePitchRoute(req("/api/pitches/archive", { method: "POST", body: JSON.stringify({ pitchId: other!.id }) }));
    assert.equal(res.status, 404);
    assert.equal(store.pitches.get(other!.id)?.archived_at, null);
  });

  it("create with a quote, edit it (slug kept), clear it; unarchive restores tracking", async () => {
    const quote = {
      items: [
        { name: "Reel", detail: "Sunday dinner for four", price: "450" },
        { name: "Story set", detail: "", price: 160 },
      ],
      add_ons: [{ name: "Paid usage, 30 days", price: "$150" }],
      total: "",
    };
    const created = await createPitchRoute(
      req("/api/pitches", { method: "POST", body: JSON.stringify({ brand_name: "Tallow & Thyme", quote }) }),
      NOW,
    );
    assert.equal(created.status, 201);
    const { pitch } = (await created.json()) as { pitch: { id: string; slug: string; quote: unknown } };
    assert.deepEqual(pitch.quote, {
      items: [
        { name: "Reel", detail: "Sunday dinner for four", price: 450 },
        { name: "Story set", detail: null, price: 160 },
      ],
      add_ons: [{ name: "Paid usage, 30 days", detail: null, price: 150 }],
      total: null,
    });

    const edited = await updatePitchRoute(
      req("/api/pitches/update", {
        method: "POST",
        body: JSON.stringify({ pitchId: pitch.id, brand_name: "Tallow and Thyme", note: "Hi", valid_until: "2027-01-09", quote: { items: [{ name: "Reel", price: 500 }], total: 480 } }),
      }),
      NOW,
    );
    assert.equal(edited.status, 200);
    const saved = store.pitches.get(pitch.id)!;
    assert.equal(saved.slug, pitch.slug);
    assert.equal(saved.brand_name, "Tallow and Thyme");
    assert.equal(saved.quote?.total, 480);

    // Omitting quote keeps it; null clears it.
    await updatePitchRoute(req("/api/pitches/update", { method: "POST", body: JSON.stringify({ pitchId: pitch.id, brand_name: "T" }) }), NOW);
    assert.equal(store.pitches.get(pitch.id)?.quote?.total, 480);
    await updatePitchRoute(req("/api/pitches/update", { method: "POST", body: JSON.stringify({ pitchId: pitch.id, brand_name: "T", quote: null }) }), NOW);
    assert.equal(store.pitches.get(pitch.id)?.quote, null);

    // A named line without a valid price is refused.
    const bad = await updatePitchRoute(
      req("/api/pitches/update", { method: "POST", body: JSON.stringify({ pitchId: pitch.id, brand_name: "T", quote: { items: [{ name: "Reel", price: "lots" }] } }) }),
      NOW,
    );
    assert.equal(bad.status, 400);

    await archivePitchRoute(req("/api/pitches/archive", { method: "POST", body: JSON.stringify({ pitchId: pitch.id }) }), NOW);
    assert.notEqual(store.pitches.get(pitch.id)?.archived_at, null);
    const restored = await unarchivePitchRoute(req("/api/pitches/unarchive", { method: "POST", body: JSON.stringify({ pitchId: pitch.id }) }), NOW);
    assert.equal(restored.status, 200);
    assert.equal(store.pitches.get(pitch.id)?.archived_at, null);
  });

  it("create and edit refuse an empty or whitespace-only brand with 400 + the field copy; names are trimmed", async () => {
    for (const brand_name of ["", "   ", "\t \n"]) {
      const res = await createPitchRoute(req("/api/pitches", { method: "POST", body: JSON.stringify({ brand_name }) }), NOW);
      assert.equal(res.status, 400, JSON.stringify(brand_name));
      assert.deepEqual(await res.json(), { error: "brand_required", message: PITCH_BRAND_REQUIRED });
    }
    assert.equal(store.pitches.size, 0);
    const created = await createPitchRoute(req("/api/pitches", { method: "POST", body: JSON.stringify({ brand_name: "  Topo   Chico " }) }), NOW);
    const { pitch } = (await created.json()) as { pitch: { id: string; brand_name: string } };
    assert.equal(pitch.brand_name, "Topo Chico");
    for (const brand_name of ["", "  "]) {
      const res = await updatePitchRoute(req("/api/pitches/update", { method: "POST", body: JSON.stringify({ pitchId: pitch.id, brand_name }) }), NOW);
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: "brand_required", message: PITCH_BRAND_REQUIRED });
    }
    assert.equal(store.pitches.get(pitch.id)?.brand_name, "Topo Chico");
    // The length limit stays (80 after trimming) and carries no field copy.
    const long = await createPitchRoute(req("/api/pitches", { method: "POST", body: JSON.stringify({ brand_name: "x".repeat(81) }) }), NOW);
    assert.deepEqual([long.status, await long.json()], [400, { error: "brand_too_long" }]);
  });

  it("edit / unarchive are owner-only and same-origin", async () => {
    const other = await store.insertPitch("someone-else", { brand_name: "B", note: null, valid_until: null }, "b-abcdefghijkm", NOW.toISOString());
    const body = JSON.stringify({ pitchId: other!.id, brand_name: "Mine now" });
    assert.equal((await updatePitchRoute(req("/api/pitches/update", { method: "POST", body }))).status, 404);
    assert.equal((await unarchivePitchRoute(req("/api/pitches/unarchive", { method: "POST", body }))).status, 404);
    assert.equal(store.pitches.get(other!.id)?.brand_name, "B");
    const cross = new Request("http://localhost/api/pitches/update", {
      method: "POST",
      headers: { origin: "https://evil.example", cookie: `${SESSION_COOKIE}=${token}` },
      body,
    });
    assert.equal((await updatePitchRoute(cross)).status, 403);
  });

  it("archive with a non-uuid pitchId → 400, not a Postgres 500", async () => {
    const res = await archivePitchRoute(req("/api/pitches/archive", { method: "POST", body: JSON.stringify({ pitchId: "nope" }) }));
    assert.equal(res.status, 400);
  });

  it("no SQL (no Hyperdrive) → 503 unavailable, nothing written", async () => {
    setPitchStoreForTests(null);
    const res = await createPitchRoute(req("/api/pitches", { method: "POST", body: JSON.stringify({ brand_name: "X" }) }));
    assert.equal(res.status, 503);
    assert.equal((await listPitchesRoute(req("/api/pitches"))).status, 503);
  });
});

describe("pitch quote", () => {
  it("shows Quote lines with the sum as total unless set; falls back to the kit's priced rows", () => {
    const parsed = parseQuoteInput({ items: [{ name: "Reel", price: 450 }, { name: "Story set", price: 160 }], add_ons: [{ name: "Usage", price: 150 }] });
    assert.ok(parsed.ok && parsed.quote);
    const view = quoteRates(parsed.quote, "Jan 9, 2027");
    assert.deepEqual(view.items.map((i) => i.price), ["$450", "$160"]);
    assert.deepEqual(view.addOns.map((i) => i.price), ["+$150"]);
    assert.equal(view.total, "$610");
    assert.equal(view.validUntil, "Jan 9, 2027");
    assert.equal(view.quote, true);
    assert.deepEqual(parseQuoteInput({ items: [] }), { ok: true, quote: null });
    assert.deepEqual(parseQuoteInput("x"), { ok: false, error: "invalid_quote" });
    const kit = normalizeRateCard({
      rows: [
        { deliverable: "reel", price: 450, visible: true },
        { deliverable: "feed", price: 250, visible: false },
      ],
    });
    assert.deepEqual(quoteFromRateCard(kit).items, [{ name: "Reel", detail: null, price: 450 }]);
  });

  it("the in-memory dev pitch store needs next dev AND the explicit flag", () => {
    assert.equal(devMemoryPitchesEnabled({ NODE_ENV: "development", PITCHKIT_DEV_MEMORY_PITCHES: "1" }), true);
    assert.equal(devMemoryPitchesEnabled({ NODE_ENV: "production", PITCHKIT_DEV_MEMORY_PITCHES: "1" }), false);
    assert.equal(devMemoryPitchesEnabled({ NODE_ENV: "development" }), false);
  });
});
