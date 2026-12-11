import { EMPTY_KIT_DETAILS } from "./kit-profile";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  EMPTY_AUDIENCE,
  GRAPH_PAYLOAD_PREFIX,
  persistOwnerKitProfile,
  readGraphSnapshot,
  readGraphSnapshotByHandle,
  writeGraphSnapshot,
  type GraphSnapshot,
} from "./graph-store";
import { setHiddenKitNamespaceForTests, type HiddenKitNamespace } from "./hidden-kit-kv";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import type { User } from "./schema";
import { seedMedia } from "./seed";
import { createMemorySqlStore, resetSqlStoreForTests, setSqlStoreForTests } from "./sql-store";

const NOW = "2026-12-10T22:00:00.000Z";

function mapKv(): HiddenKitNamespace & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async get(key) {
      return data.get(key) ?? null;
    },
    async put(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
  };
}

function user(partial: Partial<User> = {}): User {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    ig_user_id: "ig-kp",
    handle: "kit.profile",
    name: "Kit Profile",
    avatar_r2_key: null,
    followers: 100,
    media_count: 3,
    token_encrypted: null,
    refresh_encrypted: null,
    token_expires_at: null,
    connected_at: "2026-11-01T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "BUSINESS",
    disclosure_version: 1,
    ...partial,
  };
}

function snapshot(u: User, extra: Partial<GraphSnapshot> = {}): GraphSnapshot {
  return {
    user: u,
    media: seedMedia.slice(0, 2).map((row, i) => ({
      ...row,
      id: `00000000-0000-4000-8000-0000000000a${i}`,
      user_id: u.id,
      ig_media_id: `kp-${i}`,
    })),
    reach_series: [],
    audience: EMPTY_AUDIENCE,
    polled_at: NOW,
    ...extra,
  };
}

afterEach(() => {
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  setHiddenKitNamespaceForTests(undefined);
});

describe("kit_profile in SQL (moved from KV)", () => {
  it("writes intro / past brands / theme to kit_profile and keeps them off the KV payload", async () => {
    const kv = mapKv();
    setHiddenKitNamespaceForTests(kv);
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const u = user();
    assert.equal(
      await writeGraphSnapshot(
        snapshot(u, { intro: "Austin food.", past_brands: [{ id: "b1", name: "Topo" }], theme: "report" }),
        "route",
      ),
      true,
    );
    assert.deepEqual(await sql.readKitProfile(u.id), {
      intro: "Austin food.",
      past_brands: [{ id: "b1", name: "Topo" }],
      theme: "report",
      details: EMPTY_KIT_DETAILS,
    });
    const payload = JSON.parse(kv.data.get(`${GRAPH_PAYLOAD_PREFIX}${u.id}`)!);
    assert.equal("intro" in payload, false);
    assert.equal("past_brands" in payload, false);

    // A poll snapshot without profile fields leaves the row alone.
    assert.equal(await writeGraphSnapshot(snapshot(u), "route"), true);
    assert.equal((await readGraphSnapshot(u.id, "route"))?.intro, "Austin food.");

    // Owner edit goes straight to kit_profile.
    assert.equal(
      await persistOwnerKitProfile(
        { handle: u.handle, userId: u.id },
        { intro: "New intro", past_brands: [], theme: "paper", details: EMPTY_KIT_DETAILS },
      ),
      true,
    );
    const read = await readGraphSnapshotByHandle(u.handle, "route");
    assert.equal(read?.intro, "New intro");
    assert.deepEqual(read?.past_brands, []);
  });

  it("migrates a legacy KV payload profile into kit_profile on first read", async () => {
    const kv = mapKv();
    setHiddenKitNamespaceForTests(kv);
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const u = user();
    await sql.upsertUser(u);
    await kv.put(
      `${GRAPH_PAYLOAD_PREFIX}${u.id}`,
      JSON.stringify({
        reach_series: [],
        audience: EMPTY_AUDIENCE,
        polled_at: NOW,
        intro: "Legacy intro",
        past_brands: [{ id: "x", name: "Legacy Co" }],
        theme: "dark",
      }),
    );
    assert.equal(await sql.readKitProfile(u.id), null);
    const read = await readGraphSnapshot(u.id, "route");
    assert.equal(read?.intro, "Legacy intro");
    // Legacy `dark` maps to studio on the way into SQL.
    assert.equal((await sql.readKitProfile(u.id))?.theme, "studio");
  });

  it("moves a KV-only creator (Hyperdrive was parked) into SQL on first read", async () => {
    const kv = mapKv();
    setHiddenKitNamespaceForTests(kv);
    const u = user({ id: "33333333-3333-4333-8333-333333333333", handle: "kv.only", ig_user_id: "ig-kv" });
    // Written while SQL was off → KV graph: snapshot.
    assert.equal(
      await writeGraphSnapshot(snapshot(u, { intro: "From KV", past_brands: [] }), "route"),
      true,
    );
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    assert.equal(await sql.findUserById(u.id), null);

    const first = await readGraphSnapshotByHandle(u.handle, "route");
    assert.equal(first?.intro, "From KV");
    assert.ok(await sql.findUserById(u.id), "user row moved to SQL");
    assert.equal((await sql.listMediaByUserId(u.id)).length, 2);
    assert.equal((await sql.readKitProfile(u.id))?.intro, "From KV");
  });

  it("a one-page poll keeps older (backfilled) posts and writes a connections row", async () => {
    setHiddenKitNamespaceForTests(mapKv());
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const u = user();
    const base = snapshot(u);
    const old = { ...base.media[0]!, id: "00000000-0000-4000-8000-0000000000b0", ig_media_id: "old-1", posted_at: "2024-01-01T00:00:00.000Z" };
    assert.equal(await writeGraphSnapshot({ ...base, media: [...base.media, old] }, "route"), true);
    assert.equal(await writeGraphSnapshot(base, "route"), true);
    const ids = (await sql.listMediaByUserId(u.id)).map((m) => m.ig_media_id).sort();
    assert.deepEqual(ids, ["kp-0", "kp-1", "old-1"]);
    assert.equal(sql.countRowsForUser(u.id).connections, 1);
  });

  it("a KV→SQL move that fails halfway is rolled back, so KV keeps serving the full kit", async () => {
    const kv = mapKv();
    setHiddenKitNamespaceForTests(kv);
    const u = user({ id: "55555555-5555-4555-8555-555555555555", handle: "half.move", ig_user_id: "ig-half" });
    assert.equal(
      await writeGraphSnapshot(snapshot(u, { intro: "Full KV", past_brands: [{ id: "b", name: "Brand" }] }), "route"),
      true,
    );
    const base = createMemorySqlStore();
    const flaky = { ...base, replaceUserMedia: async () => false };
    setSqlStoreForTests(flaky);
    setHasHyperdriveForTests(true);
    const read = await readGraphSnapshotByHandle(u.handle, "route");
    assert.equal(read?.intro, "Full KV");
    assert.equal(read?.media.length, 2);
    assert.equal(await base.findUserById(u.id), null, "no half-written SQL owner left behind");
    const again = await readGraphSnapshotByHandle(u.handle, "route");
    assert.equal(again?.past_brands?.length, 1, "still served from KV");
  });
});
