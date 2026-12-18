"use client";

import { useMemo, useState, type ReactNode } from "react";
import { PATTERN_CARD_WELL_CLASS, PATTERN_SECTION_EYEBROW_CLASS, PATTERN_SUPPORTING_CLASS } from "@/components/pattern-tokens";
import { Button, Input, Switch, cardSubtitleClasses, toast } from "@/components/wmds";
import { RATES_PATH, type RateCard, normalizeRateCard, validUntil } from "@/lib/rate-card";
import {
  RATE_DELIVERABLE_LABELS,
  RATE_DELIVERABLES,
  RATE_VALID_DAYS_DEFAULT,
  USAGE_ONE_MONTH_PCT_DEFAULT,
  USAGE_PERPETUAL_PCT_DEFAULT,
  WHITELISTING_PCT_OF_BASE_DEFAULT,
  storyHistoryDays,
  storyRateUnlocked,
  suggestRates,
  type RateDeliverable,
} from "@/lib/rate-model";
import type { Media } from "@/lib/schema";

type RowDraft = { price: string; visible: boolean };
type Draft = {
  rows: Record<RateDeliverable, RowDraft>;
  oneMonth: string;
  perpetual: string;
  whitelisting: string;
  validDays: string;
};

function toDraft(card: RateCard | null): Draft {
  const rows = Object.fromEntries(
    RATE_DELIVERABLES.map((d) => {
      const row = card?.rows.find((r) => r.deliverable === d);
      return [d, { price: row?.price != null ? String(row.price) : "", visible: row?.visible ?? true }];
    }),
  ) as Record<RateDeliverable, RowDraft>;
  const usage = (kind: "one_month" | "perpetual", fallback: number) => {
    if (!card) return String(fallback);
    const line = card.usage_lines.find((l) => l.kind === kind);
    return line ? String(line.percent) : "";
  };
  return {
    rows,
    oneMonth: usage("one_month", USAGE_ONE_MONTH_PCT_DEFAULT),
    perpetual: usage("perpetual", USAGE_PERPETUAL_PCT_DEFAULT),
    whitelisting: card?.whitelisting_monthly != null ? String(card.whitelisting_monthly) : "",
    validDays: String(card?.valid_days ?? RATE_VALID_DAYS_DEFAULT),
  };
}

const usd = (value: number) => `$${value.toLocaleString("en-US")}`;
/** Whole number ≥ 1 (rounded first, like the server), else null. */
const wholeOrNull = (value: string) => {
  const n = Math.round(Number(value.replace(/[$,%\s]/g, "")));
  return value.trim() === "" || !Number.isFinite(n) || n < 1 ? null : n;
};
const invalidNumber = (value: string) => value.trim() !== "" && wholeOrNull(value) == null;

/**
 * Owner rates (V1-PLAN §7): the creator sets a price per deliverable, the
 * usage and whitelisting lines and how long the quote is valid. Each row shows
 * the suggested range and its reasoning — to the owner only. Story stays locked
 * until 2 weeks of captured Stories.
 */
