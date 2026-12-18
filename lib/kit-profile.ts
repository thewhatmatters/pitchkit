/**
 * Pitchkit-owned kit intro + past brands + theme.
 * Not Instagram biography. Stored in SQL `kit_profile` (db/008) when SQL owns
 * the creator; KV Graph snapshot only as the pre-Hyperdrive fallback.
 * WMDS tip `3b75f96e1ea78bffb1a533131502e44148a80c89`:
 * `examples-pitchkit--intro-owner` / `--intro-public`
 * `examples-pitchkit--past-brands-owner` / `--past-brands-public`
 * (`--past-brands-owner-empty` / `--past-brands-owner-overflow`
 * / `--past-brands-public-omit` / `--past-brands-public-overflow`)
 * Theme: `paper` | `studio` | `report` (default `paper`), picked on the owner
 * PitchKit tab. Legacy `light` / `soft` → paper, `dark` → studio (db/017).
 */

export const PITCHKIT_INTRO_SOFT_LIMIT = 160;
export const PITCHKIT_INTRO_HARD_LIMIT = 280;
export const PITCHKIT_BRANDS_MAX = 8;
export const PITCHKIT_BRAND_NAME_MAX = 40;
export const PITCHKIT_BRAND_RESULT_MAX = 24;
export const PITCHKIT_BRAND_LOGO_LETTER = "letter";
export const PITCHKIT_BRAND_RESULT_HINTS =
  "+12% CTR · 3.2x ROAS · 1.4M views · Sold out in 48h · Series A launch";

export const KIT_PROFILE_PATH = "/api/kit/profile";

/** Curated WMDS pack slugs — not creator upload, not scraped favicons. */
export const PITCHKIT_BRAND_LOGO_KEYS = [
  "nike",
  "adidas",
  "apple",
  "google",
  "meta",
  "amazon",
  "spotify",
  "netflix",
  "sephora",
  "glossier",
  "nordstrom",
  "target",
  "walmart",
  "starbucks",
  "coca-cola",
  "pepsi",
  "samsung",
  "microsoft",
  "adobe",
  "shopify",
  "uber",
  "airbnb",
  "disney",
  "lululemon",
  "reebok",
  "puma",
  "dior",
  "chanel",
  "bmw",
  "ford",
  "chase",
  "visa",
] as const;

export type PitchKitBrandLogoKey = (typeof PITCHKIT_BRAND_LOGO_KEYS)[number];

const PITCHKIT_BRAND_LOGO_KEY_SET = new Set<string>(PITCHKIT_BRAND_LOGO_KEYS);

export type PastBrand = {
  id: string;
  name: string;
  logo_key?: string | null;
  result_label?: string | null;
};

export const PITCHKIT_THEMES = ["paper", "studio", "report"] as const;
export type PitchKitTheme = (typeof PITCHKIT_THEMES)[number];
export const PITCHKIT_THEME_DEFAULT: PitchKitTheme = "paper";

export const PITCHKIT_THEME_LABELS: Record<PitchKitTheme, string> = {
  paper: "Paper",
  studio: "Studio",
  report: "Report",
};

/** WMDS kit theme painted as `data-theme` (CONSUMING → Kit themes). */
export const PITCHKIT_WMDS_THEME: Record<PitchKitTheme, "paper" | "studio" | "report"> = {
  paper: "paper",
  studio: "studio",
  report: "report",
};

/** Values stored before db/017 (`light` | `soft` | `dark`). */
const LEGACY_THEMES: Record<string, PitchKitTheme> = {
  light: "paper",
  soft: "paper",
  dark: "studio",
};

/**
 * The creator's location picked from the place lists (db/021–022, design spec 2026-12-17): ids plus the
 * names and the kit line the server resolved at save time. `city` (free text) is the older field; the
 * kit shows `place.label` when set, else that text (`kitLocationLine`, lib/places-label.ts).
 */
