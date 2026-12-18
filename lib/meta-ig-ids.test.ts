/**
 * Meta review 5.4 / 5.5(a): the app-scoped ID (`/me` `id`, db/023 + KV alias), the deletion
 * callback and the deauthorize callback matching either ID, and "column missing" (before db/023).
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { emptySecrets, setSecretsForTests } from "./env";
import {
  EMPTY_AUDIENCE,
  igAppKey,
  igAppOfKey,
  readGraphSnapshot,
  readGraphSnapshotByAnyIgId,
  writeGraphSnapshot,
  type GraphSnapshot,
} from "./graph-store";
import type { HiddenKitNamespace } from "./hidden-kit-kv";
import { setHiddenKitNamespaceForTests } from "./hidden-kit-kv";
import type { HistoryGraph } from "./history-graph";
import type { HistoryStore } from "./history-store";
import { handleMetaDeauthorize } from "./meta-deauthorize";
import { handleMetaDataDeletion, readDeletionRecord, setMetaAppSecretForTests } from "./meta-deletion";
import { mapMeToUser } from "./poll";
import type { User } from "./schema";
import { backfillAppScopedId } from "./snapshot-cron";
import { createMemorySqlStore, createSqlStore, setSqlStoreForTests } from "./sql-store";
import { loadPublicKit } from "./store";

// Test-only HMAC keys. Not real secrets.
const IG_SECRET = "test-only-ig-app-secret";
const NOW = "2026-12-18T12:00:00.000Z";
const PRO_ID = "17841400000000077";
const APP_ID = "26543210987654377";

function inspectableKv(): HiddenKitNamespace & { keys(): string[] } {
  const data = new Map<string, string>();
  return {
    async get(key) {
      return data.has(key) ? data.get(key)! : null;
    },
    async put(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
    keys() {
      return [...data.keys()].filter((key) => data.get(key) !== "");
    },
  };
}

function user(partial: Partial<User> = {}): User {
  return {
    id: "7a1c1b7e-3a0e-4c1e-9d55-1f0c2e7a9b77",
    ig_user_id: PRO_ID,
    handle: "app.scoped",
    name: "App Scoped",
    avatar_r2_key: null,
    followers: 900,
    media_count: 3,
    token_encrypted: "enc-token",
    refresh_encrypted: null,
    token_expires_at: "2027-02-01T00:00:00.000Z",
    connected_at: "2026-12-01T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "BUSINESS",
    disclosure_version: 2,
    ig_app_scoped_id: APP_ID,
    ...partial,
  };
}

function snapshot(u: User): GraphSnapshot {
  return { user: u, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: NOW };
}

function signed(payload: object, secret = IG_SECRET): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${createHmac("sha256", secret).update(body).digest("base64url")}.${body}`;
}

function post(path: string, signedRequest: string): Request {
  return new Request(`https://pitchkit.app${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ signed_request: signedRequest }).toString(),
  });
}

const deauth = (id: string, secret?: string) =>
  handleMetaDeauthorize(post("/api/meta/deauthorize", signed({ algorithm: "HMAC-SHA256", user_id: id }, secret)));
const deletion = (id: string) =>
  handleMetaDataDeletion(post("/api/meta/data-deletion", signed({ algorithm: "HMAC-SHA256", user_id: id })));

let kv: ReturnType<typeof inspectableKv>;

beforeEach(() => {
  kv = inspectableKv();
  setHiddenKitNamespaceForTests(kv);
  setSecretsForTests({ ...emptySecrets(), IG_APP_SECRET: IG_SECRET });
  setMetaAppSecretForTests(null);
  setSqlStoreForTests(null);
});

afterEach(() => {
  setHiddenKitNamespaceForTests(undefined);
  setSecretsForTests(undefined);
  setSqlStoreForTests(undefined);
  setMetaAppSecretForTests(undefined);
});

describe("app-scoped ID: stored at connect and on refresh", () => {
  it("mapMeToUser keeps /me user_id as ig_user_id and /me id as ig_app_scoped_id", () => {
    const mapped = mapMeToUser({
      me: { user_id: PRO_ID, id: APP_ID, username: "app.scoped", account_type: "BUSINESS" },
      handle: "app.scoped",
      userId: "u1",
      now: NOW,
      tokenEncrypted: null,
      tokenExpiresAt: null,
    });
    assert.equal(mapped.ig_user_id, PRO_ID);
    assert.equal(mapped.ig_app_scoped_id, APP_ID);
    // A refresh without /me id keeps the stored one (backfill never erases it).
    const kept = mapMeToUser({
      me: { user_id: PRO_ID, username: "app.scoped" },
      existing: mapped,
      handle: "app.scoped",
      userId: "u1",
      now: NOW,
      tokenEncrypted: null,
      tokenExpiresAt: null,
    });
    assert.equal(kept.ig_app_scoped_id, APP_ID);
  });

  it("KV path: snapshot keeps the field, alias pair is written, a later write without it keeps it", async () => {
    assert.equal(await writeGraphSnapshot(snapshot(user()), "route"), true);
    assert.equal(await kv.get(igAppKey(APP_ID)), PRO_ID);
    assert.equal(await kv.get(igAppOfKey(PRO_ID)), APP_ID);
    const { ig_app_scoped_id: _drop, ...without } = user();
    void _drop;
    assert.equal(await writeGraphSnapshot(snapshot(without), "route"), true);
    assert.equal((await readGraphSnapshot(user().id, "route"))?.user.ig_app_scoped_id, APP_ID);
    assert.equal((await readGraphSnapshotByAnyIgId(APP_ID))?.user.id, user().id);
    assert.equal((await readGraphSnapshotByAnyIgId(PRO_ID))?.user.id, user().id);
    assert.equal(await readGraphSnapshotByAnyIgId("nobody"), null);
  });

  it("SQL path after db/023: the column is set and the lookup works from SQL alone", async () => {
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    assert.equal(await writeGraphSnapshot(snapshot(user()), "route"), true);
    assert.equal((await sql.findUserByIgAppScopedId(APP_ID))?.id, user().id);
    await kv.put(igAppKey(APP_ID), "");
    assert.equal((await readGraphSnapshotByAnyIgId(APP_ID))?.user.id, user().id, "found through users.ig_app_scoped_id");
  });
});

describe("column missing (before db/023)", () => {
  it("statements that name the column fail alone: upsert, set and find never throw", async () => {
    const statements: string[] = [];
    const store = createSqlStore({
      async query(text) {
        statements.push(text);
        if (/ig_app_scoped_id/.test(text)) throw new Error('column "ig_app_scoped_id" does not exist');
        return [];
      },
    });
    assert.equal(await store.upsertUser(user()), true, "the user upsert never names the column");
    assert.ok(!statements.some((s) => /INSERT INTO users/.test(s) && /ig_app_scoped_id/.test(s)));
    assert.equal(await store.setIgAppScopedId(user().id, APP_ID), false);
    assert.equal(await store.findUserByIgAppScopedId(APP_ID), null);
  });

  it("connect/refresh still persists to SQL; deletion and deauthorize still match through the KV alias", async () => {
    const sql = createMemorySqlStore({}, { appScopedColumn: false });
    setSqlStoreForTests(sql);
    assert.equal(await writeGraphSnapshot(snapshot(user()), "route"), true, "SQL write succeeds without the column");
    assert.equal(await kv.get(`graph:id:${user().id}`), null, "did not fall back to the KV snapshot");
    assert.equal((await sql.findUserById(user().id))?.ig_app_scoped_id, undefined, "nothing stored in SQL");
    assert.equal(await kv.get(igAppKey(APP_ID)), PRO_ID, "KV alias covers the gap");

    const off = await deauth(APP_ID);
    assert.equal(off.status, 200);
    assert.deepEqual(await off.json(), { status: "disconnected" });
    assert.ok((await sql.findUserById(user().id))?.disconnected_at);

    const erased = await deletion(APP_ID);
    const body = (await erased.json()) as { confirmation_code: string };
    assert.equal((await readDeletionRecord(body.confirmation_code))?.status, "deleted");
    assert.equal(sql.countRowsForUser(user().id).users, 0);
    assert.equal(await kv.get(igAppKey(APP_ID)), null);
    assert.equal(await kv.get(igAppOfKey(PRO_ID)), null);
  });
});

describe("Meta deauthorize callback", () => {
  it("disconnects by the professional-account ID: tokens gone, kit offline, data kept", async () => {
    await writeGraphSnapshot(snapshot(user()), "route");
    const response = await deauth(PRO_ID);
    assert.equal(response.status, 200);
    const after = await readGraphSnapshot(user().id, "route");
    assert.equal(after?.user.token_encrypted, null);
    assert.equal(after?.user.disconnected_at != null, true);
    assert.equal(await loadPublicKit(user().handle, new Date(NOW)), null, "kit offline");
    assert.equal(after?.user.handle, user().handle, "data stays until a delete");
  });

  it("disconnects by the app-scoped ID too; a second call is a no-op 200", async () => {
    await writeGraphSnapshot(snapshot(user()), "route");
    assert.equal((await deauth(APP_ID)).status, 200);
    assert.equal((await readGraphSnapshot(user().id, "route"))?.user.token_encrypted, null);
    assert.equal((await deauth(APP_ID)).status, 200);
  });

  it("verifies with META_APP_SECRET when that is the one set", async () => {
    setSecretsForTests(emptySecrets());
    setMetaAppSecretForTests("test-only-meta-secret");
    await writeGraphSnapshot(snapshot(user()), "route");
    assert.equal((await deauth(PRO_ID, "test-only-meta-secret")).status, 200);
  });

  it("unknown ID → 200 no_data; bad signature → 400 and nothing changes; no secret → 503", async () => {
    await writeGraphSnapshot(snapshot(user()), "route");
    const unknown = await deauth("nobody");
    assert.equal(unknown.status, 200);
    assert.deepEqual(await unknown.json(), { status: "no_data" });

    const forged = await deauth(PRO_ID, "attacker-guess");
    assert.equal(forged.status, 400);
    const garbage = await handleMetaDeauthorize(post("/api/meta/deauthorize", "a.b"));
    assert.equal(garbage.status, 400);
    assert.equal((await readGraphSnapshot(user().id, "route"))?.user.token_encrypted, "enc-token", "still connected");

    setSecretsForTests(emptySecrets());
    assert.equal((await deauth(PRO_ID)).status, 503);
    assert.equal((await readGraphSnapshot(user().id, "route"))?.user.token_encrypted, "enc-token");
  });
});

describe("cron backfill of the app-scoped ID", () => {
  function fakes(stored: string | null | undefined) {
    const calls: string[] = [];
    const store = {
      async igAppScopedId() {
        return stored;
      },
      async setIgAppScopedId(_userId: string, id: string) {
        calls.push(`set ${id}`);
        return true;
      },
    } as unknown as HistoryStore;
    const graph = {
      async appScopedId() {
        calls.push("me");
        return APP_ID;
      },
    } as unknown as HistoryGraph;
    return { store, graph, calls };
  }

  it("before db/023 (column missing): no /me call, no write", async () => {
    const { store, graph, calls } = fakes(undefined);
    await backfillAppScopedId("u1", graph, store);
    assert.deepEqual(calls, []);
  });

  it("after db/023, empty: one /me call, then stored; already stored: nothing", async () => {
    const empty = fakes(null);
    await backfillAppScopedId("u1", empty.graph, empty.store);
    assert.deepEqual(empty.calls, ["me", `set ${APP_ID}`]);
    const done = fakes(APP_ID);
    await backfillAppScopedId("u1", done.graph, done.store);
    assert.deepEqual(done.calls, []);
  });
});
