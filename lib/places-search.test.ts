import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { mapFreeTextCity, sqlMapLookups, type MapCountry } from "./places-map";
import { listAdmin1, listCountries, parseAdmin1ListParams, parseCitySearchParams, searchCities, type CitySearchQuery } from "./places-search";
import { fixturePlacesDb } from "./places-test-helpers";

function params(init: Record<string, string>): URLSearchParams {
  return new URLSearchParams(init);
}

describe("city search params", () => {
  it("normalizes q and upper-cases the country", () => {
    const parsed = parseCitySearchParams(params({ q: "  MONTRÉAL ", country: "ca" }));
    assert.deepEqual(parsed, { ok: true, query: { q: "montreal", country: "CA", admin1: null, limit: 10 } });
  });

  it("needs 2 letters, a country, and a sane limit", () => {
    assert.deepEqual(parseCitySearchParams(params({ country: "US" })), { ok: false, error: "q_required" });
    assert.deepEqual(parseCitySearchParams(params({ q: " - ", country: "US" })), { ok: false, error: "q_required" });
    assert.deepEqual(parseCitySearchParams(params({ q: "a", country: "US" })), { ok: false, error: "q_too_short" });
    assert.deepEqual(parseCitySearchParams(params({ q: "x".repeat(61), country: "US" })), { ok: false, error: "q_too_long" });
    assert.deepEqual(parseCitySearchParams(params({ q: "ab\u0000", country: "US" })), { ok: false, error: "invalid_q" });
    assert.deepEqual(parseCitySearchParams(params({ q: "austin" })), { ok: false, error: "country_required" });
    assert.deepEqual(parseCitySearchParams(params({ q: "austin", country: "USA" })), { ok: false, error: "invalid_country" });
    assert.deepEqual(parseCitySearchParams(params({ q: "austin", country: "US", limit: "0" })), { ok: false, error: "invalid_limit" });
    assert.deepEqual(parseCitySearchParams(params({ q: "austin", country: "US", limit: "51" })), { ok: false, error: "invalid_limit" });
    assert.deepEqual(parseCitySearchParams(params({ q: "austin", country: "US", limit: "5x" })), { ok: false, error: "invalid_limit" });
    assert.equal((parseCitySearchParams(params({ q: "austin", country: "US", limit: "50" })) as { ok: true; query: CitySearchQuery }).query.limit, 50);
  });

  it("admin1 must be a GeoNames key inside the country", () => {
    assert.deepEqual(parseCitySearchParams(params({ q: "au", country: "US", admin1: "US.TX" })), {
      ok: true,
      query: { q: "au", country: "US", admin1: "US.TX", limit: 10 },
    });
    assert.deepEqual(parseCitySearchParams(params({ q: "au", country: "US", admin1: "CA.10" })), { ok: false, error: "invalid_admin1" });
    assert.deepEqual(parseCitySearchParams(params({ q: "au", country: "US", admin1: "TX" })), { ok: false, error: "invalid_admin1" });
    assert.deepEqual(parseCitySearchParams(params({ q: "au", country: "US", admin1: "US.TX'--" })), { ok: false, error: "invalid_admin1" });
  });

  it("admin1 list needs a country", () => {
    assert.deepEqual(parseAdmin1ListParams(params({})), { ok: false, error: "country_required" });
    assert.deepEqual(parseAdmin1ListParams(params({ country: "us" })), { ok: true, query: { country: "US" } });
  });
});

