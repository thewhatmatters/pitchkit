/**
 * Place search over the GeoNames tables (db/021): cities by typed prefix, plus the country and
 * admin1 lists. Server side only; the app never writes these tables.
 *
 * City search (design spec 2026-12-17, location fields): always inside one country, optionally one
 * admin1; at least 2 letters; matches the start of any word of the city's name or alternate names,
 * accent- and case-insensitive (normalizePlaceSearch on both sides), so "montreal" finds Montréal
 * and "york" finds New York. Ranking: shown name starts with the text (an exact name first); then,
 * by population, an alternate name that starts with it (munchen, bombay, nyc) or a later word of the
 * shown name; then a later word of an alternate only; then population (largest first), then geoname
 * id (stable). Returns the total match count for
 * "Showing 5 of 41".
 */

import type { SqlExecutor } from "./postgres";
import { PLACE_SEARCH_MAX, likePrefix, normalizePlaceSearch } from "./places-normalize";

export const CITY_SEARCH_LIMIT_DEFAULT = 10;
export const CITY_SEARCH_LIMIT_MAX = 50;
/** Fewer letters than this and the field shows no list (no request). */
export const CITY_SEARCH_MIN_CHARS = 2;

export type CitySearchQuery = {
  /** Normalized prefix (never empty). */
  q: string;
  country: string;
  admin1: string | null;
  limit: number;
};

export type PlaceQueryError =
  | "q_required"
  | "invalid_q"
  | "q_too_short"
  | "q_too_long"
  | "country_required"
  | "invalid_country"
  | "invalid_admin1"
  | "invalid_limit";

export type ParsedPlaceQuery<T> = { ok: true; query: T } | { ok: false; error: PlaceQueryError };

const COUNTRY = /^[A-Z]{2}$/;
const ADMIN1 = /^[A-Z]{2}\.[A-Za-z0-9]{1,20}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

function countryParam(value: string | null): ParsedPlaceQuery<string | null> {
  if (value == null || value === "") return { ok: true, query: null };
  const upper = value.trim().toUpperCase();
  return COUNTRY.test(upper) ? { ok: true, query: upper } : { ok: false, error: "invalid_country" };
}

/** `?q=&country=&admin1=&limit=` → a validated query. country is required; admin1 must sit inside it. */
export function parseCitySearchParams(params: URLSearchParams): ParsedPlaceQuery<CitySearchQuery> {
  const raw = params.get("q") ?? "";
  if (raw.length > PLACE_SEARCH_MAX * 2) return { ok: false, error: "q_too_long" };
  if (CONTROL.test(raw)) return { ok: false, error: "invalid_q" };
  const q = normalizePlaceSearch(raw);
  if (q === "") return { ok: false, error: "q_required" };
  if (q.length > PLACE_SEARCH_MAX) return { ok: false, error: "q_too_long" };
  if (q.length < CITY_SEARCH_MIN_CHARS) return { ok: false, error: "q_too_short" };

  const country = countryParam(params.get("country"));
  if (!country.ok) return country;
  if (country.query == null) return { ok: false, error: "country_required" };

  const admin1Raw = params.get("admin1");
  let admin1: string | null = null;
  if (admin1Raw != null && admin1Raw !== "") {
    const trimmed = admin1Raw.trim();
    if (!ADMIN1.test(trimmed)) return { ok: false, error: "invalid_admin1" };
    admin1 = `${trimmed.slice(0, 2).toUpperCase()}${trimmed.slice(2)}`;
    if (admin1.slice(0, 2) !== country.query) return { ok: false, error: "invalid_admin1" };
  }

  const limitRaw = params.get("limit");
  let limit = CITY_SEARCH_LIMIT_DEFAULT;
  if (limitRaw != null && limitRaw !== "") {
    if (!/^\d{1,3}$/.test(limitRaw)) return { ok: false, error: "invalid_limit" };
    limit = Number(limitRaw);
    if (limit < 1 || limit > CITY_SEARCH_LIMIT_MAX) return { ok: false, error: "invalid_limit" };
  }

  return { ok: true, query: { q, country: country.query, admin1, limit } };
}

/** `?country=` (required) for the admin1 list. */
export function parseAdmin1ListParams(params: URLSearchParams): ParsedPlaceQuery<{ country: string }> {
  const country = countryParam(params.get("country"));
  if (!country.ok) return country;
  if (country.query == null) return { ok: false, error: "country_required" };
  return { ok: true, query: { country: country.query } };
}

