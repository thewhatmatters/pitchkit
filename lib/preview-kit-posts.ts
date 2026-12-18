import type { Media } from "./schema";

/**
 * Preview builds, seed demo only: posts fixtures for the kit's posts title and label (docs/QA.md KP-8).
 * `?state=kit-ranked`: 9 posts, all in the last 30 days, so ranking leaves 3 out ("Recent posts" /
 * "Most saved, last 30 days"). `?state=kit-mixed`: 3 recent + 7 older, so the 3 recent show and the
 * top 3 older fill ("Posts", no label). Display only; nothing is saved.
 */
export type KitPostsFixture = "kit-ranked" | "kit-mixed";

const DAY_MS = 86_400_000;
const RANKED: readonly (readonly [days: number, saves: number])[] = [
  [1, 12], [4, 40], [7, 8], [10, 31], [13, 3], [17, 22], [21, 55], [25, 5], [28, 18],
];
const MIXED: readonly (readonly [days: number, saves: number])[] = [
  [2, 4], [9, 6], [20, 2], [40, 30], [60, 12], [90, 44], [130, 7], [200, 25], [400, 60], [500, 1],
];

export function kitPostsFixture(state: string | undefined): KitPostsFixture | null {
  return state === "kit-ranked" || state === "kit-mixed" ? state : null;
}

export function kitFixturePosts(seed: readonly Media[], fixture: KitPostsFixture, now: Date): Media[] {
  const rows = fixture === "kit-ranked" ? RANKED : MIXED;
  return rows.map(([days, saves], i) => {
    const base = seed[i % seed.length]!;
    return {
      ...base,
      id: `${base.id}-fx${i}`,
      posted_at: new Date(now.getTime() - days * DAY_MS).toISOString(),
      saves,
      reach: 900 + saves * 10,
      hidden_from_kit_at: null,
    };
  });
}
