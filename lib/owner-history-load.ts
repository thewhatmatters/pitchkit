/** Server-only loader for the owner History tab + token banner. */

import type { HiddenKitAccess } from "./hidden-kit-kv";
import { resolveHistoryStore, type TokenStatus } from "./history-store";
import { addDay, buildOwnerHistory, EMPTY_OWNER_HISTORY, HISTORY_FOLLOWERS_DAYS, type OwnerHistory } from "./owner-history";

/** Server loader. No SQL → empty history (the view shows its empty state). */
export async function loadOwnerHistory(
  userId: string,
  now: Date,
  access: HiddenKitAccess = "page",
): Promise<{ history: OwnerHistory; storedTokenStatus: TokenStatus | null }> {
  try {
    const store = await resolveHistoryStore(access);
    if (!store) return { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null };
    const state = await store.ownerState(userId);
    const today = now.toISOString().slice(0, 10);
    const from = addDay(today, -HISTORY_FOLLOWERS_DAYS);
    const [daily, monthly] = await Promise.all([
      store.dailyRows(userId, from, addDay(today, 1)),
      store.monthlyRows(userId),
    ]);
    return {
      history: buildOwnerHistory({ daily, monthly, historyStartedAt: state?.history_started_at ?? null }),
      storedTokenStatus: state?.token_status ?? null,
    };
  } catch {
    // Tables missing (pre-db/009) or SQL down: History shows its empty state.
    return { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null };
  }
}
