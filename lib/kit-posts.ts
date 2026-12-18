import {
  KIT_POSTS_LIKED,
  KIT_POSTS_LIKED_30D,
  KIT_POSTS_SAVED,
  KIT_POSTS_SAVED_30D,
  KIT_POSTS_TITLE,
  KIT_POSTS_TITLE_RECENT,
} from "./copy";
import type { Media } from "./schema";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
/** Instagram's day (`INSTAGRAM_DAY_TIME_ZONE` in week-rows): kit post dates and "this year" use it too. */
const KIT_DATE_TIME_ZONE = "America/Los_Angeles";

/** How `selectSixPosts` chose the shown posts. */
export type KitPostsPick =
  /** The account has six posts or fewer: every one is shown, nothing was left out. */
  | "all"
  /** Six or more in the last 30 days: the top six of those by saves, then reach, then likes. */
  | "recent"
  /** None in the last 30 days: the top six of all posts by the same ranking. */
  | "ranked"
  /** Some recent (all of them shown) plus the top older ones: no single ranking chose the set. */
  | "mixed";

/**
 * The kit's post window: posted at or after `now` minus 30 × 24 hours. An instant, so the viewer's
 * time zone (America/Chicago or UTC) never moves the boundary.
 */
export function inKitPostWindow(row: Pick<Media, "posted_at">, now: Date): boolean {
  const t = Date.parse(row.posted_at);
  return Number.isFinite(t) && t >= now.getTime() - THIRTY_DAYS_MS;
}

export function kitPostsPick(total: number, inWindow: number): KitPostsPick {
  if (total <= 6) return "all";
  if (inWindow >= 6) return "recent";
  return inWindow === 0 ? "ranked" : "mixed";
}

/**
 * Title and ranking label for the kit's posts (Product Designer, 2026-12-15). "Recent posts" only when
 * every shown post is inside the 30 days, else "Posts". A label only when ranking chose the posts:
 * "Most saved, last 30 days" (`recent`), "Most saved" (`ranked`); none for `all` and `mixed`. "liked"
 * only when the shown posts carry neither saves nor reach (likes did the ranking); no saves but reach → none.
 */
export function kitPostsHeading(
  posts: readonly Pick<Media, "posted_at" | "saves" | "reach">[],
  pick: KitPostsPick,
  now: Date,
): { title: string; label: string | null } {
  const recent = posts.length > 0 && posts.every((post) => inKitPostWindow(post, now));
  // The label names what really ordered the posts (compareMediaRank: saves, then reach, then likes):
  // saves when any shown post has them; likes only when none has saves or reach; reach → no label.
  const saved = posts.some((post) => post.saves != null);
  const liked = !saved && posts.every((post) => post.reach == null);
  const metric = saved ? "saved" : liked ? "liked" : null;
  const label =
    metric == null || (pick !== "recent" && pick !== "ranked")
      ? null
      : pick === "recent"
        ? metric === "saved"
          ? KIT_POSTS_SAVED_30D
          : KIT_POSTS_LIKED_30D
        : metric === "saved"
          ? KIT_POSTS_SAVED
          : KIT_POSTS_LIKED;
  return { title: recent ? KIT_POSTS_TITLE_RECENT : KIT_POSTS_TITLE, label };
}

function zonedParts(date: Date): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KIT_DATE_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { year: get("year"), month: get("month"), day: get("day") };
}

/**
 * Kit post card date, in Instagram's day zone (America/Los_Angeles): "Oct 31" for a post from `now`'s
 * year, "Dec 2025" (month and year only, every width; a no-break space keeps them on one line) for any other year.
 */
export function kitPostDate(iso: string, now: Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const post = zonedParts(date);
  return post.year === zonedParts(now).year ? `${post.month} ${post.day}` : `${post.month}\u00a0${post.year}`;
}