describe("city search SQL (PGlite, db/021)", () => {
  let db: Awaited<ReturnType<typeof fixturePlacesDb>>;
  before(async () => {
    db = await fixturePlacesDb([5146055]);
  });
  after(async () => {
    await db.close();
  });

  async function search(init: Record<string, string>) {
    const parsed = parseCitySearchParams(params(init));
    assert.ok(parsed.ok);
    return searchCities(db, parsed.query);
  }
  const names = (result: Awaited<ReturnType<typeof search>>) =>
    result.cities.map((c) => `${c.name}|${c.admin1_name ?? "-"}`);

  it("ranks starts-with by population and counts every match", async () => {
    const result = await search({ q: "spr", country: "US" });
    assert.deepEqual(names(result), ["Springfield|Missouri", "Springfield|Illinois", "Spring|Texas"]);
    assert.equal(result.total, 3);
    const limited = await search({ q: "spr", country: "US", limit: "1" });
    assert.equal(limited.cities.length, 1);
    assert.equal(limited.total, 3, "total counts beyond the limit");
  });

  it("an exact name comes first", async () => {
    const result = await search({ q: "spring", country: "US" });
    assert.deepEqual(names(result), ["Spring|Texas", "Springfield|Missouri", "Springfield|Illinois"]);
  });

  it("same-named cities both come back, told apart by admin1", async () => {
    const result = await search({ q: "springfield", country: "US" });
    assert.deepEqual(
      result.cities.map((c) => [c.geoname_id, c.admin1_id, c.admin1_name]),
      [
        [4409896, "US.MO", "Missouri"],
        [4250542, "US.IL", "Illinois"],
      ],
    );
    const narrowed = await search({ q: "springfield", country: "US", admin1: "US.IL" });
    assert.deepEqual(names(narrowed), ["Springfield|Illinois"]);
  });

  it("ignores accents and case both ways", async () => {
    assert.deepEqual(names(await search({ q: "montreal", country: "CA" })), ["Montréal|Quebec"]);
    assert.deepEqual(names(await search({ q: "MONTRÉ", country: "CA" })), ["Montréal|Quebec"]);
    assert.deepEqual(names(await search({ q: "são p", country: "BR" })), ["São Paulo|São Paulo"]);
  });

  it("an alternate name that starts with the text beats a later word of a shown name", async () => {
    assert.deepEqual(names(await search({ q: "munchen", country: "DE" })), ["Munich|Bavaria", "Ottobrunn bei München|Bavaria"]);
    assert.deepEqual(names(await search({ q: "nyc", country: "US" })).slice(0, 1), ["New York City|New York"]);
    assert.deepEqual(names(await search({ q: "sampa", country: "BR" })), ["São Paulo|São Paulo"]);
  });

  it("the shown name beats an alternate; later words match", async () => {
    // Warner Robins carries "York" as a whole alternate name; New York City has it at a later word. Same
    // tier, so population decides: New York City first.
    assert.deepEqual(names(await search({ q: "york", country: "US" })), [
      "York|Pennsylvania",
      "New York City|New York",
      "Warner Robins|-",
    ]);
  });

  it("Texas + 'san': San … names first, Laredo (only a later word of 'Villa de San Augustine de Laredo') last", async () => {
    const rows = (await search({ q: "san", country: "US", admin1: "US.TX" })).cities.map((c) => c.name);
    assert.deepEqual(rows, ["San Antonio", "San Marcos", "Laredo"]);
  });

  it("India + 'bombay': Mumbai first (its other name)", async () => {
    assert.deepEqual(names(await search({ q: "bombay", country: "IN" })), ["Mumbai|Maharashtra"]);
  });

  it("stays inside the country", async () => {
    assert.deepEqual(names(await search({ q: "london", country: "CA" })), ["London|Ontario"]);
    assert.deepEqual(names(await search({ q: "london", country: "GB" })), ["London|England"]);
  });

  it("leaves out retired cities and finds nothing for a typo", async () => {
    assert.deepEqual(names(await search({ q: "austin", country: "US" })), ["Austin|Texas", "Austin|-"]);
    assert.deepEqual(await search({ q: "bartonvile", country: "US", admin1: "US.TX" }), { cities: [], total: 0 });
  });

  it("treats LIKE wildcards as text", async () => {
    assert.deepEqual(await search({ q: "a%", country: "US" }), { cities: [], total: 0 });
    assert.deepEqual(await search({ q: "%us", country: "US" }), { cities: [], total: 0 });
  });

  it("lists countries and admin1 by name; a country with no admin1 lists none", async () => {
    const countries = await listCountries(db);
    assert.deepEqual(countries.map((c) => c.code), ["BR", "CA", "DE", "IN", "SG", "GB", "US"]);
    assert.deepEqual(await listAdmin1(db, "CA"), [
      { id: "CA.08", name: "Ontario" },
      { id: "CA.10", name: "Quebec" },
    ]);
    assert.deepEqual(await listAdmin1(db, "SG"), []);
  });
});

