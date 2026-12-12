/**
 * Switch Instagram (keep the account): after Disconnect Instagram an email
 * account may connect a different Instagram. The old kit is parked (kept, not
 * shown, not polled, token stays deleted); reconnecting it later brings it
 * back; one kit at a time; another account's Instagram stays refused; Delete
 * account erases every kit, parked ones included. SQL (Hyperdrive) and KV.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createMemoryAccountStore, setAccountStoreForTests } from "./account-store";
import { emptySecrets, setSecretsForTests } from "./env";
import { GRAPH_HOST } from "./graph";
import {
  EMPTY_AUDIENCE,
  GRAPH_IG_PREFIX,
  GRAPH_PARKED_PREFIX,
  GRAPH_USER_PREFIX,
  persistOwnerRateCard,
  readGraphSnapshot,
  readGraphSnapshotByHandle,
  readGraphSnapshotByIgUserId,
  readParkedUserIds,
  switchInstagram,
  writeGraphSnapshot,
  type GraphSnapshot,
} from "./graph-store";
import { hiddenKitKey, setHiddenKitNamespaceForTests, type HiddenKitNamespace } from "./hidden-kit-kv";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import { INSTAGRAM_CODE_EXCHANGE_URL, INSTAGRAM_LONG_LIVED_URL, OAUTH_STATE_COOKIE } from "./instagram-oauth";
import { bindOAuthState } from "./oauth-account";
import { finishLiveOAuth } from "./oauth-finish";
import { resolveAccessToken } from "./poll";
import type { SqlExecutor, SqlQueryRow } from "./postgres";
import { normalizeRateCard } from "./rate-card";
import type { Media, User } from "./schema";
import { DEMO_USER_ID, seedMedia } from "./seed";
import {
  AUTH_DISCONNECT_PATH,
  AUTH_INSTAGRAM_DISCONNECT_PATH,
  SESSION_COOKIE,
  disconnectInstagram,
  disconnectOwner,
  resolveSession,
} from "./session";
import { createServerSession } from "./session-store";
import { sessionTokenFromSetCookie } from "./session-test-helpers";
import {
  CLEAR_KIT_COLUMNS_SQL,
  COPY_KIT_COLUMNS_SQL,
  CREATOR_TABLES,
  INSERT_PARKED_USER_SQL,
  createMemorySqlStore,
  createSqlStore,
  moveCreatorTableSql,
  resetSqlStoreForTests,
  setSqlStoreForTests,
  type MemorySqlStore,
} from "./sql-store";
import { loadOwnerKit, loadPublicKit } from "./store";

const NOW = "2026-12-11T12:00:00.000Z";
const ACCOUNT = "5b0c7e1a-1111-4c1e-9d55-1f0c2e7a9b10";
const OTHER_ACCOUNT = "5b0c7e1a-2222-4c1e-9d55-1f0c2e7a9b10";
const IG_A = "17841400000000001";
const IG_B = "17841400000000002";
const IG_C = "17841400000000003";

function inspectableKv(): HiddenKitNamespace & { raw(key: string): string | null; keys(): string[] } {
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
    keys() {
      return [...data.keys()];
    },
  };
}

function kitUser(partial: Partial<User> = {}): User {
  return {
    id: ACCOUNT,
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
    disclosure_version: 2,
    ...partial,
  };
}

function kitMedia(user: User, prefix: string): Media[] {
  return seedMedia.slice(0, 3).map((row, i) => ({
    ...row,
    id: `00000000-0000-4000-8000-${prefix}0000000${i}`.slice(0, 36),
    user_id: user.id,
    ig_media_id: `ig-${prefix}-${i}`,
    posted_at: `2026-12-0${i + 1}T00:00:00.000Z`,
    reach: 500 + i,
    saves: 10 + i,
  }));
}

function snapshotOf(user: User, prefix = "aaaa"): GraphSnapshot {
  return {
    user,
    media: kitMedia(user, prefix),
    reach_series: [{ day: "2026-12-10", reach: 900 }],
    audience: EMPTY_AUDIENCE,
    polled_at: NOW,
    intro: "Austin food creator.",
    past_brands: [{ id: "b1", name: "Topo Chico" }],
  };
}

function graphFetch(me: { user_id: string; username: string }): typeof fetch {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  return async (input) => {
    const url = String(input);
    if (url.startsWith(INSTAGRAM_CODE_EXCHANGE_URL)) return json({ access_token: "short", user_id: me.user_id });
    if (url.startsWith(INSTAGRAM_LONG_LIVED_URL)) return json({ access_token: "new-long-token", expires_in: 5184000 });
    if (url.includes(`${GRAPH_HOST}/`) && url.includes("/me?")) {
      return json({ ...me, name: "Name", account_type: "BUSINESS", followers_count: 1300, media_count: 0 });
    }
    return json({ data: [] });
  };
}

const liveSecrets = () => ({ ...emptySecrets(), IG_APP_ID: "id", IG_APP_SECRET: "secret", TOKEN_KEY: "test-only-token-key" });

let kv: ReturnType<typeof inspectableKv>;
let accounts: ReturnType<typeof createMemoryAccountStore>;
let sql: MemorySqlStore | null;
let emailToken: string;
let stateN = 0;

type Mode = "sql" | "kv";

async function setup(mode: Mode) {
  sql = mode === "sql" ? createMemorySqlStore() : null;
  setSqlStoreForTests(sql);
  if (mode === "sql") setHasHyperdriveForTests(true);
  accounts.accounts.set(ACCOUNT, {
    id: ACCOUNT,
    email: "creator@example.com",
    authUserId: "auth-creator",
    handle: "keep.me",
    igUserId: IG_A,
    disconnectedAt: null,
  });
  // The old Instagram's kit, with history, rates, hidden posts and (SQL) pitches + daily history.
  const user = kitUser();
  assert.equal(await writeGraphSnapshot(snapshotOf(user), "route"), true);
  const session = { handle: user.handle, userId: ACCOUNT };
  const card = normalizeRateCard({ rows: [{ deliverable: "reel", price: 900, visible: true }] });
  assert.equal(await persistOwnerRateCard(session, card, "route"), true);
  await kv.put(hiddenKitKey(ACCOUNT), JSON.stringify({ [kitMedia(user, "aaaa")[0]!.id]: NOW }));
  if (sql) {
    sql.insertCreatorRow("pitches", ACCOUNT);
    sql.insertCreatorRow("account_daily", ACCOUNT);
  }
  const token = await createServerSession({ handle: "", userId: ACCOUNT }, 3600, "route");
  assert.ok(token);
  emailToken = token;
  setSecretsForTests(liveSecrets());
  return user;
}

async function disconnect(): Promise<void> {
  const response = await disconnectInstagram(
    new Request(`https://pitchkit.app${AUTH_INSTAGRAM_DISCONNECT_PATH}`, {
      method: "POST",
      headers: { cookie: `${SESSION_COOKIE}=${emailToken}`, accept: "application/json" },
    }),
  );
  assert.deepEqual(await response.json(), { ok: true, location: "/signin?disconnected=1" });
}

async function connect(igUserId: string, username: string): Promise<Response> {
  const state = `switch-state-${++stateN}`;
  assert.equal(await bindOAuthState(state, ACCOUNT, "route"), true);
  mock.method(globalThis, "fetch", graphFetch({ user_id: igUserId, username }));
  const response = await finishLiveOAuth({
    request: new Request(`https://pitchkit.app/auth/instagram?code=ok&state=${state}`, {
      headers: { cookie: `${OAUTH_STATE_COOKIE}=${state}; ${SESSION_COOKIE}=${emailToken}` },
    }),
    code: "ok",
    state,
    secrets: liveSecrets(),
    bindToAccount: true,
  });
  mock.restoreAll();
  return response;
}

async function parkedIdFor(igUserId: string): Promise<string> {
  const parked = await readGraphSnapshotByIgUserId(igUserId, "route");
  assert.ok(parked, "parked kit still stored");
  assert.notEqual(parked.user.id, ACCOUNT);
  assert.equal(parked.user.parked_by, ACCOUNT);
  return parked.user.id;
}

beforeEach(() => {
  kv = inspectableKv();
  setHiddenKitNamespaceForTests(kv);
  setSecretsForTests(emptySecrets());
  accounts = createMemoryAccountStore();
  setAccountStoreForTests(accounts);
});

afterEach(() => {
  setHiddenKitNamespaceForTests(undefined);
  setSecretsForTests(undefined);
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  setAccountStoreForTests(undefined);
  mock.restoreAll();
});

for (const mode of ["sql", "kv"] as const) {
  describe(`Switch Instagram (${mode === "sql" ? "SQL owns the kit" : "KV snapshot"})`, () => {
    it("after a disconnect, a different Instagram connects with its own empty history at its own handle", async () => {
      await setup(mode);
      await disconnect();
      const response = await connect(IG_B, "new.one");
      assert.equal(response.headers.get("location"), "https://pitchkit.app/insights");
      const session = await resolveSession(sessionTokenFromSetCookie(response.headers.get("set-cookie")), "route");
      assert.deepEqual(session, { handle: "new.one", userId: ACCOUNT }, "same email account, new handle");

      const now = await readGraphSnapshot(ACCOUNT, "route");
      assert.ok(now);
      assert.equal(now.user.ig_user_id, IG_B);
      assert.equal(now.user.disconnected_at, null);
      assert.equal(now.media.length, 0, "no inherited posts");
      assert.deepEqual(now.reach_series, [], "no inherited reach");
      assert.equal(now.intro ?? null, null, "no inherited intro");
      assert.deepEqual(now.past_brands ?? [], [], "no inherited brands");
      assert.equal(now.rate_card ?? null, null, "no inherited rates");
      assert.equal(kv.raw(hiddenKitKey(ACCOUNT)), null, "no inherited hidden posts");
      if (sql) {
        assert.equal((await sql.listMediaByUserId(ACCOUNT)).length, 0);
        const profile = await sql.readKitProfile(ACCOUNT);
        assert.equal(profile?.intro ?? null, null);
        assert.deepEqual(profile?.past_brands ?? [], []);
        assert.equal(await sql.readRateCard(ACCOUNT), null);
        const counts = sql.countRowsForUser(ACCOUNT);
        assert.equal(counts.pitches, 0, "no inherited pitches");
        assert.equal(counts.account_daily, 0, "history starts from zero");
      }
      assert.ok(await loadPublicKit("new.one", new Date(NOW)), "new kit is public");
      // The earlier email session follows the account to the new kit.
      assert.deepEqual(await resolveSession(emailToken, "route"), { handle: "new.one", userId: ACCOUNT });
    });

    it("keeps the old history parked: not public, not polled, token still deleted", async () => {
      const user = await setup(mode);
      await disconnect();
      await connect(IG_B, "new.one");
      const parkedId = await parkedIdFor(IG_A);
      const parked = (await readGraphSnapshot(parkedId, "route"))!;
      assert.equal(parked.user.handle, "keep.me", "old handle stays reserved");
      assert.ok(parked.user.disconnected_at);
      assert.equal(parked.user.token_encrypted, null);
      assert.equal(parked.user.refresh_encrypted, null);
      assert.equal(parked.media.length, 3, "history kept");
      assert.ok(parked.media.every((row) => row.user_id === parkedId));
      assert.equal(parked.intro, "Austin food creator.");
      assert.equal(parked.rate_card?.rows[0]?.price, 900);
      assert.deepEqual(parked.reach_series, [{ day: "2026-12-10", reach: 900 }]);
      assert.ok(kv.raw(hiddenKitKey(parkedId)), "hidden posts kept with the old kit");
      if (sql) {
        assert.equal(sql.countRowsForUser(parkedId).pitches, 1);
        assert.equal(sql.countRowsForUser(parkedId).account_daily, 1);
        assert.ok((await sql.listHandles()).includes(user.handle));
      }
      assert.deepEqual(await readParkedUserIds(ACCOUNT, "route"), [parkedId]);

      // Not shown anywhere: old /k/<handle> is the missing-kit page.
      assert.equal(await loadPublicKit(user.handle, new Date(NOW)), null);
      // Not polled: no token, and the Insights-load poll never fetches.
      setSecretsForTests({ ...liveSecrets(), IG_USER_TOKEN: "operator-token" });
      assert.equal(await resolveAccessToken(parked.user, { ...liveSecrets(), IG_USER_TOKEN: "operator-token" }), null);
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

    it("disconnecting again and reconnecting the old Instagram brings its history and kit back", async () => {
      const user = await setup(mode);
      await disconnect();
      await connect(IG_B, "new.one");
      await disconnect();
      const response = await connect(IG_A, "keep.me");
      assert.equal(response.headers.get("location"), "https://pitchkit.app/insights");
      const session = await resolveSession(sessionTokenFromSetCookie(response.headers.get("set-cookie")), "route");
      assert.deepEqual(session, { handle: user.handle, userId: ACCOUNT });

      const back = (await readGraphSnapshot(ACCOUNT, "route"))!;
      assert.equal(back.user.ig_user_id, IG_A);
      assert.equal(back.user.disconnected_at, null);
      assert.equal(back.user.parked_by ?? null, null);
      // SQL keeps posts beyond the fetched page; a KV snapshot is replaced by
      // each poll (this fake Instagram returns no posts), as on any reconnect.
      if (sql) assert.equal(back.media.length, 3, "history back");
      assert.equal(back.intro, "Austin food creator.");
      assert.equal(back.rate_card?.rows[0]?.price, 900);
      assert.ok(kv.raw(hiddenKitKey(ACCOUNT)), "hidden posts back");
      if (sql) {
        assert.equal(sql.countRowsForUser(ACCOUNT).pitches, 1, "pitches back");
        assert.equal(sql.countRowsForUser(ACCOUNT).account_daily, 1);
      }
      assert.ok(await loadPublicKit(user.handle, new Date(NOW)), "old kit republished");
      assert.equal(await loadPublicKit("new.one", new Date(NOW)), null, "the other kit is parked now");
      const parkedB = await parkedIdFor(IG_B);
      assert.deepEqual(await readParkedUserIds(ACCOUNT, "route"), [parkedB], "only B is parked");
    });

    // Production 2026-12-12: an early live connect left a no-login row on the
    // seed id (handle `demo`) holding the Instagram being switched to.
    async function assertSwitchedOntoAccount(response: Response): Promise<void> {
      assert.equal(response.headers.get("location"), "https://pitchkit.app/insights");
      const session = await resolveSession(sessionTokenFromSetCookie(response.headers.get("set-cookie")), "route");
      assert.deepEqual(session, { handle: "new.one", userId: ACCOUNT });
      const now = (await readGraphSnapshot(ACCOUNT, "route"))!;
      assert.equal(now.user.ig_user_id, IG_B);
      assert.equal(now.user.handle, "new.one", "never lands on /k/demo");
      assert.equal((await readGraphSnapshotByIgUserId(IG_B, "route"))?.user.id, ACCOUNT);
      assert.equal(await readGraphSnapshot(DEMO_USER_ID, "route"), null, "leftover row gone, not resurrected");
      assert.notEqual(kv.raw(`${GRAPH_IG_PREFIX}${IG_B}`), DEMO_USER_ID, "no KV index left on the leftover row");
      await parkedIdFor(IG_A);
      assert.ok(await loadPublicKit("new.one", new Date(NOW)));
    }

    function leftoverDemo(): GraphSnapshot {
      return snapshotOf(
        kitUser({ id: DEMO_USER_ID, ig_user_id: IG_B, handle: "demo", token_encrypted: null, refresh_encrypted: null }),
        "dddd",
      );
    }

    it("a no-login leftover row holding the new Instagram does not block the switch", async () => {
      await setup(mode);
      accounts.accounts.set(DEMO_USER_ID, {
        id: DEMO_USER_ID, email: null, authUserId: null, handle: "demo", igUserId: IG_B, disconnectedAt: null,
      });
      assert.equal(await writeGraphSnapshot(leftoverDemo(), "route"), true);
      await disconnect();
      await assertSwitchedOntoAccount(await connect(IG_B, "new.one"));
    });

    if (mode === "sql") {
      it("the leftover row deleted from SQL but still in KV (graph:ig index) does not block the switch", async () => {
        await setup(mode);
        // KV keys from before Hyperdrive; the SQL row was deleted by hand.
        await kv.put(`${GRAPH_USER_PREFIX}${DEMO_USER_ID}`, JSON.stringify(leftoverDemo()));
        await kv.put(`${GRAPH_IG_PREFIX}${IG_B}`, DEMO_USER_ID);
        assert.equal(await sql!.findUserById(DEMO_USER_ID), null);
        await disconnect();
        await assertSwitchedOntoAccount(await connect(IG_B, "new.one"));
      });
    }

    it("connecting a different Instagram while one is still connected stays refused", async () => {
      const user = await setup(mode);
      const warn = mock.method(console, "warn", () => {});
      const response = await connect(IG_B, "new.one");
      assert.equal(response.headers.get("location"), "https://pitchkit.app/settings?error=oauth_account_connected&handle=new.one");
      // Workers logs name the refusal branch with ids only.
      const line = warn.mock.calls.find((call) => call.arguments[0] === "pitchkit.connect_refused");
      assert.ok(line, "refusal logged");
      assert.deepEqual(JSON.parse(String(line.arguments[1])), { reason: "still_connected", account_id: ACCOUNT, ig_user_id: IG_B });
      assert.equal(response.headers.get("set-cookie"), null, "email session kept");
      const still = (await readGraphSnapshot(ACCOUNT, "route"))!;
      assert.equal(still.user.ig_user_id, IG_A);
      assert.equal(still.media.length, 3);
      assert.ok(await loadPublicKit(user.handle, new Date(NOW)));
      assert.equal(await readGraphSnapshotByIgUserId(IG_B, "route"), null);
      assert.deepEqual(await readParkedUserIds(ACCOUNT, "route"), []);
    });

    it("an Instagram on another email account stays refused, even after a disconnect", async () => {
      await setup(mode);
      accounts.accounts.set(OTHER_ACCOUNT, {
        id: OTHER_ACCOUNT, email: "other@example.com", authUserId: "auth-other", handle: "theirs", igUserId: IG_C, disconnectedAt: null,
      });
      await writeGraphSnapshot(snapshotOf(kitUser({ id: OTHER_ACCOUNT, ig_user_id: IG_C, handle: "theirs" }), "cccc"), "route");
      await disconnect();
      const response = await connect(IG_C, "theirs");
      assert.equal(response.headers.get("location"), "https://pitchkit.app/signin?error=oauth_account_taken&handle=theirs");
      for (const secret of [OTHER_ACCOUNT, "other@example.com", "auth-other"]) {
        assert.ok(!response.headers.get("location")!.includes(secret), "nothing about the other account");
      }
      assert.equal((await readGraphSnapshot(OTHER_ACCOUNT, "route"))?.media.length, 3, "theirs untouched");
      assert.equal((await readGraphSnapshot(ACCOUNT, "route"))?.user.ig_user_id, IG_A, "ours not parked");
    });

    it("an Instagram another account parked stays refused", async () => {
      await setup(mode);
      accounts.accounts.set(OTHER_ACCOUNT, {
        id: OTHER_ACCOUNT, email: "other@example.com", authUserId: "auth-other", handle: "theirs", igUserId: IG_C, disconnectedAt: NOW,
      });
      await writeGraphSnapshot(
        snapshotOf(kitUser({ id: OTHER_ACCOUNT, ig_user_id: IG_C, handle: "theirs", disconnected_at: NOW, token_encrypted: null }), "cccc"),
        "route",
      );
      // The other account switched away from IG_C: it is parked under them.
      assert.equal(await switchInstagram({ accountId: OTHER_ACCOUNT, restoreUserId: null }, "route"), true);
      const parkedTheirs = (await readGraphSnapshotByIgUserId(IG_C, "route"))!;
      assert.equal(parkedTheirs.user.parked_by, OTHER_ACCOUNT);

      await disconnect();
      const response = await connect(IG_C, "theirs");
      assert.equal(response.headers.get("location"), "https://pitchkit.app/signin?error=oauth_account_taken&handle=theirs");
      for (const secret of [OTHER_ACCOUNT, "other@example.com", "auth-other"]) {
        assert.ok(!response.headers.get("location")!.includes(secret), "nothing about the other account");
      }
      assert.equal((await readGraphSnapshot(parkedTheirs.user.id, "route"))?.user.parked_by, OTHER_ACCOUNT, "still theirs");
      assert.equal((await readGraphSnapshot(ACCOUNT, "route"))?.user.ig_user_id, IG_A, "ours not parked");
    });

    it("Delete account erases every Instagram history, parked ones included", async () => {
      await setup(mode);
      await disconnect();
      await connect(IG_B, "new.one");
      const parkedId = await parkedIdFor(IG_A);

      const response = await disconnectOwner(
        new Request(`https://pitchkit.app${AUTH_DISCONNECT_PATH}`, {
          method: "POST",
          body: new URLSearchParams({ confirm: "delete" }),
          headers: { cookie: `${SESSION_COOKIE}=${emailToken}` },
        }),
      );
      assert.equal(response.headers.get("location"), "https://pitchkit.app/signin?deleted=1");
      for (const id of [ACCOUNT, parkedId]) {
        assert.equal(await readGraphSnapshot(id, "route"), null, `${id} erased`);
        assert.equal(kv.raw(`${GRAPH_USER_PREFIX}${id}`), null);
        assert.equal(kv.raw(hiddenKitKey(id)), null);
        if (sql) {
          assert.ok(Object.values(sql.countRowsForUser(id)).every((n) => n === 0), `${id}: no SQL rows left`);
        }
      }
      assert.equal(kv.raw(`${GRAPH_PARKED_PREFIX}${ACCOUNT}`), null);
      assert.equal(await readGraphSnapshotByIgUserId(IG_A, "route"), null);
      assert.equal(await readGraphSnapshotByHandle("keep.me", "route"), null);
      assert.equal(await readGraphSnapshotByIgUserId(IG_B, "route"), null);
      assert.deepEqual(
        kv.keys().filter((key) => key.startsWith("graph:") && (kv.raw(key) ?? "") !== ""),
        [],
        "no graph keys left",
      );
    });
  });
}

describe("SqlStore.switchInstagram (Hyperdrive statements)", () => {
  function recording(rows: Record<string, SqlQueryRow[]>) {
    const calls: { text: string; values: readonly unknown[] }[] = [];
    let transactions = 0;
    const executor: SqlExecutor = {
      async query(text, values = []) {
        calls.push({ text, values });
        for (const [needle, result] of Object.entries(rows)) if (text.includes(needle)) return result as never;
        return [];
      },
      async transaction(fn) {
        transactions += 1;
        return fn(executor);
      },
    };
    return { executor, calls, transactions: () => transactions };
  }

  it("parks a disconnected kit in one transaction: new row, kit columns, then every creator table", async () => {
    const rec = recording({
      "AND parked_by IS NULL FOR UPDATE": [{ id: ACCOUNT, ig_user_id: IG_A, handle: "keep.me", disconnected_at: NOW }],
    });
    const ok = await createSqlStore(rec.executor).switchInstagram({ accountId: ACCOUNT, parkedId: "P", restoreUserId: null });
    assert.equal(ok, true);
    assert.equal(rec.transactions(), 1);
    const texts = rec.calls.map((c) => c.text);
    assert.equal(texts[1], INSERT_PARKED_USER_SQL);
    assert.deepEqual(rec.calls[1]!.values, ["P", ACCOUNT]);
    assert.equal(texts[2], COPY_KIT_COLUMNS_SQL);
    assert.deepEqual(rec.calls[2]!.values, ["P", ACCOUNT]);
    assert.equal(texts[3], CLEAR_KIT_COLUMNS_SQL);
    assert.deepEqual(rec.calls[4]!.values, ["P", IG_A, "keep.me"]);
    assert.deepEqual(texts.slice(5), CREATOR_TABLES.map(moveCreatorTableSql));
    assert.match(COPY_KIT_COLUMNS_SQL, /contact_email = f\.contact_email/);
    assert.match(COPY_KIT_COLUMNS_SQL, /history_started_at = f\.history_started_at/);
    assert.doesNotMatch(COPY_KIT_COLUMNS_SQL, /\b(email|auth_user_id|plan|stripe_customer_id) = /);
  });

  it("refuses to park a connected kit (one kit at a time)", async () => {
    const rec = recording({
      "AND parked_by IS NULL FOR UPDATE": [{ id: ACCOUNT, ig_user_id: IG_A, handle: "keep.me", disconnected_at: null }],
    });
    assert.equal(await createSqlStore(rec.executor).switchInstagram({ accountId: ACCOUNT, parkedId: "P", restoreUserId: null }), false);
    assert.equal(rec.calls.length, 1, "nothing written");
  });

  it("restores only a kit this account parked, then deletes the parked row", async () => {
    const none = recording({ "AND parked_by IS NULL FOR UPDATE": [{ id: ACCOUNT, ig_user_id: null, handle: null, disconnected_at: null }] });
    assert.equal(await createSqlStore(none.executor).switchInstagram({ accountId: ACCOUNT, parkedId: "P", restoreUserId: "R" }), false);

    const rec = recording({
      "AND parked_by IS NULL FOR UPDATE": [{ id: ACCOUNT, ig_user_id: null, handle: null, disconnected_at: null }],
      "AND parked_by = $2 FOR UPDATE": [{ id: "R", ig_user_id: IG_A, handle: "keep.me" }],
    });
    assert.equal(await createSqlStore(rec.executor).switchInstagram({ accountId: ACCOUNT, parkedId: "P", restoreUserId: "R" }), true);
    const last = rec.calls[rec.calls.length - 1]!;
    assert.match(last.text, /DELETE FROM users WHERE id = \$1 AND parked_by = \$2/);
    assert.deepEqual(last.values, ["R", ACCOUNT]);
  });

  it("lists parked rows, and answers [] before db/020 is applied", async () => {
    const rec = recording({ "WHERE parked_by = $1": [{ id: "P1" }, { id: "P2" }] });
    assert.deepEqual(await createSqlStore(rec.executor).listParkedUserIds(ACCOUNT), ["P1", "P2"]);
    const missing = createSqlStore({
      async query() {
        throw new Error('column "parked_by" does not exist');
      },
    });
    assert.deepEqual(await missing.listParkedUserIds(ACCOUNT), []);
  });
});