export type KitPlace = {
  country_code: string;
  country_name: string;
  admin1_id: string | null;
  admin1_name: string | null;
  city_geoname_id: number | null;
  city_name: string | null;
  label: string;
};

/** What the editor sends: ids only. The server checks them against the place tables and fills the rest. */
export type KitPlaceSelection = {
  country_code: string;
  admin1_id: string | null;
  city_geoname_id: number | null;
};

/**
 * Creator-set kit details (V1-PLAN §3/§4): shown on the public kit and pitch page.
 * SQL: `kit_profile.topics` / `city` / `reply_note` / `place_*`, `users.contact_email`.
 * KV: the Graph snapshot's `details`.
 */
export type KitDetails = {
  contact_email: string | null;
  topics: string[];
  city: string | null;
  reply_note: string | null;
  place: KitPlace | null;
};

export const PITCHKIT_TOPICS_MAX = 5;
export const PITCHKIT_TOPIC_MAX = 24;
export const PITCHKIT_CITY_MAX = 60;
export const PITCHKIT_REPLY_NOTE_MAX = 80;
export const PITCHKIT_CONTACT_EMAIL_MAX = 254;

export const EMPTY_KIT_DETAILS: KitDetails = {
  contact_email: null,
  topics: [],
  city: null,
  reply_note: null,
  place: null,
};

export type KitProfile = {
  intro: string | null;
  past_brands: PastBrand[];
  theme: PitchKitTheme;
  details: KitDetails;
};

export const EMPTY_KIT_PROFILE: KitProfile = {
  intro: null,
  past_brands: [],
  theme: PITCHKIT_THEME_DEFAULT,
  details: EMPTY_KIT_DETAILS,
};

const CONTACT_EMAIL_PATTERN = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]{2,}$/;

/** A plain address only (no name part, no spaces). Null when empty or not an email. */
export function normalizeContactEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > PITCHKIT_CONTACT_EMAIL_MAX) return null;
  return CONTACT_EMAIL_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * The sign-in email to offer as the kit's contact email: only when the kit has none and the account
 * has a sign-in email that passes the same check as a typed contact email. Legacy Instagram-only
 * sessions (no sign-in email) and kits that already have a contact email get null.
 */
export function contactEmailOffer(contactEmail: string | null | undefined, signInEmail: string | null | undefined): string | null {
  if (normalizeContactEmail(contactEmail) != null) return null;
  return normalizeContactEmail(signInEmail);
}

function oneLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, max);
}

/** Up to 5 topics, one line each, 24 chars, no duplicates (case-insensitive). */
export function normalizeTopics(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const topic = oneLine(item, PITCHKIT_TOPIC_MAX);
    if (!topic || seen.has(topic.toLowerCase())) continue;
    seen.add(topic.toLowerCase());
    out.push(topic);
    if (out.length >= PITCHKIT_TOPICS_MAX) break;
  }
  return out;
}

/** Topics as typed (comma-separated) → an error message, or null when they fit (≤5, each ≤24 characters). */
export function topicsIssue(value: string): string | null {
  const topics = value
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (topics.length > PITCHKIT_TOPICS_MAX) return `Up to ${PITCHKIT_TOPICS_MAX} topics.`;
  if (topics.some((t) => t.length > PITCHKIT_TOPIC_MAX)) return `Keep each topic to ${PITCHKIT_TOPIC_MAX} characters.`;
  return null;
}

/** Contact email as typed → an error message, or null (empty clears it). */
export function contactEmailIssue(value: string): string | null {
  const typed = value.trim();
  return typed !== "" && normalizeContactEmail(typed) == null ? "Enter an email like name@example.com." : null;
}

const PLACE_COUNTRY = /^[A-Z]{2}$/;
const PLACE_ADMIN1 = /^[A-Z]{2}\.[A-Za-z0-9]{1,20}$/;
const PLACE_NAME_MAX = 200;

