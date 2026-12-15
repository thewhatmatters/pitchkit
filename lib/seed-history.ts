/**
 * Demo/preview-only History fixture for `/insights?history=sample` (seed
 * `demo` session, no live Instagram secrets — same gate as `?menu=open`).
 * Deterministic sample rows run through the real month close, including a
 * 3-day gap so the Partial label and chart gaps show. Never shown for a live
 * creator: live History reads account_daily / account_monthly only.
 */

import { snapshotToday } from "./week-rows";
import { buildOwnerHistory, type OwnerHistory } from "./owner-history";
import { closeMonth, monthsToClose, type AccountDaily } from "./snapshots";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The fixture's daily rows (also feeds the Insights week table under `?history=sample`). */
export function sampleDailyRows(now: Date, userId = "demo"): AccountDaily[] {
  // Instagram's day (snapshotToday), so the demo's running day reads "Gathering data" at every hour.
  const today = Date.parse(`${snapshotToday(now)}T00:00:00.000Z`);
  const start = today - 100 * DAY_MS;
  const daily: AccountDaily[] = [];
  for (let i = 0; i < 100; i++) {
    const t = start + i * DAY_MS;
    // A 3-day gap 40 days ago: stays a gap.
    if (i >= 58 && i <= 60) continue;
    daily.push({
      user_id: userId,
      day: new Date(t).toISOString().slice(0, 10),
      source: i < 90 ? "backfill" : "poll",
      fetched_at: new Date(t + DAY_MS).toISOString(),
      // New followers that day (Instagram follower_count is daily new follows, not the total).
      followers: 6 + ((i * 5) % 11),
      reach: 3_000 + ((i * 37) % 900),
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
  return daily;
}

export function sampleOwnerHistory(now: Date, userId = "demo"): OwnerHistory {
  const daily = sampleDailyRows(now, userId);
  const start = Date.parse(`${daily[0]!.day}T00:00:00.000Z`);
  const historyStartedAt = new Date(start).toISOString();
  const months = monthsToClose({ now, historyStartedAt, closed: [] });
  const monthly = months.map((month) =>
    closeMonth({ userId, month, daily, media: [], historyStartedAt, now }),
  );
  return buildOwnerHistory({ daily, monthly, historyStartedAt });
}
