import { guardedPercent } from "./percent";
import { engagementRate, typicalFromPosts } from "./engagement";
import type { Media } from "./schema";
import { kindWord } from "./shell-today";

const DAY_MS = 86_400_000;

export type BriefingPost = Pick<
  Media,
  | "id"
  | "posted_at"
  | "media_type"
  | "product_type"
  | "caption"
  | "reach"
  | "saves"
  | "shares"
  | "like_count"
  | "comments_count"
  | "r2_key"
  | "permalink"
>;

/** Posts in the `days` window ending at `now` (`back` = 1: the same-length window before it). */
export function postsInWindow<T extends Pick<Media, "posted_at">>(posts: readonly T[], days: number, now: Date, back = 0): T[] {
  const end = now.getTime() - back * days * DAY_MS;
  const start = end - days * DAY_MS;
  return posts.filter((p) => {
    const t = Date.parse(p.posted_at);
    return t > start && t <= end;
  });
}

/** One line of caption, cut at `max` characters with an ellipsis; null when there is no text. */
export function cutCaption(caption: string | null, max = 40): string | null {
  const text = (caption ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** "Reel", "Carousel", "Post" (tiles and the best-day caption). */
export function postKindLabel(post: Pick<Media, "media_type" | "product_type">): string {
  const word = kindWord(post);
  return word[0]!.toUpperCase() + word.slice(1);
}

/** How many times typical, one decimal ("3.1"); null without a typical or a value. */
export function timesTypical(value: number | null, typical: number | null): string | null {
  if (value == null || typical == null || typical <= 0) return null;
  return (Math.round((value / typical) * 10) / 10).toString();
}

/**
 * Briefing row 1: the post that explains a rise. Only when reach is up and the range's top post
 * reached 2× typical or more (and has a caption to quote).
 */
export function jumpDriver(
  postsInRange: readonly BriefingPost[],
  typicalReach: number | null,
  reachChangePercent: number | null,
): { kind: string; caption: string } | null {
  if (reachChangePercent == null || reachChangePercent <= 0 || typicalReach == null || typicalReach <= 0) return null;
  const top = [...postsInRange].filter((p) => p.reach != null).sort((a, b) => b.reach! - a.reach!)[0];
  if (!top || top.reach! < 2 * typicalReach) return null;
  const caption = cutCaption(top.caption);
  return caption ? { kind: kindWord(top), caption } : null;
}

/** Same floor as reach (lib/percent.ts): no percent when the earlier value is under PERCENT_MIN_BASE. */
export function percentChange(now: number | null, before: number | null): number | null {
  return guardedPercent(now, before);
}

export function signedPercent(n: number): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}%`;
}

/** Engagement rate change in percentage points, one decimal ("−0.4 pts"). Rates are fractions. */
export function signedPoints(now: number | null, before: number | null): string | null {
  if (now == null || before == null) return null;
  const pts = Math.round((now - before) * 1000) / 10;
  return `${pts > 0 ? "+" : pts < 0 ? "−" : ""}${Math.abs(pts)} pts`;
}

/** Typical reach and Engagement rate for a window of posts, and the window before it. */
export function windowStats(posts: readonly BriefingPost[], days: number, now: Date) {
  const current = postsInWindow(posts, days, now);
  const previous = postsInWindow(posts, days, now, 1);
  return {
    typicalReach: typicalFromPosts(current).typicalReach,
    previousTypicalReach: previous.length > 0 ? typicalFromPosts(previous).typicalReach : null,
    engagementRate: engagementRate(current),
    previousEngagementRate: previous.length > 0 ? engagementRate(previous) : null,
    postCount: current.filter((p) => p.reach != null && p.reach > 0).length,
  };
}

export type PostSort = "reach" | "saves" | "shares";

/** Briefing row 9: the top five posts in the range by the sort (posts without that number drop out). */
export function topPosts<T extends BriefingPost>(postsInRange: readonly T[], sort: PostSort, limit = 5): T[] {
  return postsInRange
    .filter((p) => p[sort] != null)
    .sort((a, b) => b[sort]! - a[sort]!)
    .slice(0, limit);
}

/** Row 8's line: "Half your audience is 25–34." when the largest band is 45–55%, else its share. */
export function largestAgeBand(age: readonly { label: string; percent: number }[]): { band: string; percent: number; half: boolean } | null {
  const top = [...age].sort((a, b) => b.percent - a.percent)[0];
  if (!top) return null;
  const percent = Math.round(top.percent);
  return { band: top.label.replace("-", "–"), percent, half: percent >= 45 && percent <= 55 };
}
