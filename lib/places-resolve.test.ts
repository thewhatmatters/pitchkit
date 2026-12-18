import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { EMPTY_KIT_PROFILE, parseKitProfileBody, parseKitPlaceSelection } from "./kit-profile";
import { createSqlStore, SELECT_KIT_PROFILE_SQL, UPDATE_KIT_PLACE_SQL } from "./sql-store";
import { resolvePlaceSelection } from "./places-resolve";
import { fixturePlacesDb } from "./places-test-helpers";

describe("place selection in the profile body", () => {
  it("accepts ids, null, or nothing; refuses a bad shape", () => {
    assert.deepEqual(parseKitPlaceSelection({ country_code: "US", admin1_id: "US.IL", city_geoname_id: 4250542 }), {
      ok: true,
      selection: { country_code: "US", admin1_id: "US.IL", city_geoname_id: 4250542 },
    });
    assert.deepEqual(parseKitPlaceSelection(null), { ok: true, selection: null });
    assert.equal(parseKitPlaceSelection({ country_code: "usa" }).ok, false);
    assert.equal(parseKitPlaceSelection({ country_code: "US", admin1_id: "CA.10" }).ok, false);
    assert.equal(parseKitPlaceSelection({ country_code: "US", city_geoname_id: -1 }).ok, false);
    assert.equal(parseKitProfileBody({ details: { place: { country_code: "U" } } }).ok, false);
  });

  it("a sent place comes back as a selection; a cleared one clears", () => {
    const sent = parseKitProfileBody({ details: { city: null, place: { country_code: "US", city_geoname_id: 4250542 } } });
    assert.ok(sent.ok);
    assert.deepEqual(sent.place, { country_code: "US", admin1_id: null, city_geoname_id: 4250542 });
    const cleared = parseKitProfileBody({ details: { place: null } });
    assert.ok(cleared.ok);
    assert.equal(cleared.place, null);
    assert.equal(cleared.profile.details?.place, null);
    const untouched = parseKitProfileBody({ details: { topics: ["Food"] } });
    assert.ok(untouched.ok);
    assert.equal(untouched.place, undefined);
    assert.equal("place" in (untouched.profile.details ?? {}), false);
  });
});

describe("resolvePlaceSelection (PGlite, db/021)", () => {
  let db: Awaited<ReturnType<typeof fixturePlacesDb>>;
  before(async () => {
    db = await fixturePlacesDb([5016450]);
  });
  after(async () => {
    await db.close();
  });

  it("names a city and fills its state when none was picked", async () => {
    assert.deepEqual(await resolvePlaceSelection(db, { country_code: "US", admin1_id: null, city_geoname_id: 4250542 }), {
      ok: true,
      place: {
        country_code: "US",
        country_name: "United States",
        admin1_id: "US.IL",
        admin1_name: "Illinois",
        city_geoname_id: 4250542,
        city_name: "Springfield",
        label: "Springfield, Illinois",
      },
    });
  });

  it("City, Country outside US / CA / AU; country alone", async () => {
    const lyon = await resolvePlaceSelection(db, { country_code: "BR", admin1_id: null, city_geoname_id: 3448439 });
    assert.ok(lyon.ok);
    assert.equal(lyon.place.label, "São Paulo, Brazil");
    const sg = await resolvePlaceSelection(db, { country_code: "SG", admin1_id: null, city_geoname_id: null });
    assert.ok(sg.ok);
    assert.equal(sg.place.label, "Singapore");
  });

  it("refuses unknown, mismatched or retired places", async () => {
    const bad = { ok: false, error: "invalid_place" };
    assert.deepEqual(await resolvePlaceSelection(db, { country_code: "FR", admin1_id: null, city_geoname_id: null }), bad);
    assert.deepEqual(await resolvePlaceSelection(db, { country_code: "CA", admin1_id: null, city_geoname_id: 4250542 }), bad);
    assert.deepEqual(await resolvePlaceSelection(db, { country_code: "US", admin1_id: "US.MO", city_geoname_id: 4250542 }), bad);
    assert.deepEqual(await resolvePlaceSelection(db, { country_code: "US", admin1_id: "US.ZZ", city_geoname_id: null }), bad);
    assert.deepEqual(await resolvePlaceSelection(db, { country_code: "US", admin1_id: null, city_geoname_id: 5016450 }), bad);
  });
});

describe("kit_profile place columns before db/022", () => {
  const place = {
    country_code: "US",
    country_name: "United States",
    admin1_id: "US.IL",
    admin1_name: "Illinois",
    city_geoname_id: 4250542,
    city_name: "Springfield",
    label: "Springfield, Illinois",
  };
  function storeWithoutPlaceColumns() {
    return createSqlStore({
      async query<T>(text: string): Promise<T[]> {
        if (text === UPDATE_KIT_PLACE_SQL) throw new Error('column "place_country_code" does not exist');
        if (text === SELECT_KIT_PROFILE_SQL) {
          // to_jsonb(kp) ->> 'place_*' reads null when the columns are missing.
          return [{ intro: "Hi", past_brands: [], theme: "paper", topics: [], city: "Austin, TX", reply_note: null, contact_email: null }] as T[];
        }
        return [];
      },
    });
  }

  it("saves without a place still work; a save with a place fails", async () => {
    const store = storeWithoutPlaceColumns();
    const details = { contact_email: null, topics: [], city: "Austin, TX", reply_note: null };
    assert.equal(await store.upsertKitProfile("u1", { ...EMPTY_KIT_PROFILE, details: { ...details, place: null } }), true);
    assert.equal(await store.upsertKitProfile("u1", { ...EMPTY_KIT_PROFILE, details: { ...details, place } }), false);
  });

  it("reads keep the free text and no place", async () => {
    const profile = await storeWithoutPlaceColumns().readKitProfile("u1");
    assert.equal(profile?.details.city, "Austin, TX");
    assert.equal(profile?.details.place, null);
  });
});