function placeName(value: unknown): string | null {
  return oneLine(value, PLACE_NAME_MAX);
}

function placeId(value: unknown): number | null {
  const n = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Ids as sent by the editor → a selection, or null when the shape is wrong. Null / undefined input →
 * null (nothing picked). An admin1 or city outside the country is caught by the server's lookup.
 */
export function parseKitPlaceSelection(value: unknown): { ok: true; selection: KitPlaceSelection | null } | { ok: false } {
  if (value == null) return { ok: true, selection: null };
  if (typeof value !== "object" || Array.isArray(value)) return { ok: false };
  const row = value as Record<string, unknown>;
  const country = typeof row.country_code === "string" ? row.country_code : "";
  if (!PLACE_COUNTRY.test(country)) return { ok: false };
  const admin1 = row.admin1_id == null ? null : row.admin1_id;
  if (admin1 != null && (typeof admin1 !== "string" || !PLACE_ADMIN1.test(admin1) || !admin1.startsWith(`${country}.`))) {
    return { ok: false };
  }
  const city = row.city_geoname_id == null ? null : placeId(row.city_geoname_id);
  if (row.city_geoname_id != null && city == null) return { ok: false };
  return { ok: true, selection: { country_code: country, admin1_id: admin1 as string | null, city_geoname_id: city } };
}

/** Stored place (SQL row or KV JSON) → KitPlace, or null when it is missing or broken. */
export function normalizeKitPlace(value: unknown): KitPlace | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const country = typeof row.country_code === "string" && PLACE_COUNTRY.test(row.country_code) ? row.country_code : null;
  const label = placeName(row.label);
  if (!country || !label) return null;
  const admin1 = typeof row.admin1_id === "string" && PLACE_ADMIN1.test(row.admin1_id) ? row.admin1_id : null;
  return {
    country_code: country,
    country_name: placeName(row.country_name) ?? country,
    admin1_id: admin1,
    admin1_name: admin1 ? placeName(row.admin1_name) : null,
    city_geoname_id: placeId(row.city_geoname_id),
    city_name: placeName(row.city_name),
    label,
  };
}

export function normalizeKitDetails(value: unknown): KitDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...EMPTY_KIT_DETAILS, topics: [] };
  }
  const row = value as Partial<Record<keyof KitDetails, unknown>>;
  return {
    contact_email: normalizeContactEmail(row.contact_email),
    topics: normalizeTopics(row.topics),
    city: oneLine(row.city, PITCHKIT_CITY_MAX),
    reply_note: oneLine(row.reply_note, PITCHKIT_REPLY_NOTE_MAX),
    place: normalizeKitPlace(row.place),
  };
}

/** Seed `/k/demo` frozen display — WMDS Pattern filled examples. Not live Graph. */
export const SEED_INTRO =
  "I create sunlit home stories for people who host — tables, rooms, and weekend rituals.";

/**
 * Pattern — past brands (owner/public) filled example: invented brands, so letter avatars only — a
 * made-up brand never carries a real company's curated mark (QA KP-1: the old seed brand showed Adobe's).
 * Names are plainly made up ("Sample …"): the old seed names matched real companies (2026-12-13).
 */
export const SEED_PAST_BRANDS: PastBrand[] = [
  { id: "sample-home-co", name: "Sample Home Co.", result_label: "3.2x ROAS" },
  { id: "sample-studio", name: "Sample Studio" },
  { id: "sample-market", name: "Sample Market", result_label: "+12% CTR" },
];

/**
 * Seed brand ids from before the 2026-12-13 rename (the old names matched real companies) → the new
 * name. A demo snapshot written before the rename still stores the old names; the demo load swaps them
 * (lib/store.ts). The old names are not spelled out here, so built output never carries them.
 */
const LEGACY_SEED_BRAND_NAMES: Record<string, string> = {
  "hearth-home": SEED_PAST_BRANDS[0]!.name,
  "studio-line": SEED_PAST_BRANDS[1]!.name,
  "market-co": SEED_PAST_BRANDS[2]!.name,
};

