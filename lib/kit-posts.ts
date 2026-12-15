import { KIT_POSTS_LIKED, KIT_POSTS_LIKED_30D, KIT_POSTS_SAVED, KIT_POSTS_SAVED_30D } from "./copy";
import type { Media } from "./schema";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The kit's post window: posted at or after `now` minus 30 × 24 hours. An instant, so the viewer's
 * time zone (America/Chicago or UTC) never moves the boundary.
 */
export function inKitPostWindow(row: Pick<Media, "posted_at">, now: Date): boolean {
  const t = Date.parse(row.posted_at);
  return Number.isFinite(t) && t >= now.getTime() - THIRTY_DAYS_MS;
}

/**
 * Recent posts label: names the 30-day window only when every shown post is inside it (selectSixPosts
 * fills from older posts when fewer than six are recent), and says "saved" only when the shown posts
 * carry Instagram saves (else the order falls to likes).
 */
export function kitPostsLabel(posts: readonly Pick<Media, "posted_at" | "saves">[], now: Date): string {
  const saved = posts.some((post) => post.saves != null);
  const windowed = posts.length > 0 && posts.every((post) => inKitPostWindow(post, now));
  if (saved) return windowed ? KIT_POSTS_SAVED_30D : KIT_POSTS_SAVED;
  return windowed ? KIT_POSTS_LIKED_30D : KIT_POSTS_LIKED;
}
