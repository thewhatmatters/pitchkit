/**
 * Test fixture for place search: GeoNames-shaped text (same columns as the real dumps) and a
 * PGlite database with db/021 applied and the fixture loaded through the real parsers. Tests only.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseAdmin1Codes, parseCities, parseCountryInfo } from "./geonames";
import type { SqlExecutor, SqlQueryRow } from "./postgres";

export const FIXTURE_COUNTRY_INFO = [
  "#ISO\tISO3\tISO-Numeric\tfips\tCountry\tCapital\tArea(in sq km)\tPopulation\tContinent\ttld\tCurrencyCode\tCurrencyName\tPhone\tPostal Code Format\tPostal Code Regex\tLanguages\tgeonameid\tneighbours\tEquivalentFipsCode",
  "US\tUSA\t840\tUS\tUnited States\tWashington\t9629091\t327167434\tNA\t.us\tUSD\tDollar\t1\t\t\ten-US\t6252001\tCA,MX,CU\t",
  "CA\tCAN\t124\tCA\tCanada\tOttawa\t9984670\t37058856\tNA\t.ca\tCAD\tDollar\t1\t\t\ten-CA\t6251999\tUS\t",
  "BR\tBRA\t076\tBR\tBrazil\tBrasilia\t8511965\t209469333\tSA\t.br\tBRL\tReal\t55\t\t\tpt-BR\t3469034\t\t",
  "DE\tDEU\t276\tGM\tGermany\tBerlin\t357021\t82927922\tEU\t.de\tEUR\tEuro\t49\t\t\tde\t2921044\t\t",
  "GB\tGBR\t826\tUK\tUnited Kingdom\tLondon\t244820\t66488991\tEU\t.uk\tGBP\tPound\t44\t\t\ten-GB\t2635167\t\t",
  "IN\tIND\t356\tIN\tIndia\tNew Delhi\t3287590\t1352617328\tAS\t.in\tINR\tRupee\t91\t\t\thi,en\t1269750\t\t",
  "SG\tSGP\t702\tSN\tSingapore\tSingapore\t692.7\t5638676\tAS\t.sg\tSGD\tDollar\t65\t\t\ten-SG\t1880251\t\t",
].join("\n");

export const FIXTURE_ADMIN1 = [
  "US.TX\tTexas\tTexas\t4736286",
  "US.IL\tIllinois\tIllinois\t4896861",
  "US.MO\tMissouri\tMissouri\t4398678",
  "US.NY\tNew York\tNew York\t5128638",
  "US.PA\tPennsylvania\tPennsylvania\t6254927",
  "CA.10\tQuebec\tQuebec\t6115047",
  "CA.08\tOntario\tOntario\t6093943",
  "BR.27\tSão Paulo\tSao Paulo\t3448433",
  "DE.02\tBavaria\tBavaria\t2951839",
  "GB.ENG\tEngland\tEngland\t6269131",
  "IN.16\tMaharashtra\tMaharashtra\t1264418",
  "XX.01\tNowhere\tNowhere\t1",
].join("\n");

type FixtureCity = [id: number, name: string, ascii: string, alternates: string, featureCode: string, country: string, admin1: string, population: number];

const CITIES: FixtureCity[] = [
  [4671654, "Austin", "Austin", "Ostin,Остин", "PPLA2", "US", "TX", 974447],
  [5016450, "Austin", "Austin", "", "PPLA2", "US", "MN", 24563],
  [5146055, "Austintown", "Austintown", "", "PPL", "US", "OH", 29677],
  [4250542, "Springfield", "Springfield", "", "PPLA", "US", "IL", 114394],
  [4409896, "Springfield", "Springfield", "", "PPLA2", "US", "MO", 170188],
  [4409897, "Spring", "Spring", "", "PPL", "US", "TX", 54298],
  [4705349, "Laredo", "Laredo", "Villa de San Augustine de Laredo", "PPLA2", "US", "TX", 261639],
  [4726206, "San Antonio", "San Antonio", "", "PPLA2", "US", "TX", 1526656],
  [4726491, "San Marcos", "San Marcos", "", "PPLA2", "US", "TX", 60684],
  [5128581, "New York City", "New York City", "NYC,Nueva York,Big Apple", "PPL", "US", "NY", 8804190],
  [5218802, "York", "York", "", "PPLA2", "US", "PA", 43992],
  [4219762, "Warner Robins", "Warner Robins", "York", "PPL", "US", "GA", 73490],
  [6077243, "Montréal", "Montreal", "Montreal,Montréal", "PPL", "CA", "10", 1762949],
  [6058560, "London", "London", "", "PPL", "CA", "08", 346765],
  [2643743, "London", "London", "Londres,Londra,Loidis", "PPLC", "GB", "ENG", 8961989],
  [3448439, "São Paulo", "Sao Paulo", "Sampa,San Paulo", "PPLA", "BR", "27", 12400232],
  [2867714, "Munich", "Munich", "München,Muenchen,Monaco di Baviera", "PPLA", "DE", "02", 1505005],
  [2857291, "Ottobrunn bei München", "Ottobrunn bei Munchen", "", "PPL", "DE", "02", 19204],
  [1275339, "Mumbai", "Mumbai", "Bombay,Bombaim", "PPLA", "IN", "16", 12691836],
  [1880252, "Singapore", "Singapore", "", "PPLC", "SG", "", 5638676],
  [9999901, "Old Austin", "Old Austin", "", "PPLH", "US", "TX", 20000],
  [9999902, "Atlantis", "Atlantis", "", "PPL", "ZZ", "01", 20000],
];

export const FIXTURE_CITIES = CITIES.map(([id, name, ascii, alternates, featureCode, country, admin1, population]) =>
  [id, name, ascii, alternates, "30.26715", "-97.74306", "P", featureCode, country, "", admin1, "", "", "", population, "", "", "America/Chicago", "2026-01-01"].join("\t"),
).join("\n");

/** Real Postgres (PGlite, in memory) with db/021 and the fixture; `retire` marks geoname ids retired. */
export async function fixturePlacesDb(retire: number[] = []): Promise<SqlExecutor & { close(): Promise<void> }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(readFileSync(join(process.cwd(), "db", "021_places.sql"), "utf8"));

  const countries = parseCountryInfo(FIXTURE_COUNTRY_INFO);
  const codes = new Set(countries.map((c) => c.code));
  const admin1 = parseAdmin1Codes(FIXTURE_ADMIN1, codes);
  const cities = parseCities(FIXTURE_CITIES, codes, new Set(admin1.map((a) => a.id)));

  for (const c of countries) {
    await db.query(`INSERT INTO place_countries (code, name, search_name, geoname_id, population) VALUES ($1,$2,$3,$4,$5)`, [
      c.code, c.name, c.search_name, c.geoname_id, c.population,
    ]);
  }
  for (const a of admin1) {
    await db.query(`INSERT INTO place_admin1 (id, country_code, name, ascii_name, search_name, geoname_id) VALUES ($1,$2,$3,$4,$5,$6)`, [
      a.id, a.country_code, a.name, a.ascii_name, a.search_name, a.geoname_id,
    ]);
  }
  for (const c of cities) {
    await db.query(
      `INSERT INTO place_cities (geoname_id, name, ascii_name, country_code, admin1_id, feature_code, population, latitude, longitude, timezone, retired_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [c.geoname_id, c.name, c.ascii_name, c.country_code, c.admin1_id, c.feature_code, c.population, c.latitude, c.longitude, c.timezone,
        retire.includes(c.geoname_id) ? new Date().toISOString() : null],
    );
    for (const n of c.names) {
      await db.query(`INSERT INTO place_city_names (search_name, geoname_id, is_primary) VALUES ($1,$2,$3)`, [n.search_name, c.geoname_id, n.is_primary]);
    }
  }

  return {
    async query<T extends SqlQueryRow = SqlQueryRow>(text: string, values: readonly unknown[] = []): Promise<T[]> {
      const result = await db.query<T>(text, values as unknown[]);
      return result.rows;
    },
    close: () => db.close(),
  };
}
