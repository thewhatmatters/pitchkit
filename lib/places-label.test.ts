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

describe("country ranking", async () => {
  const { rankCountryOptions, COUNTRY_KEYWORDS } = await import("./places-label");
  const countries = [
    "American Samoa",
    "Ukraine",
    "United Arab Emirates",
    "United Kingdom",
    "United States",
    "United States Minor Outlying Islands",
    "The Netherlands",
    "Tunisia",
  ].map((label) => {
    const code = { "United Kingdom": "GB", "United States": "US", "United Arab Emirates": "AE", "The Netherlands": "NL" }[label] ?? label;
    return { label, keywords: COUNTRY_KEYWORDS[code] ?? [] };
  });
  // Stand-in for WMDS filterComboboxOptions: labels starting with the query, then containing it, then keywords.
  const base = (opts: readonly { label: string; keywords?: readonly string[] }[], q: string) => {
    const l = q.toLowerCase();
    const starts = opts.filter((o) => o.label.toLowerCase().startsWith(l));
    const contains = opts.filter((o) => !starts.includes(o) && o.label.toLowerCase().includes(l));
    const kw = opts.filter((o) => !starts.includes(o) && !contains.includes(o) && (o.keywords ?? []).some((k) => k.toLowerCase().startsWith(l)));
    return [...starts, ...contains, ...kw];
  };
  const first = (q: string) => rankCountryOptions(countries, q, base).map((o) => o.label);

  it("an exact alias beats a name that only starts with the letters", () => {
    assert.equal(first("uk")[0], "United Kingdom");
    assert.equal(first("america")[0], "United States");
    assert.equal(first("USA")[0], "United States");
    assert.equal(first("uae")[0], "United Arab Emirates");
    assert.equal(first("britain")[0], "United Kingdom");
    assert.equal(first("holland")[0], "The Netherlands");
    assert.ok(first("uk").includes("Ukraine"), "Ukraine still listed");
  });

  it("no exact alias: the base order stays ('uni')", () => {
    assert.deepEqual(first("uni"), base(countries, "uni").map((o) => o.label));
  });
});

describe("location copy and credit", async () => {
  const { locationHelpChosen } = await import("./copy");
  const { readFileSync } = await import("node:fs");
  it("help line says 'Clear the fields' (State is hidden for some countries)", () => {
    assert.equal(locationHelpChosen("Singapore"), "Shown on your kit as “Singapore”. Clear the fields to hide it.");
  });
  it("GeoNames credit on /privacy, linked", () => {
    const page = readFileSync("app/privacy/page.tsx", "utf8");
    assert.match(page, /Place data from/);
    assert.match(page, /href="https:\/\/www\.geonames\.org\/">GeoNames<\/TextLink>/);
    assert.match(page, /CC BY 4\.0/);
  });
});

describe("city-states show their name once", async () => {
  const { placeLabel, kitLocationLine, dropRepeatedParts } = await import("./places-label");
  it("city equal to country or region, case and accents ignored", () => {
    assert.equal(placeLabel({ country_code: "MC", country_name: "Monaco", admin1_name: null, city_name: "Monaco" }), "Monaco");
    assert.equal(placeLabel({ country_code: "SG", country_name: "Singapore", admin1_name: null, city_name: "Singapore" }), "Singapore");
    assert.equal(placeLabel({ country_code: "US", country_name: "United States", admin1_name: "New York", city_name: "New York" }), "New York");
    assert.equal(dropRepeatedParts("São Paulo, Sao Paulo"), "São Paulo");
    assert.equal(placeLabel({ country_code: "FR", country_name: "France", admin1_name: null, city_name: "Lyon" }), "Lyon, France");
  });
  it("a stored 'Monaco, Monaco' displays once; free text is shown as typed", () => {
    assert.equal(kitLocationLine({ place: { label: "Monaco, Monaco" }, city: null }), "Monaco");
    assert.equal(kitLocationLine({ place: null, city: "Paris, Paris" }), "Paris, Paris");
  });
});
