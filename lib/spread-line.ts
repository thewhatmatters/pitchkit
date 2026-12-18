/**
 * The shares line under the Insights sentence (Product Designer's "Spread line", settled against the
 * Instagram API 2026-12-17). Two separate facts, never cause and effect:
 *  1. "Your last post was shared N times." — media Insights `shares` of the newest post that has a
 *     shares number (a post with no number is skipped, never read as 0; zero shares → no clause).
 *  2. "In the last 28 days, 71% of the people your posts reached don’t follow you." — account reach by
 *     `follow_type` over Instagram's 28 days (stored as `reach_follow_type`). Under 100 followers
 *     Under the small-base floor (`followTypeSmallBase`) there is no clause: a share of a handful of
 *     accounts says more than the numbers do. A stored split that has stopped refreshing is not
 *     "the last 28 days" any more, so a stale one is left out too.
 * Neither → no line.
 */

import { spreadNonFollowers, spreadShares } from "./copy";
import { formatCount } from "./engagement";
import { PERCENT_MIN_BASE } from "./percent";
import { isReachFollowType, type ReachFollowType } from "./reach-follow-type";

/** A stored split counts as "the last 28 days" while its last day is at most this many days old. */
export const FOLLOW_TYPE_FRESH_DAYS = 3;

/** The stored follow-type split when it still covers the last 28 days; else null. */
export function freshReachFollowType(value: unknown, now: Date): ReachFollowType | null {
  if (!isReachFollowType(value)) return null;
  if (!(value.follower + value.non_follower > 0)) return null;
  const until = Date.parse(`${value.until}T00:00:00Z`);
  if (!Number.isFinite(until)) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return today - until <= FOLLOW_TYPE_FRESH_DAYS * 86_400_000 ? value : null;
}

/**
 * Small base: a split of fewer accounts than the floor Insights uses for percent changes
 * (`PERCENT_MIN_BASE`, 30) is too few for a share ("2 of every 3" from 5 and 3 says more than the
 * numbers do). Then the shares line drops its ratio sentence and the Who saw card shows the two counts
 * alone. At or above the floor nothing changes.
 */
export function followTypeSmallBase(split: ReachFollowType): boolean {
  return split.follower + split.non_follower < PERCENT_MIN_BASE;
}

/** What the Who saw card shows: the share with both counts, the counts alone (small base), or nothing. */
export type WhoSawView =
  | { kind: "share"; percent: number; notFollowing: number; followers: number }
  | { kind: "counts"; notFollowing: number; followers: number };

export function whoSawView(split: ReachFollowType | null): WhoSawView | null {
  if (!split || !(split.follower + split.non_follower > 0)) return null;
  if (followTypeSmallBase(split)) return { kind: "counts", notFollowing: split.non_follower, followers: split.follower };
  return { kind: "share", percent: nonFollowerPercent(split), notFollowing: split.non_follower, followers: split.follower };
}

/** Instagram's own share of accounts reached that don't follow (0–100). */
export function nonFollowerShare(split: ReachFollowType): number {
  return (split.non_follower / (split.follower + split.non_follower)) * 100;
}

/** The one rounded non-follower percent the card and the line both print. */
export function nonFollowerPercent(split: ReachFollowType): number {
  return Math.round(nonFollowerShare(split));
}

type SharesPost = { posted_at: string; shares: number | null };

/** The newest post with a shares number (Stories are never in our media). */
export function lastPostWithShares<T extends SharesPost>(posts: readonly T[]): T | null {
  let newest: T | null = null;
  for (const p of posts) {
    if (typeof p.shares !== "number" || !Number.isFinite(p.shares) || p.shares < 0) continue;
    if (!newest || p.posted_at > newest.posted_at) newest = p;
  }
  return newest;
}

export function spreadLine(input: {
  posts: readonly SharesPost[];
  reachFollowType: unknown;
  now: Date;
}): string | null {
  const post = lastPostWithShares(input.posts);
  const shares = post && post.shares! > 0 ? spreadShares(post.shares!, formatCount(post.shares!)) : null;
  const split = freshReachFollowType(input.reachFollowType, input.now);
  const reach = split && !followTypeSmallBase(split) ? spreadNonFollowers(nonFollowerPercent(split)) : null;
  const parts = [shares, reach].filter((p): p is string => p != null);
  return parts.length > 0 ? parts.join(" ") : null;
}
