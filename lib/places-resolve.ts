/**
 * Editor ids → a KitPlace (names + kit line), checked against the place tables (db/021). The editor
 * never sends names or the label: the server looks them up, so a saved place always exists and its
 * admin1 and city sit inside its country. A city without an admin1 takes the city's own.
 */

import type { KitPlace, KitPlaceSelection } from "./kit-profile";
import { placeLabel } from "./places-label";
import type { SqlExecutor } from "./postgres";

export const RESOLVE_PLACE_SQL = `
SELECT co.code AS country_code, co.name AS country_name,
       a.id AS admin1_id, a.name AS admin1_name,
       c.geoname_id AS city_geoname_id, c.name AS city_name, c.admin1_id AS city_admin1_id
FROM place_countries co
LEFT JOIN place_admin1 a ON a.id = $2::text AND a.country_code = co.code
LEFT JOIN place_cities c ON c.geoname_id = $3::int AND c.country_code = co.code AND c.retired_at IS NULL
WHERE co.code = $1::text`;

export const CITY_ADMIN1_SQL = `SELECT id, name FROM place_admin1 WHERE id = $1`;

export type ResolvePlace = { ok: true; place: KitPlace } | { ok: false; error: "invalid_place" };

export async function resolvePlaceSelection(sql: SqlExecutor, selection: KitPlaceSelection): Promise<ResolvePlace> {
  const rows = await sql.query(RESOLVE_PLACE_SQL, [selection.country_code, selection.admin1_id, selection.city_geoname_id]);
  const row = rows[0];
  if (!row) return { ok: false, error: "invalid_place" };
  if (selection.admin1_id != null && row.admin1_id == null) return { ok: false, error: "invalid_place" };
  if (selection.city_geoname_id != null && row.city_geoname_id == null) return { ok: false, error: "invalid_place" };

  let admin1Id = row.admin1_id == null ? null : String(row.admin1_id);
  let admin1Name = row.admin1_name == null ? null : String(row.admin1_name);
  const cityAdmin1 = row.city_admin1_id == null ? null : String(row.city_admin1_id);
  if (selection.city_geoname_id != null) {
    // A city picked under another state than the one chosen is a stale form: refuse it.
    if (admin1Id != null && cityAdmin1 != null && cityAdmin1 !== admin1Id) return { ok: false, error: "invalid_place" };
    if (admin1Id == null && cityAdmin1 != null) {
      const [admin1] = await sql.query(CITY_ADMIN1_SQL, [cityAdmin1]);
      if (admin1) {
        admin1Id = String(admin1.id);
        admin1Name = String(admin1.name);
      }
    }
  }

  const countryCode = String(row.country_code);
  const countryName = String(row.country_name);
  const cityName = row.city_name == null ? null : String(row.city_name);
  const label = placeLabel({ country_code: countryCode, country_name: countryName, admin1_name: admin1Name, city_name: cityName })!;
  return {
    ok: true,
    place: {
      country_code: countryCode,
      country_name: countryName,
      admin1_id: admin1Id,
      admin1_name: admin1Name,
      city_geoname_id: row.city_geoname_id == null ? null : Number(row.city_geoname_id),
      city_name: cityName,
      label,
    },
  };
}
