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

/** WMDS Combobox list height (Product Designer accepted 240px) and the gap above and below it. */
export const LOCATION_LIST_HEIGHT = 240;
export const LOCATION_ROOM_MARGIN = 12;

/** On touch the keyboard takes about the lower 40% of the window (iOS 336px of 844). */
export const LOCATION_KEYBOARD_LINE = 0.6;

/**
 * How far to scroll the dialog body so a focused location field's list (240px, opening downward) is
 * fully visible, and how much spacer that needs beyond the body's own scroll room. With a mouse the
 * list must end above the viewport's bottom; on touch (`coarse`) above the keyboard line
 * (`viewportHeight × 0.6`), because the keyboard comes after focus and iOS only shrinks the visual
 * viewport. Raise only as far as needed, never past the dialog header; spacer only what scrolling
 * can't give. No raise when the list already fits.
 */
export function locationRoom(input: {
  fieldTop: number;
  fieldBottom: number;
  bodyTop: number;
  visibleBottom: number;
  viewportHeight: number;
  scrollRoomBelow: number;
  coarse: boolean;
}): { raise: number; spacer: number } {
  const limit = input.coarse ? Math.min(input.visibleBottom, Math.round(input.viewportHeight * LOCATION_KEYBOARD_LINE)) : input.visibleBottom;
  const listBottom = input.fieldBottom + LOCATION_ROOM_MARGIN + LOCATION_LIST_HEIGHT + LOCATION_ROOM_MARGIN;
  if (listBottom <= limit) return { raise: 0, spacer: 0 };
  const toHeader = Math.max(0, Math.round(input.fieldTop - (input.bodyTop + LOCATION_ROOM_MARGIN)));
  const raise = Math.min(toHeader, Math.round(listBottom - limit));
  return { raise, spacer: Math.max(0, raise - Math.max(0, Math.round(input.scrollRoomBelow))) };
}

/**
 * Spacer left after focus leaves Location: only the part below what is on screen can go without
 * moving anything (`scrollRoomBelow` = scrollHeight - clientHeight - scrollTop). The rest goes as the
 * person scrolls up, so content never jumps.
 */
export function trimRoom(spacer: number, scrollRoomBelow: number): number {
  return Math.max(0, spacer - Math.max(0, Math.round(scrollRoomBelow)));
}
