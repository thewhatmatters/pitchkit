/**
 * Owner `POST /api/kit/rates`: creator-set prices + add-ons in, a stored rate
 * card out. Suggestions (range, inputs, model version) are computed here from
 * the owner's stored posts, never taken from the client.
 */

import { persistOwnerRateCard } from "./graph-store";
import { parseRatesBody, type RateCard, type RatesBodyError } from "./rate-card";
import { RATE_MODEL_VERSION, storyHistoryDays, suggestRates } from "./rate-model";
import type { Media } from "./schema";

export type RatesError = RatesBodyError | "unauthenticated" | "persist_failed";

export const RATES_STATUS: Record<RatesError, number> = {
  unauthenticated: 401,
  invalid_body: 400,
  invalid_price: 400,
  persist_failed: 500,
};

/** Build the stored card: the creator's prices plus what the model suggested at save time. */
export function buildRateCard(
  body: Extract<ReturnType<typeof parseRatesBody>, { ok: true }>["value"],
  media: readonly Media[],
  now: Date,
): RateCard {
  const suggestions = suggestRates(media, now, { storyHistoryDays: storyHistoryDays() });
  return {
    currency: "USD",
    rows: body.rows.map((row) => {
      const s = suggestions[row.deliverable];
      return {
        deliverable: row.deliverable,
        price: row.price,
        visible: row.visible,
        suggested_low: s.status === "ok" ? s.low : null,
        suggested_high: s.status === "ok" ? s.high : null,
        model_version: s.status === "ok" ? RATE_MODEL_VERSION : null,
        inputs: s.status === "ok" ? s.inputs : null,
      };
    }),
    usage_lines: body.usage_lines,
    whitelisting_monthly: body.whitelisting_monthly,
    valid_days: body.valid_days,
    updated_at: now.toISOString(),
  };
}

export async function saveOwnerRates(
  session: { handle: string; userId: string } | null,
  body: unknown,
  loadMedia: (handle: string) => Promise<Media[]>,
  now: Date = new Date(),
  persist: typeof persistOwnerRateCard = persistOwnerRateCard,
): Promise<{ ok: true; card: RateCard } | { ok: false; error: RatesError }> {
  if (!session) return { ok: false, error: "unauthenticated" };
  const parsed = parseRatesBody(body);
  if (!parsed.ok) return parsed;
  const card = buildRateCard(parsed.value, await loadMedia(session.handle), now);
  if (!(await persist(session, card, "route"))) return { ok: false, error: "persist_failed" };
  return { ok: true, card };
}
