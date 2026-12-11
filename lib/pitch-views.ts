/**
 * What the creator sees about a pitch link (V1-PLAN-2026-12 §8, Pitches tab):
 * one row per brand, e.g. "Opened 3 times · last Tue 14:02 · US · desktop ·
 * looked at Rates and Audience". Only counted visits (bots and filtered rows
 * never show).
 */

import type { PitchQuote } from "./pitch-quote";
import { kitPath } from "./kit";
import type { Pitch, PitchViewRow } from "./pitches";

/** Kit sections a pitch page reports (`data-pitch-section`), in the order the owner reads them. Rates lands with rate cards. */
export const PITCH_SECTIONS = ["Rates", "Audience", "Reach", "Stats", "Posts", "Brands", "Contact"] as const;
export type PitchSection = (typeof PITCH_SECTIONS)[number];

export function isPitchSection(value: unknown): value is PitchSection {
  return typeof value === "string" && (PITCH_SECTIONS as readonly string[]).includes(value);
}

export type PitchVisit = {
  started_at: string;
  last_seen_at: string;
  dwell_ms: number;
  sections: string[];
  country: string | null;
  device: string | null;
  referrer_host: string | null;
};

export type PitchSummary = {
  id: string;
  brand_name: string;
  slug: string;
  path: string;
  note: string | null;
  valid_until: string | null;
  created_at: string;
  archived_at: string | null;
  /** Prices for this brand; null → the kit's rates. */
  quote: PitchQuote | null;
  opens: number;
  last_opened_at: string | null;
  /** Union of sections seen across counted visits, in `PITCH_SECTIONS` order. */
  sections: PitchSection[];
  /** Plain-language row; times in UTC (the client may re-render in local time). */
  line: string;
  /** Counted visits, newest first (tap a row to see each). */
  visits: PitchVisit[];
};

/**
 * `Tue 14:02` within the last 6 days, else `Dec 3`. `timeZone` defaults to
 * UTC on the server; the owner page re-renders in the browser's zone.
 */
export function formatLastOpened(at: string, now: Date, timeZone: string | undefined = "UTC"): string {
  const d = new Date(at);
  const ageDays = (now.getTime() - d.getTime()) / 86_400_000;
  if (ageDays < 6) {
    const parts = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${get("weekday")} ${get("hour")}:${get("minute")}`;
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });
}

function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function pitchLine(
  opens: number,
  last: PitchVisit | null,
  sections: readonly string[],
  now: Date,
  timeZone: string | undefined = "UTC",
): string {
  if (opens === 0 || !last) return "Not opened yet";
  const parts = [opens === 1 ? "Opened once" : `Opened ${opens} times`, `last ${formatLastOpened(last.started_at, now, timeZone)}`];
  if (last.country) parts.push(last.country);
  if (last.device) parts.push(last.device);
  if (sections.length > 0) parts.push(`looked at ${listJoin(sections)}`);
  return parts.join(" · ");
}

export function summarizePitches(
  handle: string,
  pitches: readonly Pitch[],
  views: readonly PitchViewRow[],
  now: Date = new Date(),
): PitchSummary[] {
  return pitches.map((pitch) => {
    const visits = views
      .filter((v) => v.pitch_id === pitch.id && v.counted)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .map(({ started_at, last_seen_at, dwell_ms, sections, country, device, referrer_host }) => ({
        started_at, last_seen_at, dwell_ms, sections: [...sections], country, device, referrer_host,
      }));
    const seen = new Set(visits.flatMap((v) => v.sections));
    const sections = PITCH_SECTIONS.filter((s) => seen.has(s));
    const last = visits[0] ?? null;
    return {
      id: pitch.id,
      brand_name: pitch.brand_name,
      slug: pitch.slug,
      path: `${kitPath(handle)}/${pitch.slug}`,
      note: pitch.note,
      valid_until: pitch.valid_until,
      created_at: pitch.created_at,
      archived_at: pitch.archived_at,
      quote: pitch.quote,
      opens: visits.length,
      last_opened_at: last?.started_at ?? null,
      sections,
      line: pitchLine(visits.length, last, sections, now),
      visits,
    };
  });
}
