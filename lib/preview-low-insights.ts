import type { ReachFollowType } from "./reach-follow-type";
import { snapshotToday } from "./week-rows";
import type { Media } from "./schema";
import type { AccountDaily } from "./snapshots";

/**
 * `?state=low` (preview builds, the seed demo only): an account like Randy's on 2026-12-14, to check
 * the honest small-number wording. 97 followers (under 100: no daily follower numbers, no audience),
 * six posts all older than a year (Randy's real dates; the two newest have lifetime reach about 91), daily reach 0 to 2 that adds up to 9
 * over the last 30 days and 6 over the 30 before. Display only; nothing is saved.
 *
 * The "Randy check" (2026-12-15): `?state=low` has no stored row for yesterday (Instagram's reporting
 * delay: the morning after a day closes), so every total reads "from … to <the day before>".
 * `?state=low-gap` adds a real gap 12 days back (hatched, counted as missing). `?state=low-complete`
 * stores yesterday too (the complete case). `?state=randy-most` has 20 gap days in the last 30 (the
 * no-total headline at 7 and 30 days). `?state=randy-none` has no stored days at all; `?state=randy-5` and
 * `?state=randy-20` store only the last 5 / 20 days (yesterday still pending).
 */
export const PREVIEW_LOW_FOLLOWERS = 97;
const DAY_MS = 86_400_000;

/** Last 30 settled days add to 9, the 30 before to 6; today is left pending. */
const LAST_30 = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
const PREVIOUS_30 = [0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0];

/** `small` (`randy-small`): the `pending` days with two posts inside the range (see `lowPreviewPosts`). */
export type LowPreviewVariant = "pending" | "gap" | "complete" | "most" | "none" | "h5" | "h20" | "small";

/** `?state=randy` is the Randy fixture (same data as `low`: yesterday not yet reported, today in progress). */
export function lowPreviewVariant(state: string | undefined): LowPreviewVariant | null {
  return state === "low" || state === "randy"
    ? "pending"
    : state === "low-gap" || state === "randy-gap"
      ? "gap"
      : state === "low-complete" || state === "randy-complete"
        ? "complete"
        : state === "randy-most"
          ? "most"
          : state === "randy-none"
            ? "none"
            : state === "randy-5"
              ? "h5"
              : state === "randy-20"
                ? "h20"
                : state === "randy-small"
                  ? "small"
                  : null;
}

/**
 * The Randy fixture's pinned instants (`?at=`), as Randy sees them in America/Chicago: just after the
 * Pacific day closes (02:30 Central), mid-morning, late evening (already the next UTC date), and the
 * US fall-back day. An ISO timestamp works too. Preview builds only.
 */
export const RANDY_VIEWER_TIME_ZONE = "America/Chicago";
export const RANDY_AT_PRESETS: Record<string, string> = {
  early: "2026-12-15T02:30:00-06:00",
  mid: "2026-12-15T10:00:00-06:00",
  late: "2026-12-15T22:30:00-06:00",
  dst: "2026-11-01T10:00:00-06:00",
};

