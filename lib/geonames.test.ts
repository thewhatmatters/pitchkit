import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAdmin1Codes, parseCities, parseCountryInfo } from "./geonames";
import { FIXTURE_ADMIN1, FIXTURE_CITIES, FIXTURE_COUNTRY_INFO } from "./places-test-helpers";

const countries = parseCountryInfo(FIXTURE_COUNTRY_INFO);
const codes = new Set(countries.map((c) => c.code));
const admin1 = parseAdmin1Codes(FIXTURE_ADMIN1, codes);
const cities = parseCities(FIXTURE_CITIES, codes, new Set(admin1.map((a) => a.id)));

describe("GeoNames parsers", () => {
  it("reads countries, skipping the header", () => {
    assert.equal(countries.length, 6);
    assert.deepEqual(countries[0], {
      code: "US",
      name: "United States",
      search_name: "united states",
      geoname_id: 6252001,
      population: 327167434,
    });
  });

  it("drops admin1 rows for unknown countries and normalizes names", () => {
    assert.equal(admin1.some((a) => a.id === "XX.01"), false);
    const sp = admin1.find((a) => a.id === "BR.27")!;
    assert.equal(sp.name, "São Paulo");
    assert.equal(sp.search_name, "sao paulo");
  });

  it("drops historical places and unknown countries; unknown admin1 becomes null", () => {
    const ids = new Set(cities.map((c) => c.geoname_id));
    assert.equal(ids.has(9999901), false, "PPLH");
    assert.equal(ids.has(9999902), false, "country ZZ");
    assert.equal(cities.find((c) => c.geoname_id === 5016450)!.admin1_id, null, "US.MN not in the admin1 file");
    assert.equal(cities.find((c) => c.geoname_id === 1880252)!.admin1_id, null, "no admin1");
    assert.equal(cities.find((c) => c.geoname_id === 4671654)!.admin1_id, "US.TX");
  });

  it("keeps one row per spelling, own name primary, non-Latin alternates out", () => {
    const montreal = cities.find((c) => c.geoname_id === 6077243)!;
    assert.deepEqual(montreal.names, [{ search_name: "montreal", is_primary: true }]);
    const austin = cities.find((c) => c.geoname_id === 4671654)!;
    assert.deepEqual(austin.names, [
      { search_name: "austin", is_primary: true },
      { search_name: "ostin", is_primary: false },
    ]);
    const munich = cities.find((c) => c.geoname_id === 2867714)!;
    assert.deepEqual(
      munich.names.map((n) => n.search_name),
      ["munich", "munchen", "muenchen", "monaco di baviera"],
    );
  });
});
