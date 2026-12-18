import { statOfAccountsReachedLast, statOfAccountsReachedNewest } from "./copy";
import { utcMonthYear } from "./date-format";
import { guardedPercent } from "./percent";
import { TYPICAL_MIN_POSTS, engagementRate, median, typicalFromPosts } from "./engagement";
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
  // Count and cut by grapheme (what a reader sees as one character), never inside an emoji, a flag
  // or a skin-tone sequence; Array.from (code points) where Intl.Segmenter is missing.
  const chars =
    typeof Intl !== "undefined" && "Segmenter" in Intl
      ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment)
      : Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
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
 * "Clearly drove it" (the sentence's rest names a post only when all hold):
 * - reach is up by at least `minChangePercent` (the guarded percent the lead and the tile show);
 * - the range has at least `minPosts` posts with Insights reach (one or two posts have no "typical");
 * - the top post's reach is at least `timesOthersMedian` × the median reach of the other posts;
 * - and at least `timesRunnerUp` × the runner-up's, so it is one post, not two that did well.
 * Post reach is lifetime unique accounts per post; it is never added to or compared with daily reach.
 */
export const DRIVER_RULE = { minChangePercent: 10, minPosts: 3, timesOthersMedian: 2, timesRunnerUp: 1.5 } as const;

export function jumpDriver(
  postsInRange: readonly BriefingPost[],
  reachChangePercent: number | null,
): { kind: string; caption: string | null; id: string } | null {
  if (reachChangePercent == null || reachChangePercent < DRIVER_RULE.minChangePercent) return null;
  const ranked = [...postsInRange].filter((p) => p.reach != null).sort((a, b) => b.reach! - a.reach!);
  if (ranked.length < DRIVER_RULE.minPosts) return null;
  const [top, runnerUp] = ranked as [BriefingPost, BriefingPost];
  const othersMedian = median(ranked.slice(1).map((p) => p.reach!));
  if (othersMedian == null || top.reach! <= 0) return null;
  if (top.reach! < DRIVER_RULE.timesOthersMedian * othersMedian) return null;
  if (top.reach! < DRIVER_RULE.timesRunnerUp * runnerUp.reach!) return null;
  return { kind: kindWord(top), caption: cutCaption(top.caption), id: top.id };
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

/**
 * Shares for every 1,000 people the post reached (both lifetime media Insights of the same post),
 * unrounded (the words round it); null without shares or reach (never estimated).
 */
export function sharesPerThousandReached(post: { shares: number | null; reach: number | null }): number | null {
  if (post.shares == null || post.reach == null || !(post.reach > 0)) return null;
  return (post.shares / post.reach) * 1000;
}

/** Poster row small-base floors (Product Designer, as-built rules 2026-12-18); the typical floor is shared. */
export { TYPICAL_MIN_POSTS };
export const SHARES_RATE_MIN_REACH = 1000;

/** A typical figure and how many posts it is the median of. */
export type TypicalBasis = { value: number | null; posts: number };

export type PostTileDetail = { kind: "times"; times: string } | { kind: "shares"; ratio: number };

/**
 * The small line under a poster tile's number, or null for the number alone. Shares: per 1,000 reached,
 * only on a post that reached 1,000 accounts or more. Reach and saves: "N× typical", only when typical
 * is the median of five posts or more.
 */
export function postTileDetail(
  post: { reach: number | null; saves: number | null; shares: number | null },
  sort: PostSort,
  typical: TypicalBasis,
): PostTileDetail | null {
  if (sort === "shares") {
    if (post.reach == null || post.reach < SHARES_RATE_MIN_REACH) return null;
    const ratio = sharesPerThousandReached(post);
    return ratio != null ? { kind: "shares", ratio } : null;
  }
  if (typical.posts < TYPICAL_MIN_POSTS) return null;
  const times = timesTypical(post[sort], typical.value);
  return times != null ? { kind: "times", times } : null;
}

/** Row 8's line: "Half your audience is 25–34." when the largest band is 45–55%, else its share. */
export function largestAgeBand(age: readonly { label: string; percent: number }[]): { band: string; percent: number; half: boolean } | null {
  const top = [...age].sort((a, b) => b.percent - a.percent)[0];
  if (!top) return null;
  const percent = Math.round(top.percent);
  return { band: top.label.replace("-", "–"), percent, half: percent >= 45 && percent <= 55 };
}

/** "median of your last N posts" needs the newest post among them to be this recent. */
export const TYPICAL_RECENT_DAYS = 90;

export type TypicalBasisLabel = { kind: "last"; posts: number } | { kind: "newest"; posts: number; newest: string };

/**
 * How the Typical reach tile names the posts behind the kit's typical (`basis`: the kit's posts with
 * Insights reach). "your last N" only when they are the N newest posts (by date, among `all`, the posts
 * the kit picks from) and the newest is from the last 90 days; otherwise "N posts, newest <month year>".
 */
export function typicalBasisLabel(
  basis: readonly Pick<Media, "id" | "posted_at">[],
  all: readonly Pick<Media, "id" | "posted_at">[],
  now: Date,
): TypicalBasisLabel | null {
  if (basis.length === 0) return null;
  const time = (p: Pick<Media, "posted_at">) => Date.parse(p.posted_at);
  const newestN = new Set([...all].sort((a, b) => time(b) - time(a)).slice(0, basis.length).map((p) => p.id));
  const newest = basis.reduce((a, b) => (time(b) > time(a) ? b : a));
  const age = now.getTime() - time(newest);
  const recent = Number.isFinite(age) && age < TYPICAL_RECENT_DAYS * DAY_MS;
  return basis.every((p) => newestN.has(p.id)) && recent
    ? { kind: "last", posts: basis.length }
    : { kind: "newest", posts: basis.length, newest: newest.posted_at };
}

/**
 * The Engagement rate tile on the kit's posts (the range has none with Insights), named by Typical
 * reach's rule: "last N posts" only when they are the newest N and the newest is from the last 90 days.
 */
export function engagementBasisLine(basis: TypicalBasisLabel): string {
  return basis.kind === "last"
    ? statOfAccountsReachedLast(basis.posts)
    : statOfAccountsReachedNewest(basis.posts, utcMonthYear(basis.newest));
}