export function RatesEditor({
  card,
  posts,
  onSaved,
  children,
}: {
  card: RateCard | null;
  posts: readonly Media[];
  onSaved: (card: RateCard) => void;
  /** The dialog places the parts: the form body, and Save rates in the header (bar dialog). */
  children: (parts: { body: ReactNode; save: ReactNode; dirty: boolean }) => ReactNode;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(card));
  const [saving, setSaving] = useState(false);
  const [priceErrors, setPriceErrors] = useState<Partial<Record<RateDeliverable, boolean>>>({});
  const suggestions = useMemo(
    () => suggestRates(posts, new Date(), { storyHistoryDays: storyHistoryDays() }),
    [posts],
  );
  const reelPrice = wholeOrNull(draft.rows.reel.price);
  const whitelistingHint =
    reelPrice != null
      ? `Suggested: ${usd(Math.round((reelPrice * WHITELISTING_PCT_OF_BASE_DEFAULT) / 100))} a month (${WHITELISTING_PCT_OF_BASE_DEFAULT}% of your Reel price).`
      : `Typically ${WHITELISTING_PCT_OF_BASE_DEFAULT}% of the price, per month.`;
  const until = card ? validUntil(card) : null;

  const setRow = (d: RateDeliverable, patch: Partial<RowDraft>) =>
    setDraft((prev) => ({ ...prev, rows: { ...prev.rows, [d]: { ...prev.rows[d], ...patch } } }));

  async function save_() {
    const errors: Partial<Record<RateDeliverable, boolean>> = {};
    for (const d of RATE_DELIVERABLES) {
      if (draft.rows[d].price.trim() !== "" && wholeOrNull(draft.rows[d].price) == null) errors[d] = true;
    }
    setPriceErrors(errors);
    if (Object.keys(errors).length > 0) return;
    if ([draft.oneMonth, draft.perpetual, draft.whitelisting, draft.validDays].some(invalidNumber)) {
      toast.add({ title: "Check the add-ons", description: "Use whole numbers of 1 or more, or leave a field empty." });
      return;
    }
    setSaving(true);
    try {
      const usage_lines = [
        { kind: "one_month", percent: wholeOrNull(draft.oneMonth) },
        { kind: "perpetual", percent: wholeOrNull(draft.perpetual) },
      ].filter((l) => l.percent != null);
      const response = await fetch(RATES_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rows: RATE_DELIVERABLES.map((d) => ({
            deliverable: d,
            price: wholeOrNull(draft.rows[d].price),
            visible: draft.rows[d].visible,
          })),
          usage_lines,
          whitelisting_monthly: wholeOrNull(draft.whitelisting),
          valid_days: wholeOrNull(draft.validDays) ?? RATE_VALID_DAYS_DEFAULT,
        }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const saved = normalizeRateCard(await response.json());
      onSaved(saved);
      setDraft(toDraft(saved));
      toast.add({ title: "Rates saved", description: "Brands see these prices on your kit and pitch links." });
    } catch {
      toast.add({ title: "Could not save rates", description: "Check the prices and try again." });
    } finally {
      setSaving(false);
    }
  }

  const lead = (
    <p className={cardSubtitleClasses}>
      Brands see only the prices you set. Suggestions are for you.
      {until ? ` Valid until ${until.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}.` : ""}
    </p>
  );
  const save = (
    <Button
      role="primary"
      size="md"
      status={saving ? "loading" : undefined}
      statusLabels={{ loading: "Saving…" }}
      onClick={() => void save_()}
    >
      Save rates
    </Button>
  );
  return children({
    body: (
      <div className="flex min-w-0 flex-col gap-4">
        {lead}
        <div className={PATTERN_CARD_WELL_CLASS}>
          <ul className="flex flex-col divide-y divide-border">
            {RATE_DELIVERABLES.map((d) => {
              const s = suggestions[d];
              const locked = d === "story" && !storyRateUnlocked();
              const label = RATE_DELIVERABLE_LABELS[d];
              return (
                <li key={d} className="grid min-w-0 gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-start">
                  <div className="flex min-w-0 flex-col gap-1">
                    <h3 className="type-label text-fg">{label}</h3>
                    {s.status === "ok" ? (
                      <p className="type-body text-fg">
                        Suggested{" "}
                        <span className="tabular-nums">{s.low === s.high ? usd(s.low) : `${usd(s.low)}–${usd(s.high)}`}</span>
                      </p>
                    ) : null}
                    <p className={PATTERN_SUPPORTING_CLASS}>{s.reasoning}</p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Input
                      aria-label={`${label} price (USD)`}
                      inputMode="numeric"
                      placeholder={locked ? "Locked" : s.status === "ok" ? String(s.low) : "Your price"}
                      disabled={locked}
                      value={locked ? "" : draft.rows[d].price}
                      status={priceErrors[d] ? "error" : undefined}
                      message={priceErrors[d] ? "Whole dollars, like 450." : undefined}
                      onChange={(event) => setRow(d, { price: event.target.value })}
                    />
                    <Switch
                      size="sm"
                      label={`Show ${label} on kit`}
                      disabled={locked}
                      checked={!locked && draft.rows[d].visible}
                      onChange={(event) => setRow(d, { visible: event.target.checked })}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <h3 className={PATTERN_SECTION_EYEBROW_CLASS}>Add-ons, priced separately</h3>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Input
              label="Paid usage, 1 month (% of the price)"
              description={`Typical: +${USAGE_ONE_MONTH_PCT_DEFAULT}%. Leave empty to leave it off.`}
              inputMode="numeric"
              value={draft.oneMonth}
              onChange={(event) => setDraft({ ...draft, oneMonth: event.target.value })}
            />
            <Input
              label="Paid usage, perpetual (% of the price)"
              description={`Typical for micro creators: +${USAGE_PERPETUAL_PCT_DEFAULT}%.`}
              inputMode="numeric"
              value={draft.perpetual}
              onChange={(event) => setDraft({ ...draft, perpetual: event.target.value })}
            />
            <Input
              label="Whitelisting (USD a month)"
              description={whitelistingHint}
              inputMode="numeric"
              value={draft.whitelisting}
              onChange={(event) => setDraft({ ...draft, whitelisting: event.target.value })}
            />
            <Input
              label="Prices valid for (days)"
              description="Brands see the valid-until date."
              inputMode="numeric"
              value={draft.validDays}
              onChange={(event) => setDraft({ ...draft, validDays: event.target.value })}
            />
          </div>
        </div>
      </div>
    ),
    save,
    dirty: JSON.stringify(draft) !== JSON.stringify(toDraft(card)),
  });
}
