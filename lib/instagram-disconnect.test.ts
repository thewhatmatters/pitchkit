/**
 * Disconnect Instagram, keep the account (`POST /auth/instagram/disconnect`):
 * token gone, polling stops, kit 404s, history + session stay, same-account
 * reconnect resumes, a different account never inherits, Delete account unchanged.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createMemoryAccountStore, setAccountStoreForTests, type AccountStore } from "./account-store";
import { emptySecrets, setSecretsForTests } from "./env";
import { GRAPH_HOST } from "./graph";
import {
  EMPTY_AUDIENCE,
  GRAPH_USER_PREFIX,
  persistOwnerKitProfile,
  readGraphSnapshot,
  readGraphSnapshotByIgUserId,
  writeGraphSnapshot,
  type GraphSnapshot,
} from "./graph-store";
import { hiddenKitKey, setHiddenKitNamespaceForTests, type HiddenKitNamespace } from "./hidden-kit-kv";
import { createMemoryHistoryStore, SELECT_HISTORY_BATCH_SQL, type HistoryCreator } from "./history-store";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import { INSTAGRAM_CODE_EXCHANGE_URL, INSTAGRAM_LONG_LIVED_URL, OAUTH_STATE_COOKIE } from "./instagram-oauth";
import { resolveConnectTarget } from "./oauth-account";
import { finishLiveOAuth } from "./oauth-finish";
import { resolveAccessToken } from "./poll";
import type { Media, User } from "./schema";
import { seedMedia } from "./seed";
import {
  AUTH_DISCONNECT_PATH,
  AUTH_INSTAGRAM_DISCONNECT_PATH,
  DISCONNECTED_PATH,
  SESSION_COOKIE,
  disconnectInstagram,
  disconnectOwner,
  resolveAccountSession,
  resolveSession,
} from "./session";
import { mintSessionToken, sessionTokenFromSetCookie } from "./session-test-helpers";
import { readServerSession } from "./session-store";
import { runSnapshotBatch } from "./snapshot-cron";
import { SELECT_POLL_BATCH_SQL } from "./snapshots";
import { createMemorySqlStore, resetSqlStoreForTests, setSqlStoreForTests, type SqlStore } from "./sql-store";
import { loadOwnerKit, loadPublicKit } from "./store";
import { encryptToken } from "./token-crypto";

const NOW = "2026-12-11T12:00:00.000Z";
const STATE = "disconnect-reconnect-state";
const IG_A = "17841400000000001";
const IG_B = "17841400000000002";

function inspectableKv(): HiddenKitNamespace & { raw(key: string): string | null } {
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
    raw(key) {
      return data.get(key) ?? null;
    },
  };
}

function liveUser(partial: Partial<User> = {}): User {
  return {
    id: "7a1c1b7e-3a0e-4c1e-9d55-1f0c2e7a9b10",
    ig_user_id: IG_A,
    handle: "keep.me",
    name: "Keep Me",
    avatar_r2_key: null,
    followers: 1200,
    media_count: 3,
    token_encrypted: "enc-token",
    refresh_encrypted: "enc-refresh",
    token_expires_at: "2027-02-01T00:00:00.000Z",
    connected_at: "2026-10-01T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "BUSINESS",
    disclosure_version: 1,
    ...partial,
  };
}

function liveMedia(user: User): Media[] {
  return seedMedia.slice(0, 3).map((row, i) => ({
    ...row,
    id: `00000000-0000-4000-8000-00000000010${i}`,
    user_id: user.id,
    ig_media_id: `ig-keep-${i}`,
    posted_at: `2026-12-0${i + 1}T00:00:00.000Z`,
    reach: 500 + i,
    saves: 10 + i,
  }));
}

function snapshotOf(user: User): GraphSnapshot {
  return {
    user,
    media: liveMedia(user),
    reach_series: [{ day: "2026-12-10", reach: 900 }],
    audience: EMPTY_AUDIENCE,
    polled_at: NOW,
    intro: "Austin food creator.",
    past_brands: [{ id: "b1", name: "Topo Chico" }],
  };
}

function disconnectRequest(token: string | null, init: { method?: string; headers?: Record<string, string> } = {}) {
  return new Request(`https://pitchkit.app${AUTH_INSTAGRAM_DISCONNECT_PATH}`, {
    method: init.method ?? "POST",
    headers: { ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}), ...init.headers },
  });
}

let kv: ReturnType<typeof inspectableKv>;

beforeEach(() => {
  kv = inspectableKv();
  setHiddenKitNamespaceForTests(kv);
  setSecretsForTests(emptySecrets());
  setSqlStoreForTests(null);
});

afterEach(() => {
  setHiddenKitNamespaceForTests(undefined);
  setSecretsForTests(undefined);
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  setAccountStoreForTests(undefined);
  mock.restoreAll();
});

describe("Disconnect Instagram (KV snapshot)", () => {
  it("drops the token, 404s the kit, keeps history and the session, lands on the Connect screen", async () => {
    const user = liveUser();
    assert.equal(await writeGraphSnapshot(snapshotOf(user), "route"), true);
    await kv.put(hiddenKitKey(user.id), JSON.stringify({ [liveMedia(user)[0].id]: NOW }));
    const token = await mintSessionToken(user.handle, user.id);
    assert.ok(await loadPublicKit(user.handle, new Date(NOW)), "kit is live before");

    const response = await disconnectInstagram(disconnectRequest(token));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), `https://pitchkit.app${DISCONNECTED_PATH}`);
    assert.equal(response.headers.getSetCookie().length, 0, "session cookie untouched");

    // Token removal: the stored KV snapshot carries no token any more.
    const raw = kv.raw(`${GRAPH_USER_PREFIX}${user.id}`) ?? "";
    assert.doesNotMatch(raw, /enc-token|enc-refresh/);
    const stored = await readGraphSnapshot(user.id, "route");
    assert.ok(stored);
    assert.ok(stored.user.disconnected_at);
    assert.equal(stored.user.token_encrypted, null);
    assert.equal(stored.user.refresh_encrypted, null);
    assert.equal(stored.user.token_expires_at, null);

    // History kept.
    assert.equal(stored.media.length, 3);
    assert.equal(stored.intro, "Austin food creator.");
    assert.deepEqual(stored.past_brands, [{ id: "b1", name: "Topo Chico" }]);
    assert.deepEqual(stored.reach_series, [{ day: "2026-12-10", reach: 900 }]);
    assert.ok(kv.raw(hiddenKitKey(user.id)), "hidden-post overlay kept");
    assert.equal((await readGraphSnapshotByIgUserId(IG_A, "route"))?.user.id, user.id, "ig pointer kept");

    // Public kit 404.
    assert.equal(await loadPublicKit(user.handle, new Date(NOW)), null);

    // Session record kept; it no longer resolves to a kit owner (→ Connect screen).
    assert.ok(await readServerSession(token, "route"));
    assert.equal(await resolveSession(token, "route"), null);
  });

  it("answers the confirm dialog with JSON", async () => {
    const user = liveUser();
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);
    const response = await disconnectInstagram(disconnectRequest(token, { headers: { accept: "application/json" } }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, location: DISCONNECTED_PATH });
  });

  it("GET and cross-site POST never disconnect", async () => {
    const user = liveUser();
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);

    const get = await disconnectInstagram(disconnectRequest(token, { method: "GET" }));
    assert.equal(get.status, 303);
    assert.equal(get.headers.get("location"), "https://pitchkit.app/settings");

    const foreign = await disconnectInstagram(
      disconnectRequest(token, { headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } }),
    );
    assert.equal(foreign.status, 403);
    assert.equal((await readGraphSnapshot(user.id, "route"))?.user.disconnected_at, null);
    assert.ok(await loadPublicKit(user.handle, new Date(NOW)));
  });

  it("an unresolvable session has nothing to disconnect", async () => {
    const user = liveUser();
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);
    // Snapshot vanishes after the session resolved (simulated by a store that loses it).
    await kv.put(`${GRAPH_USER_PREFIX}${user.id}`, "");
    const response = await disconnectInstagram(disconnectRequest(token, { headers: { accept: "application/json" } }));
    // Session no longer resolves → nothing to disconnect → sign-in.
    assert.deepEqual(await response.json(), { ok: true, location: "/signin" });
  });
});

describe("Disconnect Instagram (SQL owns the user)", () => {
  async function sqlCreator() {
    const sql: SqlStore = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const user = liveUser();
    assert.equal(await writeGraphSnapshot(snapshotOf(user), "route"), true);
    // Pre-migration KV copy still holding the token.
    await kv.put(`${GRAPH_USER_PREFIX}${user.id}`, JSON.stringify(snapshotOf(user)));
    const token = await mintSessionToken(user.handle, user.id);
    return { sql, user, token };
  }

  it("stamps SQL and the leftover KV copy, keeps media rows and the handle reserved", async () => {
    const { sql, user, token } = await sqlCreator();
    const response = await disconnectInstagram(disconnectRequest(token));
    assert.equal(response.headers.get("location"), `https://pitchkit.app${DISCONNECTED_PATH}`);

    const row = await sql.findUserById(user.id);
    assert.ok(row?.disconnected_at);
    assert.equal(row?.token_encrypted, null);
    assert.equal(row?.refresh_encrypted, null);
    assert.doesNotMatch(kv.raw(`${GRAPH_USER_PREFIX}${user.id}`) ?? "", /enc-token|enc-refresh/);
    assert.equal((await sql.listMediaByUserId(user.id)).length, 3, "media history kept");
    assert.equal((await sql.readKitProfile(user.id))?.intro, "Austin food creator.");
    assert.ok((await sql.listHandles()).includes(user.handle), "handle stays taken");
    assert.equal(await loadPublicKit(user.handle, new Date(NOW)), null);
  });
});

describe("Disconnect Instagram failure", () => {
  it("a failed SQL write answers ok:false and the confirm keeps the dialog open", async () => {
    const base = createMemorySqlStore();
    setSqlStoreForTests({ ...base, disconnectUser: async () => false });
    setHasHyperdriveForTests(true);
    const user = liveUser();
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);
    const response = await disconnectInstagram(disconnectRequest(token, { headers: { accept: "application/json" } }));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { ok: false, location: "/settings?error=disconnect" });
  });
});

describe("poll skip after disconnect", () => {
  it("the hourly cron selects no disconnected creator and no creator without a token", async () => {
    assert.match(SELECT_HISTORY_BATCH_SQL, /u\.disconnected_at IS NULL/);
    assert.match(SELECT_HISTORY_BATCH_SQL, /c\.status <> 'disconnected'/);
    assert.match(SELECT_HISTORY_BATCH_SQL, /c\.token_encrypted IS NOT NULL/);
    assert.match(SELECT_POLL_BATCH_SQL, /u\.disconnected_at IS NULL/);

    const creator: HistoryCreator = {
      id: "gone",
      ig_user_id: IG_A,
      handle: "keep.me",
      followers: 10,
      token_encrypted: null,
      token_expires_at: null,
      token_refreshed_at: null,
      token_status: "ok",
      last_snapshot_at: null,
      history_started_at: "2026-10-01T00:00:00.000Z",
      disconnected_at: NOW,
    };
    const store = createMemoryHistoryStore([creator]);
    let graphs = 0;
    const result = await runSnapshotBatch(
      {
        store,
        tokenKey: "test-only-token-key",
        graphFor: () => {
          graphs += 1;
          throw new Error("must not poll");
        },
        calls: () => 0,
      },
      new Date(NOW),
    );
    assert.deepEqual(Object.keys(result.outcomes), []);
    assert.equal(graphs, 0);
  });

  it("the Insights-load poll never runs for a disconnected creator, even with the operator token", async () => {
    setSecretsForTests({ ...emptySecrets(), IG_USER_TOKEN: "operator-token", TOKEN_KEY: "test-only-token-key" });
    const stored = await encryptToken("stored-oauth", "test-only-token-key");
    const user = liveUser({ token_encrypted: stored });
    assert.equal(
      await resolveAccessToken({ ...user, disconnected_at: NOW }, { ...emptySecrets(), IG_USER_TOKEN: "operator-token" }),
      null,
    );
    await writeGraphSnapshot({ ...snapshotOf(user), polled_at: "" }, "route");
    const token = await mintSessionToken(user.handle, user.id);
    await disconnectInstagram(disconnectRequest(token));

    let fetched = 0;
    const owner = await loadOwnerKit(user.handle, new Date(NOW), null, {
      refresh: true,
      access: "route",
      fetch: async () => {
        fetched += 1;
        return new Response("{}");
      },
    });
    assert.equal(owner, null);
    assert.equal(fetched, 0);
  });
});

function graphFetch(me: { user_id: string; username: string }): typeof fetch {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  return async (input) => {
    const url = String(input);
    if (url.startsWith(INSTAGRAM_CODE_EXCHANGE_URL)) return json({ access_token: "short", user_id: me.user_id });
    if (url.startsWith(INSTAGRAM_LONG_LIVED_URL)) return json({ access_token: "new-long-token", expires_in: 5184000 });
    if (url.includes(`${GRAPH_HOST}/`) && url.includes("/me?")) {
      return json({ ...me, name: "Name", account_type: "BUSINESS", followers_count: 1300, media_count: 3 });
    }
    if (url.includes("/media?")) return json({ data: [] });
    return json({ data: [] });
  };
}

function finishRequest(): Request {
  return new Request(`https://pitchkit.app/auth/instagram?code=ok&state=${STATE}`, {
    headers: { cookie: `${OAUTH_STATE_COOKIE}=${STATE}` },
  });
}

const liveSecrets = () => ({ ...emptySecrets(), IG_APP_ID: "id", IG_APP_SECRET: "secret", TOKEN_KEY: "test-only-token-key" });

describe("reconnect after disconnect", () => {
  async function disconnected() {
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const user = liveUser();
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);
    await disconnectInstagram(disconnectRequest(token));
    setSecretsForTests(liveSecrets());
    return { sql, user };
  }

  it("the same Instagram account resumes the history and republishes the kit at the same URL", async () => {
    const { sql, user } = await disconnected();
    mock.method(globalThis, "fetch", graphFetch({ user_id: IG_A, username: "keep.me.renamed" }));
    const response = await finishLiveOAuth({ request: finishRequest(), code: "ok", state: STATE, secrets: liveSecrets() });
    assert.equal(response.headers.get("location"), "https://pitchkit.app/insights");
    const session = await resolveSession(sessionTokenFromSetCookie(response.headers.get("set-cookie")), "route");
    assert.deepEqual(session, { handle: user.handle, userId: user.id }, "same row, frozen handle");

    const row = await sql.findUserById(user.id);
    assert.equal(row?.disconnected_at, null);
    assert.ok(row?.token_encrypted, "new token stored");
    assert.equal((await sql.listMediaByUserId(user.id)).length, 3, "history resumed");
    assert.equal((await sql.readKitProfile(user.id))?.intro, "Austin food creator.");
    assert.ok(await loadPublicKit(user.handle, new Date(NOW)), "kit back online");
  });

  it("a different Instagram account never inherits: new row, suffixed handle, old kit stays offline", async () => {
    const { sql, user } = await disconnected();
    // Another account now holds the same username on Instagram.
    mock.method(globalThis, "fetch", graphFetch({ user_id: IG_B, username: user.handle }));
    const response = await finishLiveOAuth({ request: finishRequest(), code: "ok", state: STATE, secrets: liveSecrets() });
    const session = await resolveSession(sessionTokenFromSetCookie(response.headers.get("set-cookie")), "route");
    assert.ok(session);
    assert.notEqual(session.userId, user.id);
    assert.equal(session.handle, `${user.handle}-2`);
    assert.equal((await sql.listMediaByUserId(session.userId)).length, 0, "no inherited posts");
    assert.equal((await sql.readKitProfile(session.userId))?.intro ?? null, null, "no inherited intro");
    assert.ok((await sql.findUserById(user.id))?.disconnected_at, "original stays disconnected");
    assert.equal(await loadPublicKit(user.handle, new Date(NOW)), null);
  });

  it("an email account may switch to a different Instagram only after the old one is disconnected", async () => {
    const account = { id: "acct", email: "a@example.com", authUserId: "auth", handle: "keep.me", igUserId: IG_A, disconnectedAt: null };
    const connected = await resolveConnectTarget({
      account,
      existingUser: null,
      current: { ig_user_id: IG_A, disconnected_at: null },
      store: {} as AccountStore,
      incomingIgUserId: IG_B,
    });
    assert.deepEqual(connected, { ok: false, error: "oauth_account_connected", reason: "still_connected" }, "one kit at a time");
    const disconnected = await resolveConnectTarget({
      account,
      existingUser: null,
      current: { ig_user_id: IG_A, disconnected_at: NOW },
      store: {} as AccountStore,
      incomingIgUserId: IG_B,
    });
    assert.deepEqual(disconnected, { ok: true, userId: "acct", switch: { restoreUserId: null } });
  });
});

describe("Delete account is unchanged", () => {
  it("Delete account after a disconnect still erases everything (email account)", async () => {
    const accounts = createMemoryAccountStore();
    setAccountStoreForTests(accounts);
    const user = liveUser();
    accounts.accounts.set(user.id, {
      id: user.id, email: "keep@example.com", authUserId: "auth-keep", handle: user.handle, igUserId: IG_A, disconnectedAt: null,
    });
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);
    await disconnectInstagram(disconnectRequest(token));
    assert.ok(await resolveAccountSession(token, "route"), "email session still signed in after disconnect");

    const response = await disconnectOwner(
      new Request(`https://pitchkit.app${AUTH_DISCONNECT_PATH}`, {
        method: "POST",
        body: new URLSearchParams({ confirm: "delete" }),
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      }),
    );
    assert.equal(response.headers.get("location"), "https://pitchkit.app/signin?deleted=1");
    assert.equal(await readGraphSnapshot(user.id, "route"), null, "disconnected history erased");
    assert.equal(kv.raw(hiddenKitKey(user.id)), null);
    assert.equal(await readServerSession(token, "route"), null);
  });

  it("deletes a connected kit exactly as before", async () => {
    const user = liveUser();
    await writeGraphSnapshot(snapshotOf(user), "route");
    const token = await mintSessionToken(user.handle, user.id);
    const response = await disconnectOwner(
      new Request(`https://pitchkit.app${AUTH_DISCONNECT_PATH}`, {
        method: "POST",
        body: new URLSearchParams({ confirm: "delete" }),
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      }),
    );
    assert.equal(response.headers.get("location"), "https://pitchkit.app/signin?deleted=1");
    assert.equal(await readGraphSnapshot(user.id, "route"), null);
    assert.equal(kv.raw(`${GRAPH_USER_PREFIX}${user.id}`), null);
    assert.equal(await readServerSession(token, "route"), null);
    assert.equal(await loadPublicKit(user.handle, new Date(NOW)), null);
  });
});