/**
 * A stored demo brand with a pre-rename seed id whose name still makes that id (the owner never renamed
 * it) shows the new seed name. Id and result label stay as stored; anything else passes through.
 */
export function renameLegacySeedBrand(brand: PastBrand): PastBrand {
  if (!Object.hasOwn(LEGACY_SEED_BRAND_NAMES, brand.id)) return brand;
  return pastBrandIdFromName(brand.name, []) === brand.id
    ? { ...brand, name: LEGACY_SEED_BRAND_NAMES[brand.id]! }
    : brand;
}

export function isPitchKitBrandLogoKey(value: string): value is PitchKitBrandLogoKey {
  return PITCHKIT_BRAND_LOGO_KEY_SET.has(value);
}

/** Unknown, empty, or `letter` → letter Avatar fallback. */
export function resolvePastBrandLogoKey(
  logoKey: string | null | undefined,
): PitchKitBrandLogoKey | undefined {
  if (logoKey == null || logoKey === "" || logoKey === PITCHKIT_BRAND_LOGO_LETTER) {
    return undefined;
  }
  return isPitchKitBrandLogoKey(logoKey) ? logoKey : undefined;
}

export function pastBrandLogoKeyLabel(logoKey: PitchKitBrandLogoKey): string {
  return logoKey
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("-");
}

/** Knockout monogram for a curated key — not a scraped trademark. */
export function pastBrandLogoMonogram(logoKey: PitchKitBrandLogoKey): string {
  const parts = logoKey.split("-");
  if (parts.length > 1) {
    return parts
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2);
  }
  return logoKey.slice(0, 1).toUpperCase();
}

export function normalizePastBrandResult(
  value: string | null | undefined,
): string | undefined {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) {
    return undefined;
  }
  return trimmed.slice(0, PITCHKIT_BRAND_RESULT_MAX);
}

const PAST_BRAND_RESULT_URL_PATTERN = /https?:\/\/|www\./i;
const PAST_BRAND_RESULT_HANDLE_PATTERN = /(^|[\s])@[a-z0-9._]+/i;
const PAST_BRAND_RESULT_EMOJI_PATTERN = /\p{Extended_Pictographic}/gu;

export function pastBrandResultIssues(value: string): string | undefined {
  if (/[\n\r]/.test(value)) {
    return "Keep the result on one line.";
  }
  if (PAST_BRAND_RESULT_URL_PATTERN.test(value)) {
    return "Links are not allowed in a result.";
  }
  if (PAST_BRAND_RESULT_HANDLE_PATTERN.test(value)) {
    return "@handles are not allowed in a result.";
  }
  const emojiCount = value.match(PAST_BRAND_RESULT_EMOJI_PATTERN)?.length ?? 0;
  if (emojiCount >= 3) {
    return "Skip emoji spam — use a short phrase.";
  }
  return undefined;
}

export function pastBrandResultStatus(value: string): "error" | undefined {
  return pastBrandResultIssues(value) == null ? undefined : "error";
}

function pastBrandFields(
  name: string,
  logoKey: unknown,
  resultLabel: unknown,
): Pick<PastBrand, "name" | "logo_key" | "result_label"> {
  const logo_key = resolvePastBrandLogoKey(typeof logoKey === "string" ? logoKey : null);
  const result_label = normalizePastBrandResult(
    typeof resultLabel === "string" ? resultLabel : null,
  );
  return {
    name,
    ...(logo_key == null ? {} : { logo_key }),
    ...(result_label == null ? {} : { result_label }),
  };
}

export function pitchKitIntroIsEmpty(intro: string | null | undefined): boolean {
  return (intro?.trim().length ?? 0) === 0;
}

