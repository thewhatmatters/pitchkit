import type { ReachFollowType } from "./reach-follow-type";
import { snapshotToday } from "./week-rows";
import type { KitAudience } from "./kit";
import { SAMPLE_AUDIENCE } from "./kit-sample";
import type { Media } from "./schema";
import type { AccountDaily } from "./snapshots";

/**
 * `?state=full` (preview builds, the seed demo only): a full Insights briefing to design-check every
 * part at once: reach up on the window before (second sentence), posts in the range and the range
 * before (change lines), a post at 3× typical on the best day, the non-follower share, and an
 * audience with more than five cities. Display only; nothing is saved.
 */
const DAY_MS = 86_400_000;
const HOT_DAYS_AGO = 6;

const CAPTIONS = [
  "Five breakfast tacos under $4, made in one pan before school",
  "Sunday table: lemon pasta for six, start to finish",
  "How I set a small patio for dinner on a budget",
  "Three no-bake desserts for the hottest week of the year",
  "Weeknight soup with whatever is left in the fridge",
  "Market haul, and everything I made from it",
];

export const PREVIEW_FULL_AUDIENCE: KitAudience = {
  ...SAMPLE_AUDIENCE,
  city: [
    ...SAMPLE_AUDIENCE.city,
    { label: "Waco, Texas", percent: 3 },
    { label: "El Paso, Texas", percent: 2 },
    { label: "Denver, Colorado", percent: 2 },
  ],
};

export const PREVIEW_FULL_NON_FOLLOWER_PERCENT = 71;

/**
 * The full demo's follow-type split, shaped like Instagram's (`reach` by `follow_type` over the 28
 * days that end yesterday UTC; lib/graph.ts fetchReachFollowType): 43,600 not following, 17,800
 * followers (71%). Display only.
 */
export function previewFullReachFollowType(now: Date): ReachFollowType {
  const until = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - DAY_MS;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { follower: 17_800, non_follower: 43_600, since: day(until - 27 * DAY_MS), until: day(until) };
}

/** Instagram's day (snapshotToday), so "today" in the demo matches the chart's today at every hour. */
function dayStart(now: Date): number {
  return Date.parse(`${snapshotToday(now)}T00:00:00.000Z`);
}

/**
 * 100 complete days; reach about a third higher in the last 30, with the best day 6 days ago.
 * `pending` drops yesterday and today (Instagram's reporting delay), as on a real account early in the day.
 */
export function fullPreviewDaily(now: Date, userId = "demo", options: { pending?: boolean } = {}): AccountDaily[] {
  const today = dayStart(now);
  const rows: AccountDaily[] = [];
  for (let i = 0; i < 100; i++) {
    const t = today - (99 - i) * DAY_MS;
    const daysAgo = 99 - i;
    const reach = daysAgo === HOT_DAYS_AGO ? 9_800 : daysAgo < 30 ? 3_300 + ((i * 37) % 700) : 2_500 + ((i * 37) % 500);
    rows.push({
      user_id: userId,
      day: new Date(t).toISOString().slice(0, 10),
      source: "poll",
      fetched_at: new Date(t + DAY_MS).toISOString(),
      // New followers that day (Instagram follower_count is daily new follows, not the total).
      followers: 9 + ((i * 7) % 13),
      reach,
      views: null,
      accounts_engaged: null,
      total_interactions: null,
      likes: null,
      comments: null,
      saves: null,
      shares: null,
      profile_links_taps: null,
    });
  }
  // `pending`: yesterday not yet sent and today in progress (the morning after a day).
  return options.pending ? rows.filter((r) => r.day < new Date(today - DAY_MS).toISOString().slice(0, 10)) : rows;
}

const CURRENT = [
  { reach: 8_400, saves: 610, shares: 240, likes: 720, comments: 64 },
  { reach: 3_100, saves: 180, shares: 40, likes: 260, comments: 22 },
  { reach: 2_900, saves: 150, shares: 31, likes: 240, comments: 18 },
  { reach: 2_600, saves: 120, shares: 22, likes: 210, comments: 15 },
  { reach: 3_300, saves: 210, shares: 52, likes: 290, comments: 26 },
  { reach: 2_700, saves: 130, shares: 18, likes: 220, comments: 12 },
];

/**
 * The seed posts twice: once inside the last 30 days (the first on the best day, at about 3×
 * typical) and once in the 30 days before, with lower numbers, so every change line has a period.
 */
export function fullPreviewPosts(posts: readonly Media[], now: Date): Media[] {
  const today = dayStart(now);
  const base = posts.slice(0, CURRENT.length);
  const current = base.map((post, i) => {
    const m = CURRENT[i]!;
    return {
      ...post,
      posted_at: new Date(today - (i === 0 ? HOT_DAYS_AGO : HOT_DAYS_AGO + 3 * i) * DAY_MS + 15 * 3_600_000).toISOString(),
      caption: CAPTIONS[i] ?? post.caption,
      reach: m.reach,
      saves: m.saves,
      shares: m.shares,
      like_count: m.likes,
      comments_count: m.comments,
    };
  });
  const previous = base.map((post, i) => {
    const m = CURRENT[(i + 1) % CURRENT.length]!;
    return {
      ...post,
      id: `${post.id}-before`,
      ig_media_id: `${post.ig_media_id}-before`,
      posted_at: new Date(today - (36 + 4 * i) * DAY_MS + 15 * 3_600_000).toISOString(),
      caption: CAPTIONS[(i + 3) % CAPTIONS.length] ?? post.caption,
      reach: Math.round(Math.min(m.reach, 3_000) * 0.85),
      saves: Math.round(m.saves * 0.7),
      shares: Math.round(m.shares * 0.7),
      like_count: Math.round(m.likes * 0.8),
      comments_count: Math.round(m.comments * 0.8),
    };
  });
  return [...current, ...previous];
}