export type CityHit = {
  geoname_id: number;
  name: string;
  country_code: string;
  country_name: string;
  admin1_id: string | null;
  admin1_name: string | null;
  population: number;
  latitude: number | null;
  longitude: number | null;
};

export type CountryRow = { code: string; name: string };
export type Admin1Row = { id: string; name: string };

/**
 * `m`: the country's (and admin1's) live cities with any spelling that starts with the query or has
 * a later word that does, one row per city with its best tier. `$1` = 'q%', `$2` = '% q%', `$3` = q.
 * Tiers (lowest wins; Product Designer, 2026-12-18), population inside each: the shown name equal to
 * q 0, the shown name starting with q 1; then, together, an alternate name starting with q (München,
 * Bombay, NYC) or the shown name with a later word starting with q (Ottobrunn bei München, New York
 * City for "york") 2; only an alternate name with a later word starting with q 3 (Laredo via "Villa de
 * San Augustine de Laredo"). `total` counts every match before LIMIT.
 */
export const CITY_SEARCH_SQL = `
WITH m AS (
  SELECT n.geoname_id,
         min(CASE
               WHEN n.is_primary THEN CASE WHEN n.search_name = $3 THEN 0 WHEN n.search_name LIKE $1 THEN 1 ELSE 2 END
               ELSE CASE WHEN n.search_name LIKE $1 THEN 2 ELSE 3 END
             END) AS tier
  FROM place_city_names n
  JOIN place_cities c ON c.geoname_id = n.geoname_id
  WHERE c.country_code = $4::text
    AND ($5::text IS NULL OR c.admin1_id = $5::text)
    AND c.retired_at IS NULL
    AND (n.search_name LIKE $1 OR n.search_name LIKE $2)
  GROUP BY n.geoname_id
)
SELECT c.geoname_id, c.name, c.country_code, co.name AS country_name,
       c.admin1_id, a.name AS admin1_name, c.population, c.latitude, c.longitude,
       count(*) OVER () AS total
FROM m
JOIN place_cities c ON c.geoname_id = m.geoname_id
JOIN place_countries co ON co.code = c.country_code
LEFT JOIN place_admin1 a ON a.id = c.admin1_id
ORDER BY m.tier, c.population DESC, c.geoname_id
LIMIT $6::int`;

export const COUNTRY_LIST_SQL = `SELECT code, name FROM place_countries ORDER BY search_name, code`;

export const ADMIN1_LIST_SQL = `SELECT id, name FROM place_admin1 WHERE country_code = $1 ORDER BY search_name, id`;

type CitySqlRow = {
  geoname_id: number | string;
  name: string;
  country_code: string;
  country_name: string;
  admin1_id: string | null;
  admin1_name: string | null;
  population: number | string;
  latitude: number | string | null;
  longitude: number | string | null;
  total: number | string;
};

export type CitySearchResult = { cities: CityHit[]; total: number };

function num(value: number | string | null): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function searchCities(sql: SqlExecutor, query: CitySearchQuery): Promise<CitySearchResult> {
  const prefix = likePrefix(query.q);
  const rows = await sql.query<CitySqlRow>(CITY_SEARCH_SQL, [
    prefix,
    `% ${prefix}`,
    query.q,
    query.country,
    query.admin1,
    query.limit,
  ]);
  const cities = rows.map((row) => ({
    geoname_id: num(row.geoname_id) ?? 0,
    name: row.name,
    country_code: row.country_code,
    country_name: row.country_name,
    admin1_id: row.admin1_id ?? null,
    admin1_name: row.admin1_name ?? null,
    population: num(row.population) ?? 0,
    latitude: num(row.latitude),
    longitude: num(row.longitude),
  }));
  return { cities, total: rows.length > 0 ? (num(rows[0]!.total) ?? cities.length) : 0 };
}

export async function listCountries(sql: SqlExecutor): Promise<CountryRow[]> {
  return sql.query<CountryRow>(COUNTRY_LIST_SQL);
}

export async function listAdmin1(sql: SqlExecutor, country: string): Promise<Admin1Row[]> {
  return sql.query<Admin1Row>(ADMIN1_LIST_SQL, [country]);
}
