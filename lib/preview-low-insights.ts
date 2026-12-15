import { snapshotToday } from "./week-rows";
import type { Media } from "./schema";
import type { AccountDaily } from "./snapshots";

/**
 * `?state=low` (preview builds, the seed demo only): an account like Randy's on 2026-12-14, to check
 * the honest small-number wording. 97 followers (under 100: no daily follower numbers, no audience),
 * two posts older than the range with lifetime reach about 91, daily reach 0 to 2 that adds up to 9
 * over the last 30 days and 6 over the 30 before. Display only; nothing is saved.
 */
export const PREVIEW_LOW_FOLLOWERS = 97;
const DAY_MS = 86_400_000;

/** Last 30 settled days add to 9, the 30 before to 6; today is left pending. */
const LAST_30 = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
const PREVIOUS_30 = [0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0];

export function lowPreviewDaily(now: Date, userId = "demo"): AccountDaily[] {
  // Instagram's day (snapshotToday), so the demo's running day reads "Gathering data" at every hour.
  const today = Date.parse(`${snapshotToday(now)}T00:00:00.000Z`);
  const values = [...PREVIOUS_30, ...LAST_30];
  return values.map((reach, i) => {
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
}

/** Two of the seed posts, posted 45 and 70 days ago, lifetime reach 90 and 92. */
export function lowPreviewPosts(posts: readonly Media[], now: Date): Media[] {
  return posts.slice(0, 2).map((post, i) => ({
    ...post,
    posted_at: new Date(now.getTime() - (i === 0 ? 45 : 70) * DAY_MS).toISOString(),
    reach: i === 0 ? 92 : 90,
    saves: 3,
    shares: 1,
    like_count: 18 + i * 2,
    comments_count: 2,
    hidden_from_kit_at: null,
  }));
}
