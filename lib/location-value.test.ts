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
