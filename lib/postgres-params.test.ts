/**
 * Live bug 2026-12-14: city (and every owner kit save) would not save on pitchkit.app.
 * Production runs postgres.js with `fetch_types: false` (Hyperdrive), which has no
 * array serializers and serializes every param by the type Postgres describes:
 * - a JS array for `$n::text[]` went over as `'' + value` → 22P02 malformed array literal;
 * - a JSON string for `$n::jsonb` was JSON-stringified again → a jsonb *string*, failing the
 *   array CHECKs (kit_profile.past_brands, rate_cards.usage_lines, pitch_views.sections) and
 *   `jsonb_to_recordset` (rates);
 * - a `text[]` column reads back as the raw literal `{a,b}`.
 * Both write bugs were swallowed into `persist_failed`. These tests pin the fixes.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as historyStore from "./history-store";
import { EMPTY_KIT_PROFILE } from "./kit-profile";
import * as pitches from "./pitches";
import { asQueryRows, queryOn, toPgArrayLiteral, toSqlParams, type SqlQueryRow } from "./postgres";
import * as sqlStore from "./sql-store";
import { createSqlStore, SELECT_KIT_PROFILE_SQL, UPSERT_KIT_PROFILE_SQL } from "./sql-store";

function sqlConstants(): [string, string][] {
  return [sqlStore, pitches, historyStore].flatMap((mod) =>
    Object.entries(mod).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && /\$\d+/.test(entry[1]),
    ),
  );
}

describe("SQL params under postgres.js fetch_types: false", () => {
  it("encodes a JS array as a quoted, escaped Postgres array literal", () => {
    assert.equal(toPgArrayLiteral([]), "{}");
    assert.equal(toPgArrayLiteral(["Food"]), '{"Food"}');
    assert.equal(
      toPgArrayLiteral(['say "hi"', "a,b", "{x}", "back\\slash", "", "NULL", null]),
      '{"say \\"hi\\"","a,b","{x}","back\\\\slash","","NULL",NULL}',
    );
    assert.throws(() => toPgArrayLiteral([["nested"]]), TypeError);
  });

  it("never hands postgres.js a raw JS array", async () => {
    const seen: unknown[][] = [];
    const query = queryOn({
      unsafe: (async (_text: string, values: unknown[]) => {
        seen.push(values);
        return [];
      }) as never,
    });
    await query("SELECT $1::text[], $2, $3", [["a", "b"], "x", null]);
    assert.deepEqual(seen[0], ['{"a","b"}', "x", null]);
    assert.ok(toSqlParams([[1], {}, 2]).every((v) => !Array.isArray(v)));
  });

  it("the kit profile save sends topics as a literal and past_brands through text", async () => {
    const calls: { text: string; values: unknown[] }[] = [];
    const store = createSqlStore({
      query: queryOn({
        unsafe: (async (text: string, values: unknown[]) => {
          calls.push({ text, values });
          return [];
        }) as never,
      }),
    });
    const ok = await store.upsertKitProfile("u1", {
      ...EMPTY_KIT_PROFILE,
      past_brands: [{ id: "acme", name: "Acme" }],
      details: { contact_email: null, topics: ["Food", "Travel"], city: "Austin, Texas", reply_note: null, place: null },
    });
    assert.equal(ok, true);
    const upsert = calls.find((c) => c.text === UPSERT_KIT_PROFILE_SQL)!;
    assert.equal(upsert.values[4], '{"Food","Travel"}');
    assert.equal(upsert.values[5], "Austin, Texas");
    assert.equal(upsert.values[2], '[{"id":"acme","name":"Acme"}]');
    assert.match(UPSERT_KIT_PROFILE_SQL, /\$3::text::jsonb/);
  });

  it("every jsonb param is cast through text (no double-encoded JSON)", () => {
    const offenders = sqlConstants()
      .filter(([, sql]) => /\$\d+::jsonb/.test(sql))
      .map(([name]) => name);
    assert.deepEqual(offenders, []);
  });

  it("audience rows stored as a jsonb string before the fix read back as objects", async () => {
    const audience = { country: [{ label: "US", percent: 50 }] };
    const history = historyStore.createSqlHistoryStore({
      query: async <T,>() =>
        asQueryRows<T & SqlQueryRow>([
          { captured_on: "2026-12-12", audience: JSON.stringify(audience), fetched_at: "2026-12-12T00:00:00Z" },
        ]),
    });
    assert.deepEqual((await history.lastAudience("u1"))?.audience, audience);
    assert.deepEqual(await history.audienceInMonth("u1", "2026-12-01", "2027-01-01"), audience);
  });

  it("topics read back as JSON, not a raw array literal", () => {
    assert.match(SELECT_KIT_PROFILE_SQL, /to_jsonb\(kp\.topics\) AS topics/);
  });
});
