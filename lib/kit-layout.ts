/**
 * Public kit profile layout (Product Designer's profile mockup, V1-PLAN-2026-12 §3
 * "Public kit layout"): the reach sentence, audience bars, follower history points
 * and the optional creator-set extras (rates, contact, topics, city).
 * Client-safe: no SQL or KV imports. Only stored numbers: every clause, section
 * and line is omitted when its source is missing.
 */

import { kitLocationLine } from "./places-label";
import { visibleAudienceMix, type RankedShare } from "./audience";
import type { KitAudience } from "./kit";
import type { KitDetails } from "./kit-profile";
import { countLabel, plural } from "./plural";

export type KitPriceLine = {
  name: string;
  detail?: string | null;
  price: string;
};

/** The creator-approved rate card (M3) or a pitch quote. Never a suggested figure. */
export type KitRates = {
  currency: string;
  validUntil: string | null;
  items: KitPriceLine[];
  addOns: KitPriceLine[];
  /** Pitch quote total. */
  total?: string | null;
  note?: string | null;
  /** Bottom bar on phones: "Rates from $150" / "Quote $610". */
  from?: string | null;
  /** True for a pitch's own quote ("Quote for {brand}"); kit rates leave it unset. */
  quote?: boolean;
};

/** Creator-set fields not wired from storage yet (rates M3; contact, topics, city later). */
export type KitExtras = {
  city?: string | null;
  topics?: readonly string[];
  contactEmail?: string | null;
  replyNote?: string | null;
  rates?: KitRates | null;
  /** Percent of reached accounts that don't follow (Insights `follow_type`), when stored. */
  nonFollowerReachPercent?: number | null;
};

export type SentencePart = string | { strong: string };

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function compactCount(value: number): string {
  return compact.format(value);
}

export function firstName(displayName: string | null | undefined, handle: string): string {
  const first = (displayName ?? "").trim().split(/\s+/)[0];
  return first ? first : `@${handle}`;
}

const GENDER_WORDS: Record<string, string> = { F: "women", M: "men" };

function top(rows: readonly RankedShare[] | null | undefined): RankedShare | null {
  return visibleAudienceMix(rows)[0] ?? null;
}

function pct(value: number): string {
  return `${Math.round(value)}%`;
}

/** Instagram city labels are "Austin, Texas"; the sentence names the city only. */
function cityName(label: string): string {
  return label.split(",")[0]!.trim();
}

/**
 * The kit's opening sentence, built only from stored numbers.
 * "18.4K people follow Noor on Instagram. A typical post reaches 11.2K people,
 * and 71% of them don't follow yet. Of those followers, 64% are women,
 * 46% are 25–34 and 38% live in Austin."
 */
export function kitSentence(input: {
  name: string;
  followers: number;
  typicalReach: number | null;
  nonFollowerReachPercent?: number | null;
  audience?: Partial<KitAudience> | null;
}): SentencePart[] {
  const parts: SentencePart[] = [
    { strong: countLabel(compactCount(input.followers), input.followers, "person", "people") },
    ` ${plural("follows", "follow", input.followers)} ${input.name} on Instagram.`,
  ];

  if (input.typicalReach != null && input.typicalReach > 0) {
    parts.push(" A typical post reaches ", { strong: countLabel(compactCount(input.typicalReach), input.typicalReach, "person", "people") });
    const share = input.nonFollowerReachPercent;
    if (share != null && Number.isFinite(share) && share > 0) {
      parts.push(", and ", { strong: pct(share) }, " of them don’t follow yet");
    }
    parts.push(".");
  }

  const clauses: SentencePart[][] = [];
  const gender = top(input.audience?.gender);
  if (gender && GENDER_WORDS[gender.label]) {
    clauses.push([{ strong: `${pct(gender.percent)} are ${GENDER_WORDS[gender.label]}` }]);
  }
  const age = top(input.audience?.age);
  if (age) {
    clauses.push([{ strong: `${pct(age.percent)} are ${age.label.replace("-", "–")}` }]);
  }
  const city = top(input.audience?.city);
  if (city) {
    clauses.push([{ strong: `${pct(city.percent)} live in ${cityName(city.label)}` }]);
  }
  if (clauses.length > 0) {
    parts.push(" Of those followers, ");
    clauses.forEach((clause, index) => {
      if (index > 0) parts.push(index === clauses.length - 1 ? " and " : ", ");
      parts.push(...clause);
    });
    parts.push(".");
  }

  return parts;
}

export type AudienceBar = { label: string; value: number; valueLabel: string };

function genderLabel(label: string): string {
  if (label === "F") return "Women";
  if (label === "M") return "Men";
  if (label === "U") return "Not shared";
  return label;
}

/** Ranked bars for one audience mix (top 5). Empty when Graph gave nothing. */
export function audienceBars(
  rows: readonly RankedShare[] | null | undefined,
  kind: keyof KitAudience,
  max = 5,
): AudienceBar[] {
  return visibleAudienceMix(rows)
    .slice(0, kind === "country" ? 3 : max)
    .map((row) => ({
      label: kind === "gender" ? genderLabel(row.label) : kind === "age" ? row.label.replace("-", "–") : row.label,
      value: row.percent,
      valueLabel: pct(row.percent),
    }));
}

export type AudienceSectionKind = "city" | "age" | "country" | "gender";

/** Section order on the kit: cities first, then age, countries, gender. */
export const AUDIENCE_SECTIONS: { kind: AudienceSectionKind; title: string }[] = [
  { kind: "city", title: "Cities" },
  { kind: "age", title: "Age" },
  { kind: "country", title: "Countries" },
  { kind: "gender", title: "Gender" },
];

export type FollowerHistoryMonth = { month: string; followersEnd: number | null; partial: boolean };
export type FollowerHistoryPoint = { date: Date; followers: number };

/** Plan §3: the kit shows a trend once there are two full months. */
export const KIT_HISTORY_MIN_MONTHS = 2;

/**
 * Closed, non-partial months → one point per month close, placed on the 1st of
 * the next month so the axis reads true. Fewer than two → [] (omit the section).
 */
export function followerHistoryPoints(months: readonly FollowerHistoryMonth[]): FollowerHistoryPoint[] {
  const points = months
    .filter((row) => !row.partial && row.followersEnd != null && /^\d{4}-\d{2}/.test(row.month))
    .map((row) => {
      const [y, m] = row.month.split("-").map(Number) as [number, number];
      return { date: new Date(Date.UTC(y, m, 1)), followers: row.followersEnd! };
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return points.length >= KIT_HISTORY_MIN_MONTHS ? points : [];
}

/** `Dec 11, 2026` (UTC). Null for a missing or bad stamp. */
export function formatKitDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Rates card has something to show. */
export function hasRates(rates: KitRates | null | undefined): rates is KitRates {
  return rates != null && rates.items.length > 0;
}

/** Stored kit details, the stored non-follower share and the creator's public rates → layout extras. */
export function kitExtrasFromStored(input: {
  details: KitDetails;
  nonFollowerReachPercent: number | null;
  rates?: KitRates | null;
}): KitExtras {
  return {
    rates: input.rates ?? null,
    contactEmail: input.details.contact_email,
    topics: input.details.topics,
    city: kitLocationLine(input.details),
    replyNote: input.details.reply_note,
    nonFollowerReachPercent: input.nonFollowerReachPercent,
  };
}
