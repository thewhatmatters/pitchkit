#!/usr/bin/env -S npx tsx
/**
 * Load GeoNames into the place tables (db/021). Repeatable: upserts countries, admin1 and cities,
 * rebuilds the search names, and retires (never deletes) cities missing from the new dump, all in
 * one transaction under an advisory lock. Dry run is the default and never writes.
 *
 * Files (GeoNames, CC BY 4.0 — docs/ATTRIBUTION.md), in one folder:
 *   curl -sSfO https://download.geonames.org/export/dump/countryInfo.txt
 *   curl -sSfO https://download.geonames.org/export/dump/admin1CodesASCII.txt
 *   curl -sSfO https://download.geonames.org/export/dump/cities15000.zip && unzip -o cities15000.zip
 *
 * Usage:
 *   npx tsx scripts/places-import.mts --dir <folder>                         # parse + counts only
 *   DATABASE_URL=… npx tsx scripts/places-import.mts --dir <folder>          # + compare with the database (read-only)
 *   DATABASE_URL=… npx tsx scripts/places-import.mts --dir <folder> --apply  # write (local database)
 *   … --apply --confirm-remote=<host>                                       # write to a non-local host (production: Randy's yes first)
 *   --cities cities1000.txt                                                 # another GeoNames cities file
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import postgres from "postgres";
import { parseAdmin1Codes, parseCities, parseCountryInfo, type GeoCity } from "../lib/geonames.ts";
import { placesWriteAllowed } from "../lib/places-db-guard.ts";

const { values: args } = parseArgs({
  options: {
    dir: { type: "string" },
    cities: { type: "string", default: "cities15000.txt" },
    apply: { type: "boolean", default: false },
    "confirm-remote": { type: "string" },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!args.dir) fail("Pass --dir <folder with countryInfo.txt, admin1CodesASCII.txt and the cities file>.");

function chunks<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

const dir = args.dir;
const started = Date.now();
const [countryText, admin1Text, citiesText] = await Promise.all([
  readFile(join(dir, "countryInfo.txt"), "utf8"),
  readFile(join(dir, "admin1CodesASCII.txt"), "utf8"),
  readFile(join(dir, args.cities!), "utf8"),
]);

const countries = parseCountryInfo(countryText);
const countryCodes = new Set(countries.map((c) => c.code));
const admin1 = parseAdmin1Codes(admin1Text, countryCodes);
const admin1Ids = new Set(admin1.map((a) => a.id));
const cities = parseCities(citiesText, countryCodes, admin1Ids);
const names = cities.flatMap((c: GeoCity) => c.names.map((n) => ({ ...n, geoname_id: c.geoname_id })));
const cityLines = citiesText.split("\n").filter((l) => l && !l.startsWith("#")).length;

console.log(`parsed in ${Date.now() - started} ms from ${dir}`);
console.table({
  countries: countries.length,
  admin1: admin1.length,
  [`cities (${args.cities})`]: cities.length,
  "cities skipped (historical / abandoned / unknown country)": cityLines - cities.length,
  "cities with no admin1": cities.filter((c) => c.admin1_id == null).length,
  "search names": names.length,
});

const connectionString = (process.env.DATABASE_URL || process.env.HYPERDRIVE_LOCAL_CONNECTION_STRING || "").trim();
if (!connectionString) {
  if (args.apply) fail("--apply needs DATABASE_URL (a local database).");
  console.log("dry run: no DATABASE_URL, nothing compared, nothing written.");
  process.exit(0);
}

const allowed = placesWriteAllowed(connectionString, args["confirm-remote"]);
if (args.apply && !allowed.ok) {
  fail(
    `Refusing to write to ${allowed.host}: not a local database. Production needs Randy's yes; then re-run with --confirm-remote=${allowed.host}.`,
  );
}

const sql = postgres(connectionString, { max: 1, prepare: false, onnotice: () => {} });

async function sizes() {
  return sql<{ table: string; rows: string; total: string }[]>`
    SELECT c.relname AS table, c.reltuples::bigint::text AS rows,
           pg_size_pretty(pg_total_relation_size(c.oid)) AS total
    FROM pg_class c
    WHERE c.relname IN ('place_countries', 'place_admin1', 'place_cities', 'place_city_names') AND c.relkind = 'r'
    ORDER BY c.relname`;
}

try {
  const [existing] = await sql<{ cities: string; live: string }[]>`
    SELECT count(*)::text AS cities, count(*) FILTER (WHERE retired_at IS NULL)::text AS live FROM place_cities`;
  const ids = cities.map((c) => c.geoname_id);
  const [retire] = await sql<{ n: string }[]>`
    SELECT count(*)::text AS n FROM place_cities
    WHERE retired_at IS NULL AND NOT (geoname_id = ANY(${ids}::int[]))`;
  const [revive] = await sql<{ n: string }[]>`
    SELECT count(*)::text AS n FROM place_cities WHERE retired_at IS NOT NULL AND geoname_id = ANY(${ids}::int[])`;
  console.log(
    `database ${allowed.host}: ${existing!.cities} cities stored (${existing!.live} live); this file would retire ${retire!.n} and bring back ${revive!.n}.`,
  );

  if (!args.apply) {
    console.log("dry run: nothing written. Add --apply to write.");
    process.exit(0);
  }

  const counts = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('pitchkit.places_import'))`;

    const countryRows = countries.map((c) => ({ ...c, population: String(c.population) }));
    const countryResult = await tx`
      INSERT INTO place_countries ${tx(countryRows, "code", "name", "search_name", "geoname_id", "population")}
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name, search_name = EXCLUDED.search_name, geoname_id = EXCLUDED.geoname_id,
        population = EXCLUDED.population, updated_at = now()
      WHERE (place_countries.name, place_countries.search_name, place_countries.geoname_id, place_countries.population)
        IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.search_name, EXCLUDED.geoname_id, EXCLUDED.population)`;

    let admin1Changed = 0;
    for (const part of chunks(admin1, 5000)) {
      const r = await tx`
        INSERT INTO place_admin1 ${tx(part, "id", "country_code", "name", "ascii_name", "search_name", "geoname_id")}
        ON CONFLICT (id) DO UPDATE SET
          country_code = EXCLUDED.country_code, name = EXCLUDED.name, ascii_name = EXCLUDED.ascii_name,
          search_name = EXCLUDED.search_name, geoname_id = EXCLUDED.geoname_id, updated_at = now()
        WHERE (place_admin1.country_code, place_admin1.name, place_admin1.ascii_name, place_admin1.search_name, place_admin1.geoname_id)
          IS DISTINCT FROM (EXCLUDED.country_code, EXCLUDED.name, EXCLUDED.ascii_name, EXCLUDED.search_name, EXCLUDED.geoname_id)`;
      admin1Changed += r.count;
    }

    let citiesChanged = 0;
    const cityColumns = [
      "geoname_id",
      "name",
      "ascii_name",
      "country_code",
      "admin1_id",
      "feature_code",
      "population",
      "latitude",
      "longitude",
      "timezone",
    ] as const;
    for (const part of chunks(cities, 4000)) {
      const rows = part.map(({ names: _names, ...city }) => city);
      const r = await tx`
        INSERT INTO place_cities ${tx(rows, ...cityColumns)}
        ON CONFLICT (geoname_id) DO UPDATE SET
          name = EXCLUDED.name, ascii_name = EXCLUDED.ascii_name, country_code = EXCLUDED.country_code,
          admin1_id = EXCLUDED.admin1_id, feature_code = EXCLUDED.feature_code, population = EXCLUDED.population,
          latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, timezone = EXCLUDED.timezone,
          retired_at = NULL, updated_at = now()
        WHERE (place_cities.name, place_cities.ascii_name, place_cities.country_code, place_cities.admin1_id,
               place_cities.feature_code, place_cities.population, place_cities.latitude, place_cities.longitude,
               place_cities.timezone, place_cities.retired_at)
          IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.ascii_name, EXCLUDED.country_code, EXCLUDED.admin1_id,
               EXCLUDED.feature_code, EXCLUDED.population, EXCLUDED.latitude, EXCLUDED.longitude,
               EXCLUDED.timezone, NULL::timestamptz)`;
      citiesChanged += r.count;
    }

    const retired = await tx`
      UPDATE place_cities SET retired_at = now(), updated_at = now()
      WHERE retired_at IS NULL AND NOT (geoname_id = ANY(${ids}::int[]))`;

    // Search names: rebuilt whole (no other table points at them); readers keep the old set until COMMIT.
    await tx`DELETE FROM place_city_names`;
    for (const part of chunks(names, 15000)) {
      await tx`INSERT INTO place_city_names ${tx(part, "search_name", "geoname_id", "is_primary")}`;
    }

    return {
      "countries inserted or changed": countryResult.count,
      "admin1 inserted or changed": admin1Changed,
      "cities inserted or changed": citiesChanged,
      "cities retired": retired.count,
      "search names written": names.length,
    };
  });
  await sql`ANALYZE place_countries`;
  await sql`ANALYZE place_admin1`;
  await sql`ANALYZE place_cities`;
  await sql`ANALYZE place_city_names`;

  console.log(`applied to ${allowed.host} in ${Date.now() - started} ms`);
  console.table(counts);
  console.table(await sizes());
} finally {
  await sql.end({ timeout: 5 });
}