export function pitchKitIntroStatus(
  intro: string,
): "warning" | "error" | undefined {
  const length = intro.length;
  if (length >= PITCHKIT_INTRO_HARD_LIMIT) {
    return "error";
  }
  if (length >= PITCHKIT_INTRO_SOFT_LIMIT) {
    return "warning";
  }
  return undefined;
}

export function normalizeIntro(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.slice(0, PITCHKIT_INTRO_HARD_LIMIT);
}

export function normalizePastBrands(value: unknown): PastBrand[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: PastBrand[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      continue;
    }
    const raw = row as {
      id?: unknown;
      name?: unknown;
      logo_key?: unknown;
      result_label?: unknown;
    };
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (name.length === 0) {
      continue;
    }
    const clipped = name.slice(0, PITCHKIT_BRAND_NAME_MAX);
    const id =
      typeof raw.id === "string" && raw.id.trim().length > 0
        ? raw.id.trim()
        : pastBrandIdFromName(
            clipped,
            out.map((brand) => brand.id),
          );
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push({ id, ...pastBrandFields(clipped, raw.logo_key, raw.result_label) });
    if (out.length >= PITCHKIT_BRANDS_MAX) {
      break;
    }
  }
  return out;
}

export function isPitchKitTheme(value: unknown): value is PitchKitTheme {
  return value === "paper" || value === "studio" || value === "report";
}

/** Current values pass; legacy KV / pre-017 SQL values map; anything else → paper. */
export function normalizeTheme(value: unknown): PitchKitTheme {
  if (isPitchKitTheme(value)) return value;
  if (typeof value === "string" && Object.hasOwn(LEGACY_THEMES, value)) return LEGACY_THEMES[value];
  return PITCHKIT_THEME_DEFAULT;
}

export function normalizeKitProfile(value: unknown): KitProfile {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...EMPTY_KIT_PROFILE };
  }
  const row = value as { intro?: unknown; past_brands?: unknown; theme?: unknown; details?: unknown };
  return {
    intro: normalizeIntro(row.intro),
    past_brands: normalizePastBrands(row.past_brands),
    theme: normalizeTheme(row.theme),
    details: normalizeKitDetails(row.details),
  };
}

export function kitProfileFromUnknown(
  intro: unknown,
  pastBrands: unknown,
  theme?: unknown,
  details?: unknown,
): KitProfile {
  return {
    intro: normalizeIntro(intro),
    past_brands: normalizePastBrands(pastBrands),
    theme: normalizeTheme(theme),
    details: normalizeKitDetails(details),
  };
}

export function shouldShowPublicIntro(intro: string | null | undefined): boolean {
  return !pitchKitIntroIsEmpty(intro);
}

export function shouldShowPastBrands(brands: readonly PastBrand[] | null | undefined): boolean {
  return (brands?.length ?? 0) > 0;
}

export function movePastBrand(
  brands: readonly PastBrand[],
  id: string,
  direction: -1 | 1,
): PastBrand[] {
  const index = brands.findIndex((brand) => brand.id === id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= brands.length) {
    return [...brands];
  }
  const next = [...brands];
  const [item] = next.splice(index, 1);
  next.splice(nextIndex, 0, item!);
  return next;
}

