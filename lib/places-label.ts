/**
 * Location words (design spec 2026-12-17, location fields): the kit line, the State / Province /
 * Region label by country, and other names a country is searched by. Pure; shared by the editor,
 * the search route and the free-text mapping.
 */

/** Countries whose kit line is "City, State" ("Austin, Texas"); everywhere else "City, Country". */
export const CITY_STATE_COUNTRIES: ReadonlySet<string> = new Set(["US", "CA", "AU"]);

export const PLACE_LABEL_MAX = 160;

export type PlaceParts = {
  country_code: string | null;
  country_name: string | null;
  admin1_name: string | null;
  city_name: string | null;
};

/**
 * The line a kit shows. City picked: "Austin, Texas" (US / CA / AU) or "Lyon, France"; no city:
 * "Texas, United States" when a state is picked, else the country; nothing: null.
 */
export function placeLabel(parts: PlaceParts): string | null {
  const city = parts.city_name?.trim() || null;
  const admin1 = parts.admin1_name?.trim() || null;
  const country = parts.country_name?.trim() || null;
  let label: string | null;
  if (city) {
    const second =
      parts.country_code && CITY_STATE_COUNTRIES.has(parts.country_code) ? (admin1 ?? country) : country;
    label = second ? `${city}, ${second}` : city;
  } else if (admin1 && country) {
    label = `${admin1}, ${country}`;
  } else {
    label = country;
  }
  return label ? label.slice(0, PLACE_LABEL_MAX) : null;
}

/**
 * The kit's location line: the picked place, else the old free-text city until the creator picks
 * from the lists (kept on purpose, so no kit loses its line when the picker ships).
 */
export function kitLocationLine(details: { place?: { label: string } | null; city?: string | null }): string | null {
  return details.place?.label?.trim() || details.city?.trim() || null;
}

export type Admin1Kind = "state" | "province" | "region";

const ADMIN1_KIND: Record<string, Admin1Kind> = {
  US: "state",
  AU: "state",
  IN: "state",
  BR: "state",
  MX: "state",
  CA: "province",
};

export function admin1Kind(countryCode: string | null | undefined): Admin1Kind {
  return (countryCode && ADMIN1_KIND[countryCode]) || "region";
}

export const ADMIN1_FIELD_COPY: Record<Admin1Kind, { label: string; placeholder: string }> = {
  state: { label: "State", placeholder: "Search states" },
  province: { label: "Province", placeholder: "Search provinces" },
  region: { label: "Region", placeholder: "Search regions" },
};

/** Other names a creator types for a country (Combobox `keywords`). GeoNames names stay the label. */
export const COUNTRY_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  US: ["USA", "US", "America", "United States of America"],
  GB: ["UK", "Britain", "Great Britain", "England", "Scotland", "Wales", "Northern Ireland"],
  NL: ["Holland", "The Netherlands"],
  AE: ["UAE", "Emirates", "Dubai"],
  CZ: ["Czech Republic"],
  KR: ["Korea"],
  CI: ["Côte d’Ivoire", "Cote d'Ivoire"],
  MM: ["Burma"],
  TR: ["Türkiye", "Turkiye"],
  SZ: ["Swaziland"],
  MK: ["Macedonia"],
};