describe("free-text city mapping (PGlite, db/021)", () => {
  let db: Awaited<ReturnType<typeof fixturePlacesDb>>;
  let lookups: ReturnType<typeof sqlMapLookups>;
  before(async () => {
    db = await fixturePlacesDb();
    lookups = sqlMapLookups(db, (await db.query("SELECT code, name FROM place_countries")) as MapCountry[]);
  });
  after(async () => {
    await db.close();
  });

  async function outcome(text: string | null) {
    const result = await mapFreeTextCity(text, lookups);
    if (result.kind === "matched") return `matched ${result.place.city_geoname_id ?? result.place.country_code} ${result.place.label}`;
    if (result.kind === "matched_other_name") return `other ${result.place.city_geoname_id} ${result.place.label} (${result.name})`;
    if (result.kind === "ambiguous") return `ambiguous ${result.candidates.map((c) => c.geoname_id).join(",")}`;
    return `unmatched ${result.reason}`;
  }

  it("matches exact names, narrowed by state, code or country", async () => {
    assert.equal(await outcome("Austin, Texas"), "matched 4671654 Austin, Texas");
    assert.equal(await outcome("austin, tx"), "matched 4671654 Austin, Texas");
    assert.equal(await outcome("Austin, TX, USA"), "matched 4671654 Austin, Texas");
    assert.equal(await outcome("London, UK"), "matched 2643743 London, United Kingdom");
    assert.equal(await outcome("London, Ontario"), "matched 6058560 London, Ontario");
    assert.equal(await outcome("Montreal"), "matched 6077243 Montréal, Quebec");
    assert.equal(await outcome("Sao Paulo, Brazil"), "matched 3448439 São Paulo, Brazil");
  });

  it("Canadian province codes narrow like US state codes", async () => {
    assert.equal(await outcome("Montréal, QC"), "matched 6077243 Montréal, Quebec");
    assert.equal(await outcome("London, ON"), "matched 6058560 London, Ontario");
    assert.equal(await outcome("London, QC"), "unmatched hint_mismatch");
  });

  it("a name-only match is marked for review; a hint confirms it", async () => {
    const nameOnly = await mapFreeTextCity("Montreal", lookups);
    const hinted = await mapFreeTextCity("Montreal, QC", lookups);
    assert.ok(nameOnly.kind === "matched" && nameOnly.hinted === false);
    assert.ok(hinted.kind === "matched" && hinted.hinted === true);
  });

  it("a match only through an alternate name is its own group", async () => {
    assert.equal(await outcome("Munchen"), "other 2867714 Munich, Germany (Munich)");
    assert.equal(await outcome("NYC"), "other 5128581 New York City, New York (New York City)");
    assert.equal(await outcome("Sampa, Brazil"), "other 3448439 São Paulo, Brazil (São Paulo)");
  });

  it("several fits are ambiguous (largest first), never guessed", async () => {
    assert.equal(await outcome("Springfield"), "ambiguous 4409896,4250542");
    assert.equal(await outcome("London"), "ambiguous 2643743,6058560");
  });

  it("a country alone maps to the country", async () => {
    assert.equal(await outcome("Canada"), "matched CA Canada");
    assert.equal(await outcome("UK"), "matched GB United Kingdom");
  });

  it("unmatched: typo, wrong hint, empty", async () => {
    assert.equal(await outcome("Bartonvile, Texas"), "unmatched no_city");
    assert.equal(await outcome("Austin, France"), "unmatched hint_mismatch");
    assert.equal(await outcome("  "), "unmatched empty");
    assert.equal(await outcome(null), "unmatched empty");
  });
});
