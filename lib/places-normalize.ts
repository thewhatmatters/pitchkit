/**
 * One spelling for place search (GeoNames import, the search route, the free-text city mapping):
 * accents stripped, lower case, punctuation folded, so `São Paulo`, `sao paulo` and `SAO-PAULO`
 * compare equal. Stored as `place_city_names.search_name` (db/021) and applied to every typed query,
 * so a plain btree prefix (`LIKE 'abc%'`, `COLLATE "C"`) finds them without Postgres extensions.
 *
 * No imports: the import and mapping scripts load this file under tsx.
 */

/** Letters NFKD does not split into base + mark. */
const FOLD: Record<string, string> = {
  ß: "ss",
  ẞ: "ss",
  æ: "ae",
  Æ: "ae",
  œ: "oe",
  Œ: "oe",
  ø: "o",
  Ø: "o",
  đ: "d",
  Đ: "d",
  ð: "d",
  Ð: "d",
  ł: "l",
  Ł: "l",
  þ: "th",
  Þ: "th",
  ı: "i",
  ħ: "h",
  Ħ: "h",
  ŋ: "n",
  Ŋ: "n",
};

const FOLD_PATTERN = new RegExp(`[${Object.keys(FOLD).join("")}]`, "g");

/** Longest search string kept (typed query and stored names alike). */
export const PLACE_SEARCH_MAX = 60;

/**
 * `São Paulo` → `sao paulo`; `Winston-Salem` → `winston salem`; `St. Louis` → `st louis`;
 * `Ōsaka` → `osaka`. Apostrophes and dots disappear; dashes, slashes and underscores become a
 * space; runs of space collapse. Non-Latin letters pass through lower-cased.
 */
export function normalizePlaceSearch(value: string): string {
  return value
    .replace(FOLD_PATTERN, (ch) => FOLD[ch] ?? ch)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’‘`ʻʼ´.]/g, "")
    .replace(/[\s\-‐‑‒–—_/,]+/g, " ")
    .trim();
}

/**
 * Names stored for search: Latin letters, digits, spaces and parentheses only, after
 * normalizing. GeoNames' alternate names carry every script (Cyrillic, Han, Arabic …); a
 * creator types the Latin spelling, so the rest is left out (the city's own name always stays).
 */
export function isSearchableName(normalized: string): boolean {
  return (
    normalized.length > 0 &&
    normalized.length <= PLACE_SEARCH_MAX &&
    /^[a-z0-9][a-z0-9 ()]*$/.test(normalized)
  );
}

/** `LIKE` prefix pattern for a normalized query (`%` `_` `\` escaped). */
export function likePrefix(normalized: string): string {
  return `${normalized.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}