export function previewNow(at: string | undefined): Date | null {
  if (!at) return null;
  const d = new Date(RANDY_AT_PRESETS[at] ?? at);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Randy's real history starts Sep 12, 2026 (Insights part 4): the fixture stores from then on, or the
 * last 60 days when that is longer (the DST preset). Days before the last 60 repeat PREVIOUS_30.
 */
export const PREVIEW_LOW_HISTORY_FROM = "2026-09-12";

export function lowPreviewDaily(now: Date, userId = "demo", variant: LowPreviewVariant = "pending"): AccountDaily[] {
  // Instagram's day (snapshotToday), so the demo's running day reads "Gathering data" at every hour.
  const today = Date.parse(`${snapshotToday(now)}T00:00:00.000Z`);
  const earlier = Math.max(0, Math.round((today - Date.parse(`${PREVIEW_LOW_HISTORY_FROM}T00:00:00.000Z`)) / DAY_MS) - 60);
  const older = Array.from({ length: earlier }, (_, i) => PREVIOUS_30[(PREVIOUS_30.length - earlier % PREVIOUS_30.length + i) % PREVIOUS_30.length]!);
  const values = [...older, ...PREVIOUS_30, ...LAST_30];
  const rows = values.map((reach, i): AccountDaily => {
    const t = today - (values.length - i) * DAY_MS;
    return {
      user_id: userId,
      day: new Date(t).toISOString().slice(0, 10),
      source: "poll",
      fetched_at: new Date(t + DAY_MS).toISOString(),
      followers: null,
      reach,
      views: null,
      accounts_engaged: null,
      total_interactions: null,
      likes: null,
      comments: null,
      saves: null,
      shares: null,
      profile_links_taps: null,
    };
  });
  const yesterday = new Date(today - DAY_MS).toISOString().slice(0, 10);
  const gapDay = new Date(today - 12 * DAY_MS).toISOString().slice(0, 10);
  // `most`: 20 gap days (3 to 22 days back), more than half of 7 and 30 days: the no-total headline.
  const mostFrom = new Date(today - 22 * DAY_MS).toISOString().slice(0, 10);
  const mostTo = new Date(today - 3 * DAY_MS).toISOString().slice(0, 10);
  // `none`: no stored days at all. `h5` / `h20`: only the last 5 / 20 days are stored (history shorter than the range).
  if (variant === "none") return [];
  const historyFrom =
    variant === "h5" || variant === "h20" ? new Date(today - (variant === "h5" ? 5 : 20) * DAY_MS).toISOString().slice(0, 10) : "";
  return rows
    .filter((row) => row.day >= historyFrom)
    .filter((row) => variant === "complete" || row.day !== yesterday)
    .map((row) =>
      (variant === "gap" && row.day === gapDay) || (variant === "most" && row.day >= mostFrom && row.day <= mostTo)
        ? { ...row, reach: null }
        : row,
    );
}

/**
 * Randy's real post dates (read from his public kit 2026-12-18): nothing in the last year, newest
 * April 2024. Only the two newest have Insights reach (older posts answer Insights 400, pre-Professional),
 * so Typical reach is the median of 2 posts (92 and 90 → 91).
 */
export const RANDY_POST_DATES = [
  "2024-04-28T16:00:00.000Z",
  "2022-12-17T16:00:00.000Z",
  "2019-07-27T16:00:00.000Z",
  "2018-10-09T16:00:00.000Z",
  "2018-10-08T16:00:00.000Z",
  "2017-06-27T16:00:00.000Z",
] as const;

/**
 * The Randy-like posts. `real` (every `randy*` state but `randy-small`): six seed posts at Randy's real
 * dates, the two newest with lifetime reach 92 and 90, 3 saves and 1 share; the rest without Insights.
 * `in-range` (`randy-small`): two posts 45 and 70 days old with the same numbers, so the poster row's
 * small-base view (two tiles, numbers alone) stays covered. Refreshed 5 hours ago.
 */
export function lowPreviewPosts(posts: readonly Media[], now: Date, shape: "real" | "in-range" = "real"): Media[] {
  const fetched_at = new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString();
  if (shape === "in-range") {
    return posts.slice(0, 2).map((post, i) => ({
      ...post,
      fetched_at,
      posted_at: new Date(now.getTime() - (i === 0 ? 45 : 70) * DAY_MS).toISOString(),
      reach: i === 0 ? 92 : 90,
      saves: 3,
      shares: 1,
      like_count: 18 + i * 2,
      comments_count: 2,
      hidden_from_kit_at: null,
    }));
  }
  return posts.slice(0, RANDY_POST_DATES.length).map((post, i) => {
    const insights = i < 2;
    return {
      ...post,
      fetched_at,
      posted_at: RANDY_POST_DATES[i]!,
      reach: insights ? (i === 0 ? 92 : 90) : null,
      saves: insights ? 3 : null,
      shares: insights ? 1 : null,
      insights_fetched_at: insights ? fetched_at : null,
      like_count: 18 + i * 2,
      comments_count: 2,
      hidden_from_kit_at: null,
    };
  });
}

/**
 * The Randy-like account's follow-type split, shaped like what Instagram returned for Randy's real
 * account on 2026-12-18 (97 followers: Instagram does send it under 100): 5 not following, 3 followers,
 * over the 28 days ending yesterday UTC. Under PERCENT_MIN_BASE, so the small-base view shows.
 */
export function lowPreviewReachFollowType(now: Date): ReachFollowType {
  const until = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - DAY_MS;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { follower: 3, non_follower: 5, since: day(until - 27 * DAY_MS), until: day(until) };
}
