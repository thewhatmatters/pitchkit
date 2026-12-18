/**
 * The Location fields' value and its rules (design spec 2026-12-17): changing or clearing the
 * country clears State and City; changing or clearing the State clears City; a city picked with no
 * State fills the State from the city. Pure, so the rules are tested without a browser.
 */

export type LocationValue = {
  country: { code: string; name: string } | null;
  admin1: { id: string; name: string } | null;
  city: { id: number; name: string; admin1_id: string | null; admin1_name: string | null } | null;
};

export const EMPTY_LOCATION: LocationValue = { country: null, admin1: null, city: null };

/** Country picked or cleared (null). The same country again changes nothing. */
export function withCountry(value: LocationValue, country: LocationValue["country"]): LocationValue {
  if ((country?.code ?? null) === (value.country?.code ?? null)) return value;
  return { country, admin1: null, city: null };
}

/** State picked or cleared (null). The same state again changes nothing. */
export function withAdmin1(value: LocationValue, admin1: LocationValue["admin1"]): LocationValue {
  if ((admin1?.id ?? null) === (value.admin1?.id ?? null)) return value;
  return { ...value, admin1, city: null };
}

/** City picked or cleared (null). An empty State fills from the picked city. */
export function withCity(value: LocationValue, city: LocationValue["city"]): LocationValue {
  if (!city) return { ...value, city: null };
  const admin1 =
    value.admin1 == null && city.admin1_id ? { id: city.admin1_id, name: city.admin1_name ?? city.admin1_id } : value.admin1;
  return { ...value, admin1, city };
}

/**
 * Whether the State / Province / Region field shows for a country, from its admin1 list size (null
 * while the list loads). Zero (Singapore) or one (Monaco) → hidden; the single admin1 is not saved on
 * its own ("Monaco, Monaco"), a picked city brings its own.
 */
export function admin1FieldShown(admin1Count: number | null): boolean {
  return admin1Count == null || admin1Count > 1;
}

/** "You had “…”" only while the lists can load: above a list that failed, only the error shows. */
export function showOldText(oldText: string | null, value: LocationValue, listsFailed: boolean): boolean {
  return Boolean(oldText?.trim()) && value.country == null && !listsFailed;
}
