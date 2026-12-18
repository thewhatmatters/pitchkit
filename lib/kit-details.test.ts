import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { EMPTY_AUDIENCE, persistOwnerKitProfile, readGraphSnapshot, writeGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import { assemblePublicKit } from "./kit";
import {
  EMPTY_KIT_DETAILS,
  normalizeContactEmail,
  normalizeKitDetails,
  normalizeTopics,
  parseKitProfileBody,
  type KitProfile,
} from "./kit-profile";
import type { SqlExecutor } from "./postgres";
import { nonFollowerReachPercent, parseReachFollowType } from "./reach-follow-type";
import type { User } from "./schema";
import { seedOwnerMedia } from "./seed";
import {
  createMemorySqlStore,
  createSqlStore,
  resetSqlStoreForTests,
  setSqlStoreForTests,
  UPDATE_CONTACT_EMAIL_SQL,
  UPSERT_KIT_PROFILE_SQL,
} from "./sql-store";

const NOW = new Date("2026-12-11T12:00:00.000Z");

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

const DETAILS = {
  contact_email: "noor@example.com",
  topics: ["Austin food", "Cheap eats"],
  city: "Austin, Texas",
  reply_note: "Usually replies within 2 days",
  place: null,
};

function profile(details = DETAILS): KitProfile {
  return { intro: "Hi", past_brands: [], theme: "paper", details };
}

afterEach(() => {
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  setHiddenKitNamespaceForTests(undefined);
});

describe("kit details", () => {
  it("normalizes email, topics, city and reply note", () => {
    assert.equal(normalizeContactEmail(" noor@example.com "), "noor@example.com");
    assert.equal(normalizeContactEmail("Noor <noor@example.com>"), null);
    assert.equal(normalizeContactEmail("not an email"), null);
    assert.deepEqual(normalizeTopics(["Food", " food ", "", "a".repeat(40), "B", "C", "D", "E"]), [
      "Food",
      "a".repeat(24),
      "B",
      "C",
      "D",
    ]);
    assert.deepEqual(normalizeKitDetails({ city: "  Austin,\n Texas ", reply_note: "" }), {
      ...EMPTY_KIT_DETAILS,
      city: "Austin, Texas",
    });
    assert.deepEqual(normalizeKitDetails(null), EMPTY_KIT_DETAILS);
  });

  it("rejects a bad contact email and wrong types on the owner POST", () => {
    assert.deepEqual(parseKitProfileBody({ details: { contact_email: "nope" } }), { ok: false, error: "invalid_email" });
    assert.equal(parseKitProfileBody({ details: { topics: "food" } }).ok, false);
    assert.equal(parseKitProfileBody({ details: { city: 3 } }).ok, false);
    const ok = parseKitProfileBody({ intro: "Hi", details: { ...DETAILS, contact_email: "" } });
    assert.equal(ok.ok, true);
    assert.equal(ok.ok && ok.profile.details?.contact_email, null);
  });

  it("KV path: persists details on the Graph snapshot and keeps them through a poll write", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const user = liveUser();
    await writeGraphSnapshot({ user, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: NOW.toISOString() });
    assert.equal(await persistOwnerKitProfile({ handle: user.handle, userId: user.id }, profile()), true);
    // A poll snapshot without profile fields must not clear them.
    await writeGraphSnapshot({ user, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: NOW.toISOString() });
    assert.deepEqual((await readGraphSnapshot(user.id))?.details, DETAILS);
  });

  it("SQL path: kit_profile columns plus users.contact_email", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const sql = createMemorySqlStore();
    setSqlStoreForTests(sql);
    setHasHyperdriveForTests(true);
    const user = liveUser();
    await sql.upsertUser(user);
    assert.equal(await persistOwnerKitProfile({ handle: user.handle, userId: user.id }, profile()), true);
    assert.deepEqual((await sql.readKitProfile(user.id))?.details, DETAILS);
    assert.deepEqual((await readGraphSnapshot(user.id, "route"))?.details, DETAILS);
  });

  it("SQL store writes topics / city / reply note to kit_profile and the email to users", async () => {
    const calls: { text: string; values: readonly unknown[] }[] = [];
    const executor: SqlExecutor = {
      async query(text, values = []) {
        calls.push({ text, values });
        return [];
      },
    };
    const store = createSqlStore(executor);
    assert.equal(await store.upsertKitProfile("u1", profile()), true);
    assert.equal(calls[0]!.text, UPSERT_KIT_PROFILE_SQL);
    assert.deepEqual(calls[0]!.values.slice(4), [DETAILS.topics, DETAILS.city, DETAILS.reply_note]);
    assert.equal(calls[1]!.text, UPDATE_CONTACT_EMAIL_SQL);
    assert.deepEqual(calls[1]!.values, ["u1", DETAILS.contact_email]);
  });
});

describe("non-follower reach share", () => {
  const payload = {
    data: [
      {
        name: "reach",
        total_value: {
          breakdowns: [
            {
              dimension_keys: ["follow_type"],
              results: [
                { dimension_values: ["FOLLOWER"], value: 2900 },
                { dimension_values: ["NON_FOLLOWER"], value: 7100 },
              ],
            },
          ],
        },
      },
    ],
  };

  it("parses the follow_type breakdown and gives the non-follower percent", () => {
    const split = parseReachFollowType(payload, "2026-11-13", "2026-12-10");
    assert.deepEqual(split, { follower: 2900, non_follower: 7100, since: "2026-11-13", until: "2026-12-10" });
    assert.equal(nonFollowerReachPercent(split), 71);
    assert.equal(parseReachFollowType({ data: [] }, "a", "b"), null);
    assert.equal(nonFollowerReachPercent({ follower: 0, non_follower: 0, since: "a", until: "b" }), null);
    assert.equal(nonFollowerReachPercent("garbage"), null);
  });

  it("reaches the public kit only with Insights, never invented", () => {
    const user = liveUser();
    const media = seedOwnerMedia.map((row) => ({ ...row, user_id: user.id }));
    const split = parseReachFollowType(payload, "2026-11-13", "2026-12-10");
    assert.equal(assemblePublicKit(user, media, NOW, { reach_follow_type: split })?.nonFollowerReachPercent, 71);
    assert.equal(assemblePublicKit(user, media, NOW, {})?.nonFollowerReachPercent, null);
    const noInsights = media.map((row) => ({ ...row, reach: null, saves: null, shares: null, impressions: null, insights_fetched_at: null }));
    assert.equal(assemblePublicKit(user, noInsights, NOW, { reach_follow_type: split })?.nonFollowerReachPercent, null);
  });
});
