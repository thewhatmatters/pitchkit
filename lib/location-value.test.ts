import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_LOCATION, withAdmin1, withCity, withCountry, type LocationValue } from "./location-value";

const US = { code: "US", name: "United States" };
const IL = { id: "US.IL", name: "Illinois" };
const SPRINGFIELD = { id: 4250542, name: "Springfield", admin1_id: "US.IL", admin1_name: "Illinois" };
const full: LocationValue = { country: US, admin1: IL, city: SPRINGFIELD };

describe("location value rules", () => {
  it("clearing the country (empty text + leave, or Clear country) clears State and City", () => {
    assert.deepEqual(withCountry(full, null), EMPTY_LOCATION);
  });

  it("another country clears State and City; the same country keeps them", () => {
    assert.deepEqual(withCountry(full, { code: "CA", name: "Canada" }), { country: { code: "CA", name: "Canada" }, admin1: null, city: null });
    assert.equal(withCountry(full, US), full);
  });

  it("clearing or changing the State clears City; the same State keeps it", () => {
    assert.deepEqual(withAdmin1(full, null), { country: US, admin1: null, city: null });
    assert.deepEqual(withAdmin1(full, { id: "US.MO", name: "Missouri" }), { country: US, admin1: { id: "US.MO", name: "Missouri" }, city: null });
    assert.equal(withAdmin1(full, IL), full);
  });

  it("clearing the City keeps Country and State", () => {
    assert.deepEqual(withCity(full, null), { country: US, admin1: IL, city: null });
  });

  it("a city picked with no State fills the State from the city", () => {
    assert.deepEqual(withCity({ country: US, admin1: null, city: null }, SPRINGFIELD), full);
  });
});

describe("location field visibility", async () => {
  const { admin1FieldShown, showOldText } = await import("./location-value");
  it("State field: hidden for zero or one admin1, shown while loading and for two or more", () => {
    assert.equal(admin1FieldShown(0), false);
    assert.equal(admin1FieldShown(1), false);
    assert.equal(admin1FieldShown(2), true);
    assert.equal(admin1FieldShown(null), true);
  });
  it("'You had …' only while the lists can load and nothing is picked", () => {
    assert.equal(showOldText("Austin, TX", EMPTY_LOCATION, false), true);
    assert.equal(showOldText("Austin, TX", EMPTY_LOCATION, true), false);
    assert.equal(showOldText("Austin, TX", full, false), false);
    assert.equal(showOldText(null, EMPTY_LOCATION, false), false);
  });
});
