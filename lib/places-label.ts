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

const foldName = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** "Monaco, Monaco" → "Monaco": a part that repeats the one before (case and accents ignored) shows once. */
export function dropRepeatedParts(line: string): string {
  const parts = line.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.filter((part, i) => i === 0 || foldName(part) !== foldName(parts[i - 1]!)).join(", ");
}

/**
 * The line a kit shows. City picked: "Austin, Texas" (US / CA / AU) or "Lyon, France"; no city:
 * "Texas, United States" when a state is picked, else the country; nothing: null. City-states show
 * their name once ("Singapore", not "Singapore, Singapore").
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
  return label ? dropRepeatedParts(label).slice(0, PLACE_LABEL_MAX) : null;
}

/**
 * The kit's location line: the picked place, else the old free-text city until the creator picks
 * from the lists (kept on purpose, so no kit loses its line when the picker ships).
 */
export function kitLocationLine(details: { place?: { label: string } | null; city?: string | null }): string | null {
  // A label saved before the repeat rule ("Monaco, Monaco") shows once too; the stored row is unchanged.
  const picked = details.place?.label?.trim();
  return (picked ? dropRepeatedParts(picked) : null) || details.city?.trim() || null;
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
  US: ["USA", "US", "America", "United States of America", "U.S.", "U.S.A."],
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

/** Postal abbreviations for admin1 GeoNames keys by number (CA, AU): "QC" → CA.10. US codes are the keys themselves. */
export const ADMIN1_POSTAL_CODES: Readonly<Record<string, string>> = {
  AB: "CA.01", BC: "CA.02", MB: "CA.03", NB: "CA.04", NL: "CA.05", NS: "CA.07", ON: "CA.08", PE: "CA.09",
  QC: "CA.10", SK: "CA.11", YT: "CA.12", NT: "CA.13", NU: "CA.14",
  ACT: "AU.01", NSW: "AU.02", QLD: "AU.04", SA: "AU.05", TAS: "AU.06", VIC: "AU.07", WA: "AU.08",
};

/** Postal abbreviations that name an admin1 in a given country ("NT" is both Northwest Territories and Northern Territory). */
export const ADMIN1_POSTAL_BY_COUNTRY: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  CA: Object.fromEntries(Object.entries(ADMIN1_POSTAL_CODES).filter(([, id]) => id.startsWith("CA."))),
  AU: { ...Object.fromEntries(Object.entries(ADMIN1_POSTAL_CODES).filter(([, id]) => id.startsWith("AU."))), NT: "AU.03" },
};

type CountryOption = { label: string; keywords?: readonly string[] };

const foldCountry = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Country list order: a name or other name that is exactly what was typed comes first ("uk" → United
 * Kingdom before Ukraine, "america" → United States before American Samoa), then the Combobox's own
 * order (`base`, WMDS `filterComboboxOptions`). "uni" has no exact match, so its order is unchanged.
 */
export function rankCountryOptions<T extends CountryOption>(
  options: readonly T[],
  query: string,
  base: (options: readonly T[], query: string) => readonly T[],
): T[] {
  const q = foldCountry(query);
  const ranked = [...base(options, query)];
  if (q === "") return ranked;
  const exact = options.filter((o) => foldCountry(o.label) === q || (o.keywords ?? []).some((k) => foldCountry(k) === q));
  if (exact.length === 0) return ranked;
  const set = new Set(exact);
  return [...exact, ...ranked.filter((o) => !set.has(o))];
}
