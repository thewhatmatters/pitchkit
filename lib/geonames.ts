/**
 * GeoNames dump parsers (https://download.geonames.org/export/dump/, CC BY 4.0) for
 * scripts/places-import.mts. Pure: text in, rows out, no I/O, so tests run on fixtures.
 *
 * Files: countryInfo.txt, admin1CodesASCII.txt, cities15000.txt (tab-separated, UTF-8).
 */

import { isSearchableName, normalizePlaceSearch } from "./places-normalize";

export type GeoCountry = {
  code: string;
  name: string;
  search_name: string;
  geoname_id: number | null;
  population: number;
};

export type GeoAdmin1 = {
  id: string;
  country_code: string;
  name: string;
  ascii_name: string;
  search_name: string;
  geoname_id: number | null;
};

export type GeoCity = {
  geoname_id: number;
  name: string;
  ascii_name: string;
  country_code: string;
  admin1_id: string | null;
  feature_code: string;
  population: number;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  /** Distinct searchable spellings; primary = name / ASCII name. */
  names: { search_name: string; is_primary: boolean }[];
};

/**
 * Historical, abandoned and destroyed places (PPLH / PPLQ / PPLW) are not where a creator
 * lives today. Sections of a city (PPLX, e.g. Brooklyn) stay.
 */
export const EXCLUDED_FEATURE_CODES: ReadonlySet<string> = new Set(["PPLH", "PPLQ", "PPLW"]);

function dataLines(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => line.split("\t"));
}

function intOrNull(value: string | undefined): number | null {
  if (value == null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

function floatOrNull(value: string | undefined): number | null {
  if (value == null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const COUNTRY_CODE = /^[A-Z]{2}$/;
const ADMIN1_ID = /^[A-Z]{2}\.[A-Za-z0-9]{1,20}$/;

/** countryInfo.txt: ISO, ISO3, ISO-Numeric, fips, Country, Capital, Area, Population, … geonameid (16). */
export function parseCountryInfo(text: string): GeoCountry[] {
  const out: GeoCountry[] = [];
  for (const f of dataLines(text)) {
    const code = f[0]?.trim() ?? "";
    const name = f[4]?.trim() ?? "";
    if (!COUNTRY_CODE.test(code) || name === "") continue;
    out.push({
      code,
      name,
      search_name: normalizePlaceSearch(name),
      geoname_id: intOrNull(f[16]),
      population: intOrNull(f[7]) ?? 0,
    });
  }
  return out;
}

/** admin1CodesASCII.txt: `US.TX`, name, ASCII name, geonameid. Rows for unknown countries are dropped. */
export function parseAdmin1Codes(text: string, countryCodes: ReadonlySet<string>): GeoAdmin1[] {
  const out: GeoAdmin1[] = [];
  for (const f of dataLines(text)) {
    const id = f[0]?.trim() ?? "";
    const name = f[1]?.trim() ?? "";
    const ascii = f[2]?.trim() || name;
    if (!ADMIN1_ID.test(id) || name === "") continue;
    const country = id.slice(0, 2);
    if (!countryCodes.has(country)) continue;
    out.push({
      id,
      country_code: country,
      name,
      ascii_name: ascii,
      search_name: normalizePlaceSearch(ascii),
      geoname_id: intOrNull(f[3]),
    });
  }
  return out;
}

/**
 * cities15000.txt (the `geoname` table layout): 0 geonameid, 1 name, 2 asciiname, 3 alternatenames,
 * 4 latitude, 5 longitude, 6 feature class, 7 feature code, 8 country code, 10 admin1 code,
 * 14 population, 17 timezone. Cities in an unknown country are dropped; an admin1 code the admin1
 * file does not list becomes null.
 */
export function parseCities(
  text: string,
  countryCodes: ReadonlySet<string>,
  admin1Ids: ReadonlySet<string>,
): GeoCity[] {
  const out: GeoCity[] = [];
  for (const f of dataLines(text)) {
    const geonameId = intOrNull(f[0]);
    const name = f[1]?.trim() ?? "";
    const ascii = f[2]?.trim() || name;
    const featureClass = f[6]?.trim();
    const featureCode = f[7]?.trim() ?? "";
    const country = f[8]?.trim() ?? "";
    if (geonameId == null || geonameId <= 0 || name === "") continue;
    if (featureClass !== "P" || EXCLUDED_FEATURE_CODES.has(featureCode)) continue;
    if (!countryCodes.has(country)) continue;
    const admin1Code = f[10]?.trim() ?? "";
    const admin1Id = admin1Code ? `${country}.${admin1Code}` : null;

    const names = new Map<string, boolean>();
    for (const primary of [name, ascii]) {
      const s = normalizePlaceSearch(primary);
      if (isSearchableName(s)) names.set(s, true);
    }
    for (const alternate of (f[3] ?? "").split(",")) {
      const s = normalizePlaceSearch(alternate);
      if (isSearchableName(s) && !names.has(s)) names.set(s, false);
    }

    out.push({
      geoname_id: geonameId,
      name,
      ascii_name: ascii,
      country_code: country,
      admin1_id: admin1Id && admin1Ids.has(admin1Id) ? admin1Id : null,
      feature_code: featureCode,
      population: Math.max(0, intOrNull(f[14]) ?? 0),
      latitude: floatOrNull(f[4]),
      longitude: floatOrNull(f[5]),
      timezone: f[17]?.trim() || null,
      names: [...names].map(([search_name, is_primary]) => ({ search_name, is_primary })),
    });
  }
  return out;
}
