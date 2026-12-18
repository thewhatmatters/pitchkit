import { snapshotToday } from "./week-rows";
import type { Media } from "./schema";
import type { AccountDaily } from "./snapshots";

/**
 * `?state=low` (preview builds, the seed demo only): an account like Randy's on 2026-12-14, to check
 * the honest small-number wording. 97 followers (under 100: no daily follower numbers, no audience),
 * two posts older than the range with lifetime reach about 91, daily reach 0 to 2 that adds up to 9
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

export type LowPreviewVariant = "pending" | "gap" | "complete" | "most" | "none" | "h5" | "h20";

/** `?state=randy` is the Randy fixture (same data as `low`: yesterday not yet reported, today in progress); `randy-first` is the same data on a first visit (connected just now). */
export function lowPreviewVariant(state: string | undefined): LowPreviewVariant | null {
  return state === "low" || state === "randy" || state === "randy-first"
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

export function lowPreviewDaily(now: Date, userId = "demo", variant: LowPreviewVariant = "pending"): AccountDaily[] {
  // Instagram's day (snapshotToday), so the demo's running day reads "Gathering data" at every hour.
  const today = Date.parse(`${snapshotToday(now)}T00:00:00.000Z`);
  const values = [...PREVIOUS_30, ...LAST_30];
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
 * Two of the seed posts, posted 45 and 363 days ago (on Dec 15, 2026: Oct 31, 2026 and Dec 17, 2025, so
 * one is from the year before), lifetime reach 92 and 90, refreshed 5 hours ago. Both are older than the
 * kit's 30-day window: Recent posts must not say "last 30 days", and the old one keeps its year.
 */
export function lowPreviewPosts(posts: readonly Media[], now: Date): Media[] {
  return posts.slice(0, 2).map((post, i) => ({
    ...post,
    fetched_at: new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString(),
    posted_at: new Date(now.getTime() - (i === 0 ? 45 : 363) * DAY_MS).toISOString(),
    reach: i === 0 ? 92 : 90,
    saves: 3,
    shares: 1,
    like_count: 18 + i * 2,
    comments_count: 2,
    hidden_from_kit_at: null,
  }));
}