export function reorderPastBrand(
  brands: readonly PastBrand[],
  sourceId: string,
  targetId: string,
): PastBrand[] {
  if (sourceId === targetId) {
    return [...brands];
  }
  const from = brands.findIndex((brand) => brand.id === sourceId);
  const to = brands.findIndex((brand) => brand.id === targetId);
  if (from < 0 || to < 0) {
    return [...brands];
  }
  const next = [...brands];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

export function pastBrandIdFromName(name: string, usedIds: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "brand";
  if (!usedIds.includes(base)) {
    return base;
  }
  let suffix = 2;
  while (usedIds.includes(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export type KitProfileBodyError = "invalid_body" | "intro_too_long" | "brands_too_many" | "invalid_email" | "invalid_place";

/**
 * An owner save: only the fields present in the request. A field that is
 * missing keeps its stored value (an older client that sends only
 * `{ intro, past_brands }` must not erase theme or details); `details` merges
 * field by field the same way.
 */
export type KitProfilePatch = {
  intro?: string | null;
  past_brands?: PastBrand[];
  theme?: PitchKitTheme;
  details?: Partial<KitDetails>;
};

/** What a client sends: like KitProfilePatch, but a place goes as ids (the server resolves names). */
export type KitDetailsSavePatch = Partial<Omit<KitDetails, "place">> & { place?: KitPlaceSelection | null };
export type KitProfileSavePatch = Omit<KitProfilePatch, "details"> & { details?: KitDetailsSavePatch };

export type ParseKitProfileBody =
  | {
      ok: true;
      profile: KitProfilePatch;
      /**
       * `details.place` as sent: undefined = not sent (keep the stored place), null = cleared, else ids
       * the route resolves against the place tables before saving (`profile.details.place` is set then).
       */
      place?: KitPlaceSelection | null;
    }
  | { ok: false; error: KitProfileBodyError };

/** Stored profile + patch → the profile to write. */
export function applyKitProfilePatch(stored: KitProfile, patch: KitProfilePatch): KitProfile {
  return {
    intro: patch.intro !== undefined ? normalizeIntro(patch.intro) : stored.intro,
    past_brands: patch.past_brands !== undefined ? normalizePastBrands(patch.past_brands) : stored.past_brands,
    theme: patch.theme !== undefined ? normalizeTheme(patch.theme) : stored.theme,
    details:
      patch.details !== undefined
        ? normalizeKitDetails({ ...stored.details, ...definedOnly(patch.details) })
        : stored.details,
  };
}

function definedOnly<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Owner POST body. Reject over-limit instead of silently clipping. */
export function parseKitProfileBody(body: unknown): ParseKitProfileBody {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "invalid_body" };
  }
  const row = body as { intro?: unknown; past_brands?: unknown; theme?: unknown; details?: unknown };
  if (row.details != null) {
    if (typeof row.details !== "object" || Array.isArray(row.details)) {
      return { ok: false, error: "invalid_body" };
    }
    const d = row.details as Partial<Record<keyof KitDetails, unknown>>;
    for (const key of ["contact_email", "city", "reply_note"] as const) {
      if (d[key] != null && typeof d[key] !== "string") return { ok: false, error: "invalid_body" };
    }
    if (d.topics != null && (!Array.isArray(d.topics) || d.topics.some((t) => typeof t !== "string"))) {
      return { ok: false, error: "invalid_body" };
    }
    if (typeof d.contact_email === "string" && d.contact_email.trim() !== "" && !normalizeContactEmail(d.contact_email)) {
      return { ok: false, error: "invalid_email" };
    }
    if ("place" in d && !parseKitPlaceSelection(d.place).ok) return { ok: false, error: "invalid_place" };
  }
  if (row.intro != null && typeof row.intro !== "string") {
    return { ok: false, error: "invalid_body" };
  }
  if (typeof row.intro === "string" && row.intro.length > PITCHKIT_INTRO_HARD_LIMIT) {
    return { ok: false, error: "intro_too_long" };
  }
  if (row.theme != null && !isPitchKitTheme(row.theme)) {
    return { ok: false, error: "invalid_body" };
  }
  if (row.past_brands != null && !Array.isArray(row.past_brands)) {
    return { ok: false, error: "invalid_body" };
  }
  if (Array.isArray(row.past_brands) && row.past_brands.length > PITCHKIT_BRANDS_MAX) {
    return { ok: false, error: "brands_too_many" };
  }
  if (Array.isArray(row.past_brands)) {
    for (const item of row.past_brands) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { ok: false, error: "invalid_body" };
      }
      const brand = item as {
        id?: unknown;
        name?: unknown;
        logo_key?: unknown;
        result_label?: unknown;
      };
      if (typeof brand.id !== "string" || brand.id.trim().length === 0) {
        return { ok: false, error: "invalid_body" };
      }
      if (typeof brand.name !== "string") {
        return { ok: false, error: "invalid_body" };
      }
      if (brand.name.trim().length === 0) {
        return { ok: false, error: "invalid_body" };
      }
      if (brand.name.length > PITCHKIT_BRAND_NAME_MAX) {
        return { ok: false, error: "invalid_body" };
      }
      if (brand.logo_key != null && typeof brand.logo_key !== "string") {
        return { ok: false, error: "invalid_body" };
      }
      if (brand.result_label != null && typeof brand.result_label !== "string") {
        return { ok: false, error: "invalid_body" };
      }
    }
  }
  const profile: KitProfilePatch = {};
  if ("intro" in row) profile.intro = normalizeIntro(row.intro);
  if ("past_brands" in row) profile.past_brands = normalizePastBrands(row.past_brands ?? []);
  if (row.theme != null) profile.theme = normalizeTheme(row.theme);
  if (row.details != null) {
    const d = row.details as Partial<Record<keyof KitDetails, unknown>>;
    const details: Partial<KitDetails> = {};
    if ("contact_email" in d) details.contact_email = normalizeContactEmail(d.contact_email);
    if ("topics" in d) details.topics = normalizeTopics(d.topics);
    if ("city" in d) details.city = normalizeKitDetails({ city: d.city }).city;
    if ("reply_note" in d) details.reply_note = normalizeKitDetails({ reply_note: d.reply_note }).reply_note;
    profile.details = details;
    if ("place" in d) {
      const parsed = parseKitPlaceSelection(d.place);
      const place = parsed.ok ? parsed.selection : null;
      if (place == null) details.place = null;
      return { ok: true, profile, place };
    }
  }
  return { ok: true, profile };
}

