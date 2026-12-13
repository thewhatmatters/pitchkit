/** Server-only loader for the owner History tab + token banner. */

import type { HiddenKitAccess } from "./hidden-kit-kv";
import { followerHistoryPoints, type FollowerHistoryPoint } from "./kit-layout";
import { resolveHistoryStore, type TokenStatus } from "./history-store";
import { dailyPoints, type DailyPoint } from "./week-rows";
import { addDay, buildOwnerHistory, EMPTY_OWNER_HISTORY, HISTORY_FOLLOWERS_DAYS, type OwnerHistory } from "./owner-history";

/** Server loader. No SQL → empty history (the view shows its empty state). */
export async function loadOwnerHistory(
  userId: string,
  now: Date,
  access: HiddenKitAccess = "page",
): Promise<{ history: OwnerHistory; storedTokenStatus: TokenStatus | null; daily: DailyPoint[] }> {
  try {
    const store = await resolveHistoryStore(access);
    if (!store) return { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null, daily: [] };
    const state = await store.ownerState(userId);
    const today = now.toISOString().slice(0, 10);
    // Two years: the Insights Year range compares with the year before it.
    const from = addDay(today, -2 * HISTORY_FOLLOWERS_DAYS);
    const [daily, monthly] = await Promise.all([
      store.dailyRows(userId, from, addDay(today, 1)),
      store.monthlyRows(userId),
    ]);
    return {
      history: buildOwnerHistory({
        daily: daily.filter((row) => row.day >= addDay(today, -HISTORY_FOLLOWERS_DAYS)),
        monthly,
        historyStartedAt: state?.history_started_at ?? null,
      }),
      storedTokenStatus: state?.token_status ?? null,
      daily: dailyPoints(daily),
    };
  } catch {
    // Tables missing (pre-db/009) or SQL down: History shows its empty state.
    return { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null, daily: [] };
  }
}

/**
 * Public kit follower history: closed month rows → points (≥2 full months, else []).
 * No SQL (KV-only) or an error → [] and the section is omitted.
 */
export async function loadKitFollowerHistory(
  userId: string,
  access: HiddenKitAccess = "page",
): Promise<FollowerHistoryPoint[]> {
  try {
    const store = await resolveHistoryStore(access);
    if (!store) return [];
    const monthly = await store.monthlyRows(userId);
    return followerHistoryPoints(
      monthly.map((row) => ({ month: row.month, followersEnd: row.followers_end, partial: row.partial })),
    );
  } catch {
    return [];
  }
}
