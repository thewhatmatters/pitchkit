import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { kitExtrasFromStored } from "./kit-layout";
import { ADMIN1_FIELD_COPY, admin1Kind, kitLocationLine, placeLabel } from "./places-label";

describe("placeLabel", () => {
  it("City, State for US / CA / AU", () => {
    assert.equal(placeLabel({ country_code: "US", country_name: "United States", admin1_name: "Texas", city_name: "Austin" }), "Austin, Texas");
    assert.equal(placeLabel({ country_code: "CA", country_name: "Canada", admin1_name: "Quebec", city_name: "Montréal" }), "Montréal, Quebec");
    assert.equal(placeLabel({ country_code: "AU", country_name: "Australia", admin1_name: null, city_name: "Perth" }), "Perth, Australia");
  });

  it("City, Country elsewhere; country alone; nothing", () => {
    assert.equal(placeLabel({ country_code: "FR", country_name: "France", admin1_name: "Auvergne-Rhône-Alpes", city_name: "Lyon" }), "Lyon, France");
    assert.equal(placeLabel({ country_code: "FR", country_name: "France", admin1_name: null, city_name: null }), "France");
    assert.equal(placeLabel({ country_code: "US", country_name: "United States", admin1_name: "Texas", city_name: null }), "Texas, United States");
    assert.equal(placeLabel({ country_code: null, country_name: null, admin1_name: null, city_name: null }), null);
  });

  it("the kit keeps the old free text until a place is picked", () => {
    assert.equal(kitLocationLine({ place: null, city: "Austin, TX" }), "Austin, TX");
    assert.equal(kitLocationLine({ place: { label: "Austin, Texas" }, city: "Austin, TX" }), "Austin, Texas");
    assert.equal(kitLocationLine({ place: { label: " " }, city: " " }), null);
  });

  it("the kit line reads a stored place over the free text", () => {
    const place = {
      country_code: "US",
      country_name: "United States",
      admin1_id: "US.IL",
      admin1_name: "Illinois",
      city_geoname_id: 4250542,
      city_name: "Springfield",
      label: "Springfield, Illinois",
    };
    const base = { contact_email: null, topics: [], reply_note: null };
    assert.equal(kitExtrasFromStored({ details: { ...base, city: "Springfield", place }, nonFollowerReachPercent: null }).city, "Springfield, Illinois");
    assert.equal(kitExtrasFromStored({ details: { ...base, city: "Austin, TX", place: null }, nonFollowerReachPercent: null }).city, "Austin, TX");
  });

  it("State / Province / Region by country", () => {
    assert.equal(ADMIN1_FIELD_COPY[admin1Kind("US")].label, "State");
    assert.equal(ADMIN1_FIELD_COPY[admin1Kind("CA")].placeholder, "Search provinces");
    assert.equal(ADMIN1_FIELD_COPY[admin1Kind("FR")].label, "Region");
    assert.equal(admin1Kind(null), "region");
  });
});
