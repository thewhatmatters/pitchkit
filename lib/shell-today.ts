/**
 * Shell C "Today" tab as pure functions: the sentence, the Do next rows and
 * the four numbers, from stored numbers only (no invented trends: a change
 * shows only when both windows are complete).
 */

import {
  TODAY_INTRO_ACTION,
  TODAY_INTRO_BODY,
  TODAY_INTRO_TITLE,
  TODAY_LOOK_ACTION,
  TODAY_LOOK_BODY,
  TODAY_LOOK_TITLE,
  TODAY_QUIET_SENTENCE,
  TODAY_RATES_ACTION,
  TODAY_RATES_TITLE,
  TODAY_READING_SENTENCE,
  TODAY_SEND_BODY,
  TODAY_SEND_TITLE,
  TODAY_SEND_TITLE_FIRST,
  SHELL_COPY_LINK,
  todayFirstPartialSentence,
  todayFirstSentence,
  todayHotPostSentence,
  todayRatesBody,
  todayReachSentence,
  insightsPartialSentence,
} from "./copy";
import { zonedWeekday } from "./date-format";
import { formatCount, hasInsightsReach } from "./engagement";
import { compactCount } from "./kit-layout";
import type { Media } from "./schema";

export type TodayVariant = "reading" | "first" | "returning";
export type DoNextAction = "intro" | "copy" | "rates" | "look";
export type DoNextRow = { id: DoNextAction; title: string; body: string; action: string };
export type TodayNumber = {
  label: string;
  value: string | null;
  context: string | null;
  /** An info button after the context line (same pattern as Engagement rate). */
  info?: "engagement" | "dailyReach";
};

const DAY_MS = 86_400_000;
/** "First run" for the first week after connecting. */
export const FIRST_RUN_DAYS = 7;

export function todayVariant(input: { gridReady: boolean; connectedAt: string | null; now: Date }): TodayVariant {
  if (!input.gridReady) return "reading";
  const at = input.connectedAt ? Date.parse(input.connectedAt) : Number.NaN;
  return Number.isFinite(at) && input.now.getTime() - at < FIRST_RUN_DAYS * DAY_MS ? "first" : "returning";
}

export function signed(n: number): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatCount(Math.abs(n))}`;
}

export function kindWord(post: Pick<Media, "media_type" | "product_type">): string {
  if (post.product_type === "REELS" || post.media_type === "VIDEO") return "Reel";
  if (post.media_type === "CAROUSEL") return "carousel";
  return "post";
}

function timesWord(ratio: number): string {
  const whole = Math.floor(ratio);
  return whole === 2 ? "twice" : `${whole} times`;
}

/** This week's post at 2× typical reach or more (the best one), or null. */
export function hotPost<T extends Pick<Media, "posted_at" | "reach" | "media_type" | "product_type">>(
  posts: readonly T[],
  typicalReach: number | null,
  now: Date,
): { post: T; ratio: number } | null {
  if (typicalReach == null || typicalReach <= 0) return null;
  let best: { post: T; ratio: number } | null = null;
  for (const post of posts) {
    const age = now.getTime() - Date.parse(post.posted_at);
    if (!(age >= 0 && age < 7 * DAY_MS) || !hasInsightsReach(post) || post.reach == null) continue;
    const ratio = post.reach / typicalReach;
    if (ratio >= 2 && (best == null || ratio > best.ratio)) best = { post, ratio };
  }
  return best;
}

export function todaySentence(input: {
  variant: TodayVariant;
  firstName: string;
  posts: readonly Pick<Media, "posted_at" | "reach" | "media_type" | "product_type">[];
  typicalReach: number | null;
  reach30: number | null;
  reach7: number | null;
  /** The 7-day reach is a partial total: its dates (formatted) and gap count (the Insights headline's words). */
  reach7Partial?: { start: string; end: string; missing: number } | null;
  /** The same for the 30-day reach (the first-visit sentence). */
  reach30Partial?: { start: string; end: string; missing: number } | null;
  now: Date;
  /** The owner's zone after hydration (undefined = UTC, the server render). */
  timeZone?: string;
}): string {
  if (input.variant === "reading") return TODAY_READING_SENTENCE;
  if (input.variant === "first") {
    const p = input.reach30Partial;
    if (input.reach30 != null && p) {
      return todayFirstPartialSentence(input.firstName, formatCount(input.reach30), p.start, p.end, p.missing);
    }
    return todayFirstSentence(input.firstName, input.reach30 != null ? formatCount(input.reach30) : null);
  }
  const hot = hotPost(input.posts, input.typicalReach, input.now);
  if (hot) {
    const weekday = zonedWeekday(hot.post.posted_at, input.timeZone);
    return todayHotPostSentence(weekday, kindWord(hot.post), timesWord(hot.ratio));
  }
  if (input.reach7 != null && input.reach7Partial) {
    const p = input.reach7Partial;
    return insightsPartialSentence(formatCount(input.reach7), p.start, p.end, p.missing);
  }
  if (input.reach7 != null) return todayReachSentence(formatCount(input.reach7), 7);
  return TODAY_QUIET_SENTENCE;
}

export function doNextRows(input: {
  variant: TodayVariant;
  hasIntro: boolean;
  hasRates: boolean;
  typicalReach: number | null;
}): DoNextRow[] {
  const rows: DoNextRow[] = [];
  if (!input.hasIntro) rows.push({ id: "intro", title: TODAY_INTRO_TITLE, body: TODAY_INTRO_BODY, action: TODAY_INTRO_ACTION });
  if (input.variant === "reading") {
    rows.push({ id: "look", title: TODAY_LOOK_TITLE, body: TODAY_LOOK_BODY, action: TODAY_LOOK_ACTION });
    return rows;
  }
  rows.push({
    id: "copy",
    title: input.variant === "first" ? TODAY_SEND_TITLE_FIRST : TODAY_SEND_TITLE,
    body: TODAY_SEND_BODY,
    action: SHELL_COPY_LINK,
  });
  if (!input.hasRates) {
    rows.push({
      id: "rates",
      title: TODAY_RATES_TITLE,
      body: todayRatesBody(input.typicalReach != null ? compactCount(input.typicalReach) : null),
      action: TODAY_RATES_ACTION,
    });
  }
  return rows;
}



/** Rail kit card sentence: "A typical post reaches 11.2K people, and 71% of them don’t follow yet." */
export function railSentence(input: { typicalReach: number | null; nonFollowerReachPercent: number | null; followers: number }): string {
  if (input.typicalReach == null || input.typicalReach <= 0) {
    return `${compactCount(input.followers)} followers on Instagram.`;
  }
  const share = input.nonFollowerReachPercent;
  const tail = share != null && Number.isFinite(share) && share > 0 ? `, and ${Math.round(share)}% of them don’t follow yet` : "";
  return `A typical post reaches ${compactCount(input.typicalReach)} people${tail}.`;
}
