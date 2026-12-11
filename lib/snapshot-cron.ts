/**
 * Hourly Workers cron entry (`worker.ts` → `scheduled`). M1 scope: picks
 * the batch with the same rule as `selectPollBatch` (SQL twin) and logs it.
 * The per-creator Graph refetch / upsert / month close runs on the pure
 * functions in `lib/snapshots.ts` and lands in the next PR together with
 * the account-insights Graph calls. No Hyperdrive → no-op.
 */

import { hyperdriveFromEnv } from "./hyperdrive";
import { createPostgresExecutor, type SqlExecutor } from "./postgres";
import { POLL_BATCH_SIZE, POLL_STALE_HOURS, SELECT_POLL_BATCH_SQL } from "./snapshots";

export type CronResult = { ran: boolean; selected: number };

export function pollCutoff(now: Date, staleHours = POLL_STALE_HOURS): string {
  return new Date(now.getTime() - staleHours * 60 * 60 * 1000).toISOString();
}

export async function runSnapshotCron(
  env: unknown,
  now: Date,
  executor?: SqlExecutor,
): Promise<CronResult> {
  const sql =
    executor ??
    (() => {
      const binding = hyperdriveFromEnv(env);
      return binding ? createPostgresExecutor(binding.connectionString) : null;
    })();
  if (!sql) {
    return { ran: false, selected: 0 };
  }
  try {
    const batch = await sql.query(SELECT_POLL_BATCH_SQL, [pollCutoff(now), POLL_BATCH_SIZE]);
    console.log("pitchkit.snapshot_cron", { selected: batch.length });
    return { ran: true, selected: batch.length };
  } catch (error) {
    console.warn("pitchkit.snapshot_cron_failed", error instanceof Error ? error.message : "error");
    return { ran: false, selected: 0 };
  }
}
