/**
 * Workers Builds deploys main. This branch must be safe to merge BEFORE
 * Randy applies db/006+ and turns Hyperdrive back on: no Hyperdrive binding,
 * no Supabase keys → everything behaves as it does today (KV kit pages,
 * Instagram login, no cron work). And if Hyperdrive is turned on before the
 * migrations run, kit reads/writes still fall back to KV.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { resolveAccountStore } from "./account-store";
import { handleEmailStart } from "./email-signin";
import { emptySecrets, hasEmailSignIn, setSecretsForTests } from "./env";
import { EMPTY_AUDIENCE, readGraphSnapshotByHandle, writeGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import type { User } from "./schema";
import { resolveSession } from "./session";
import { mintSessionToken } from "./session-test-helpers";
import { runSnapshotCron } from "./snapshot-cron";
import {
  createMemorySqlStore,
  resetSqlStoreForTests,
  resolveSqlStore,
  setSqlStoreForTests,
  type SqlStore,
} from "./sql-store";

const user: User = {
  id: "44444444-4444-4444-8444-444444444444",
  ig_user_id: "ig-safe",
  handle: "merge.safe",
  name: "Safe",
  avatar_r2_key: null,
  followers: 10,
  media_count: 0,
  token_encrypted: "enc",
  refresh_encrypted: null,
  token_expires_at: null,
  connected_at: "2026-11-01T00:00:00.000Z",
  disconnected_at: null,
  consent_index: false,
  ig_account_type: "BUSINESS",
  disclosure_version: 1,
};

afterEach(() => {
  setSecretsForTests(undefined);
  setHiddenKitNamespaceForTests(undefined);
  resetSqlStoreForTests();
  resetHyperdriveForTests();
});

describe("merge safety: main deploys before migrations / Hyperdrive / Supabase", () => {
  it("wrangler binds Hyperdrive to the one pitchkit config id (no invented ids)", () => {
    const wrangler = readFileSync(join(process.cwd(), "wrangler.jsonc"), "utf8");
    assert.match(wrangler, /^\s+"hyperdrive":/m);
    const entries = [
      ...wrangler.matchAll(
        /"binding": "(HYPERDRIVE(?:_PREVIEW)?)",\s*"id": "([0-9a-f]+)",\s*"localConnectionString": "([^"]+)"/g,
      ),
    ].map((m) => [m[1], m[2], m[3]]);
    const local = "postgres://postgres:postgres@127.0.0.1:5432/postgres";
    assert.deepEqual(entries, [
      ["HYPERDRIVE", "bf225442516d44f599e083b72df886cd", local],
      ["HYPERDRIVE_PREVIEW", "bf225442516d44f599e083b72df886cd", local],
    ]);
  });

  it("wrangler Hyperdrive localConnectionString is a loopback placeholder so `opennextjs-cloudflare deploy` (getPlatformProxy) runs in CI", () => {
    const wrangler = readFileSync(join(process.cwd(), "wrangler.jsonc"), "utf8");
    const locals = [...wrangler.matchAll(/"localConnectionString": "([^"]+)"/g)].map((m) => m[1]);
    assert.equal(locals.length, 2);
    for (const uri of locals) assert.match(uri, /^postgres:\/\/postgres:postgres@127\.0\.0\.1:5432\/postgres$/);
    assert.doesNotMatch(wrangler, /supabase\.(co|com)|pooler\.supabase/);
  });

  it("today's env (Instagram secrets, no Hyperdrive, no Supabase): KV kit + Instagram session work, email + cron are off", async () => {
    setSecretsForTests({ ...emptySecrets(), IG_APP_ID: "id", IG_APP_SECRET: "s" });
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    assert.equal(await resolveSqlStore("route"), null);
    assert.equal(await resolveAccountStore("route"), null);
    assert.equal(hasEmailSignIn({ ...emptySecrets(), IG_APP_ID: "id", IG_APP_SECRET: "s" }), false);

    assert.equal(
      await writeGraphSnapshot(
        { user, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: "", intro: "Hi" },
        "route",
      ),
      true,
    );
    const kit = await readGraphSnapshotByHandle(user.handle, "route");
    assert.equal(kit?.intro, "Hi");
    const token = await mintSessionToken(user.handle, user.id);
    assert.equal((await resolveSession(token, "route"))?.handle, user.handle);

    const email = await handleEmailStart(
      new Request("http://localhost/auth/email", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=a%40b.co",
      }),
    );
    assert.equal(email.headers.get("location"), "http://localhost/signin?error=email_off");
    assert.deepEqual(await runSnapshotCron({}, new Date()), { ran: false, selected: 0, outcomes: {} });
  });

  it("Hyperdrive on before db/006+ ran: kit reads and writes fall back to KV", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const missing = () => Promise.reject(new Error('relation "kit_profile" does not exist'));
    const base = createMemorySqlStore();
    const preMigration: SqlStore = {
      ...base,
      readKitProfile: missing,
      upsertKitProfile: async () => false,
      upsertInstagramConnection: async () => false,
    };
    setSqlStoreForTests(preMigration);
    setHasHyperdriveForTests(true);
    assert.equal(
      await writeGraphSnapshot(
        { user, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: "", intro: "Hi" },
        "route",
      ),
      true,
      "KV fallback",
    );
    assert.equal((await readGraphSnapshotByHandle(user.handle, "route"))?.intro, "Hi");
  });
});
