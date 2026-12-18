/**
 * One-off mapping of the old free-text `kit_profile.city` onto structured place data (db/022),
 * for scripts/places-map-cities.mts. Exact matches only (design spec 2026-12-17): the text before
 * the first comma must equal a city's name (or, failing that, one alternate spelling) after
 * normalizing; anything after a comma ("Texas", "TX", "QC", "USA") must name that city's admin1 or
 * country. One city left → matched (or "matched by other name" when only an alternate spelling
 * matched — "LA", "Bombay" — reported apart and applied only with a flag). More → ambiguous, several cities fit and a person picks. None →
 * unmatched. Text that is only a country ("Canada", "UK") maps to the country alone. Ambiguous and
 * unmatched rows are left for a manual fix; the creator also sees "You had …" in the editor.
 */

import { ADMIN1_POSTAL_BY_COUNTRY, COUNTRY_KEYWORDS, placeLabel } from "./places-label";
import { normalizePlaceSearch } from "./places-normalize";
import type { SqlExecutor } from "./postgres";

export type MapCandidate = {
  geoname_id: number;
  name: string;
  country_code: string;
  country_name: string;
  admin1_id: string | null;
  admin1_name: string | null;
  population: number;
  is_primary: boolean;
};

export type MapCountry = { code: string; name: string };

export type MapPlace = {
  country_code: string;
  admin1_id: string | null;
  city_geoname_id: number | null;
  label: string;
};

export type MapOutcome =
  /** `hinted`: a state, province or country after a comma confirmed it; false = the name alone ("Atlantis"). */
  | { kind: "matched"; place: MapPlace; hinted: boolean }
  /** Only an alternate name matched ("LA" → Los Angeles, "Atlantis" → Atlantis ZA): reported apart, applied only with a flag. */
  | { kind: "matched_other_name"; place: MapPlace; name: string }
  | { kind: "ambiguous"; candidates: MapCandidate[] }
  | { kind: "unmatched"; reason: "empty" | "no_city" | "hint_mismatch" };

export type MapLookups = {
  /** Cities with any spelling equal to the normalized name (is_primary on the row says which). */
  citiesNamed(normalized: string): Promise<MapCandidate[]>;
  countries: MapCountry[];
};

/** Every spelling a hint may use for a country: its name, ISO code, keywords (USA, UK, Holland). */
function countrySpellings(country: MapCountry): Set<string> {
  const out = new Set([normalizePlaceSearch(country.name), country.code.toLowerCase()]);
  for (const keyword of COUNTRY_KEYWORDS[country.code] ?? []) out.add(normalizePlaceSearch(keyword));
  return out;
}

function hintFits(hint: string, city: MapCandidate, countrySpelling: Map<string, Set<string>>): boolean {
  if (countrySpelling.get(city.country_code)?.has(hint)) return true;
  if (city.admin1_name && normalizePlaceSearch(city.admin1_name) === hint) return true;
  // GeoNames admin1 code after the dot: TX in US.TX, ENG in GB.ENG (numeric codes never match words).
  if (city.admin1_id != null && city.admin1_id.slice(3).toLowerCase() === hint) return true;
  // Postal abbreviations where GeoNames numbers the admin1: QC → CA.10, NSW → AU.02.
  return city.admin1_id != null && ADMIN1_POSTAL_BY_COUNTRY[city.country_code]?.[hint.toUpperCase()] === city.admin1_id;
}

export async function mapFreeTextCity(text: string | null, lookups: MapLookups): Promise<MapOutcome> {
  const parts = (text ?? "")
    .split(",")
    .map((part) => normalizePlaceSearch(part))
    .filter(Boolean);
  if (parts.length === 0) return { kind: "unmatched", reason: "empty" };

  const countrySpelling = new Map(lookups.countries.map((c) => [c.code, countrySpellings(c)]));
  const [cityPart, ...hints] = parts as [string, ...string[]];

  const named = await lookups.citiesNamed(cityPart);
  const primary = named.filter((c) => c.is_primary);
  const pool = primary.length > 0 ? primary : named;
  const fits = pool.filter((city) => hints.every((hint) => hintFits(hint, city, countrySpelling)));

  if (fits.length === 1) {
    const city = fits[0]!;
    const byOtherName = primary.length === 0;
    const label = placeLabel({
      country_code: city.country_code,
      country_name: city.country_name,
      admin1_name: city.admin1_name,
      city_name: city.name,
    })!;
    const place = { country_code: city.country_code, admin1_id: city.admin1_id, city_geoname_id: city.geoname_id, label };
    return byOtherName ? { kind: "matched_other_name", place, name: city.name } : { kind: "matched", place, hinted: hints.length > 0 };
  }
  if (fits.length > 1) return { kind: "ambiguous", candidates: fits.sort((a, b) => b.population - a.population) };

  if (pool.length === 0 && hints.length === 0) {
    const country = lookups.countries.find((c) => countrySpelling.get(c.code)?.has(cityPart));
    if (country) {
      return {
        kind: "matched",
        place: { country_code: country.code, admin1_id: null, city_geoname_id: null, label: country.name },
        hinted: false,
      };
    }
  }
  return { kind: "unmatched", reason: pool.length === 0 ? "no_city" : "hint_mismatch" };
}

export const CITIES_NAMED_SQL = `
SELECT c.geoname_id, c.name, c.country_code, co.name AS country_name, c.admin1_id, a.name AS admin1_name,
       c.population, bool_or(n.is_primary) AS is_primary
FROM place_city_names n
JOIN place_cities c ON c.geoname_id = n.geoname_id AND c.retired_at IS NULL
JOIN place_countries co ON co.code = c.country_code
LEFT JOIN place_admin1 a ON a.id = c.admin1_id
WHERE n.search_name = $1
GROUP BY c.geoname_id, co.name, a.name`;

export function sqlMapLookups(sql: SqlExecutor, countries: MapCountry[]): MapLookups {
  return {
    countries,
    async citiesNamed(normalized) {
      const rows = await sql.query(CITIES_NAMED_SQL, [normalized]);
      return rows.map((row) => ({
        geoname_id: Number(row.geoname_id),
        name: String(row.name),
        country_code: String(row.country_code),
        country_name: String(row.country_name),
        admin1_id: row.admin1_id == null ? null : String(row.admin1_id),
        admin1_name: row.admin1_name == null ? null : String(row.admin1_name),
        population: Number(row.population),
        is_primary: row.is_primary === true || row.is_primary === "t",
      }));
    },
  };
}

/** Rows still on free text: a city typed, nothing picked. */
export const UNMAPPED_CITIES_SQL = `
SELECT user_id, city FROM kit_profile
WHERE city IS NOT NULL AND btrim(city) <> ''
  AND place_country_code IS NULL AND place_admin1_id IS NULL AND place_city_geoname_id IS NULL
ORDER BY user_id`;

/** Writes only when the row is still unmapped and its text unchanged since the read. Keeps `city`. */
export const APPLY_PLACE_SQL = `
UPDATE kit_profile
SET place_country_code = $3, place_admin1_id = $4, place_city_geoname_id = $5, place_label = $6
WHERE user_id = $1 AND city = $2
  AND place_country_code IS NULL AND place_admin1_id IS NULL AND place_city_geoname_id IS NULL`;
