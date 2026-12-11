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
import { archivePitchRoute, createPitchRoute, listPitchesRoute } from "./pitches-route";
import { DEMO_HANDLE, seedUser } from "./seed";
import { SESSION_COOKIE } from "./session";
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