export type KitProfileError =
  | "unauthenticated"
  | "invalid_body"
  | "intro_too_long"
  | "brands_too_many"
  | "invalid_email"
  | "invalid_place"
  | "place_unavailable"
  | "persist_failed";

export const KIT_PROFILE_STATUS: Record<KitProfileError, number> = {
  unauthenticated: 401,
  invalid_body: 400,
  intro_too_long: 400,
  brands_too_many: 400,
  invalid_email: 400,
  invalid_place: 400,
  place_unavailable: 503,
  persist_failed: 500,
};

export function kitProfileErrorMessage(code: KitProfileError): string {
  switch (code) {
    case "unauthenticated":
      return "Sign in to edit your Pitchkit.";
    case "invalid_body":
      return "That kit profile could not be saved.";
    case "intro_too_long":
      return "Intro must be 280 characters or fewer.";
    case "brands_too_many":
      return "Past brands are limited to 8.";
    case "invalid_email":
      return "Enter a contact email like name@example.com.";
    case "invalid_place":
      return "That location could not be found. Pick it from the lists again.";
    case "place_unavailable":
      return "Location can’t be saved right now. Try again.";
    case "persist_failed":
      return "Kit profile could not be saved.";
  }
}

export function profileFromSnapshot(snapshot: {
  intro?: string | null;
  past_brands?: PastBrand[];
  theme?: PitchKitTheme;
  details?: KitDetails;
} | null | undefined): KitProfile {
  if (!snapshot) {
    return { ...EMPTY_KIT_PROFILE };
  }
  return {
    intro: normalizeIntro(snapshot.intro),
    past_brands: normalizePastBrands(snapshot.past_brands),
    theme: normalizeTheme(snapshot.theme),
    details: normalizeKitDetails(snapshot.details),
  };
}

export function withKitProfile<T extends object>(
  snapshot: T,
  profile: KitProfile,
): T & KitProfile {
  return {
    ...snapshot,
    intro: profile.intro,
    past_brands: profile.past_brands,
    theme: profile.theme,
    details: profile.details,
  };
}
