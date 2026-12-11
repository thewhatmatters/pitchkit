/**
 * Account reach split by follow type: Insights `metric=reach`,
 * `metric_type=total_value`, `breakdown=follow_type` over the last 28 days.
 * Stored as a Graph payload extra (KV `graph:` / `graph:payload:`), so it works
 * on the KV and SQL paths. The kit sentence uses the non-follower share.
 */

export type ReachFollowType = {
  follower: number;
  non_follower: number;
  /** Inclusive UTC days the totals cover. */
  since: string;
  until: string;
};

/** Days of reach the share covers (Graph allows up to 30 between since and until). */
export const REACH_FOLLOW_TYPE_DAYS = 28;

type BreakdownResult = { dimension_values?: unknown; value?: unknown };
type FollowTypePayload = {
  data?: {
    name?: string;
    total_value?: { breakdowns?: { dimension_keys?: unknown; results?: BreakdownResult[] }[] };
  }[];
};

export function parseReachFollowType(
  payload: FollowTypePayload | null | undefined,
  since: string,
  until: string,
): ReachFollowType | null {
  const row = payload?.data?.find((r) => r.name === "reach");
  const results = row?.total_value?.breakdowns?.[0]?.results;
  if (!Array.isArray(results)) return null;
  let follower: number | null = null;
  let nonFollower: number | null = null;
  for (const result of results) {
    const key = Array.isArray(result.dimension_values) ? result.dimension_values[0] : null;
    const value = typeof result.value === "number" && Number.isFinite(result.value) ? result.value : null;
    if (value == null || value < 0) continue;
    if (key === "FOLLOWER") follower = value;
    if (key === "NON_FOLLOWER") nonFollower = value;
  }
  if (follower == null || nonFollower == null || follower + nonFollower <= 0) return null;
  return { follower, non_follower: nonFollower, since, until };
}

/** Percent of reached accounts that don't follow, or null when not stored. */
export function nonFollowerReachPercent(value: unknown): number | null {
  if (!isReachFollowType(value)) return null;
  const total = value.follower + value.non_follower;
  if (!(total > 0)) return null;
  return (value.non_follower / total) * 100;
}

export function isReachFollowType(value: unknown): value is ReachFollowType {
  if (!value || typeof value !== "object") return false;
  const row = value as ReachFollowType;
  return (
    typeof row.follower === "number" &&
    typeof row.non_follower === "number" &&
    typeof row.since === "string" &&
    typeof row.until === "string"
  );
}
