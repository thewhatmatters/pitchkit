"use client";

import { X } from "lucide-react";
import { PATTERN_SECTION_EYEBROW_CLASS, PATTERN_SUPPORTING_CLASS } from "@/components/pattern-tokens";
import { Button, IconButton, Input, Switch } from "@/components/wmds";
import { QUOTE_DETAIL_MAX, QUOTE_LINES_MAX, QUOTE_NAME_MAX, type PitchQuote } from "@/lib/pitch-quote";

export type QuoteLineDraft = { name: string; detail: string; price: string };
export type QuoteDraft = { on: boolean; items: QuoteLineDraft[]; add_ons: QuoteLineDraft[]; total: string };

const blank = (): QuoteLineDraft => ({ name: "", detail: "", price: "" });

export function quoteDraft(quote: PitchQuote | null, fallback: PitchQuote): QuoteDraft {
  const source = quote ?? fallback;
  const toDraft = (lines: PitchQuote["items"]) =>
    lines.map((l) => ({ name: l.name, detail: l.detail ?? "", price: String(l.price) }));
  const items = toDraft(source.items);
  return {
    on: quote != null,
    items: items.length > 0 ? items : [blank()],
    add_ons: toDraft(source.add_ons),
    total: quote?.total != null ? String(quote.total) : "",
  };
}

/** What the API takes: null when the quote is off (the pitch shows the kit rates). */
export function quoteBody(draft: QuoteDraft): unknown {
  if (!draft.on) return null;
  const lines = (list: QuoteLineDraft[]) =>
    list
      .filter((l) => l.name.trim() !== "" || l.price.trim() !== "")
      .map((l) => ({ name: l.name, detail: l.detail || null, price: l.price.replace(/[$,\s]/g, "") }));
  return { items: lines(draft.items), add_ons: lines(draft.add_ons), total: draft.total.replace(/[$,\s]/g, "") || null };
}

function sum(lines: QuoteLineDraft[]): number {
  return lines.reduce((total, l) => {
    const n = Number(l.price.replace(/[$,\s]/g, ""));
    return Number.isFinite(n) && n > 0 ? total + Math.round(n) : total;
  }, 0);
}

function LineRows({
  label,
  lines,
  onChange,
  addLabel,
  allowEmpty,
}: {
  label: string;
  lines: QuoteLineDraft[];
  onChange: (lines: QuoteLineDraft[]) => void;
  addLabel: string;
  allowEmpty: boolean;
}) {
  const set = (index: number, patch: Partial<QuoteLineDraft>) =>
    onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h4 className={PATTERN_SECTION_EYEBROW_CLASS}>{label}</h4>
      {lines.map((line, index) => (
        // Each field sits in its own grid cell (Input's className styles the input, not its field box).
        // Phone: name | price | remove, then the detail on its own row. sm+: name | detail | price | remove.
        <div
          key={index}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_6.5rem_2rem] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_2rem]"
        >
          <div className="col-start-1 row-start-1 min-w-0">
            <Input
              aria-label={`${label} ${index + 1} name`}
              placeholder="Reel"
              maxLength={QUOTE_NAME_MAX}
              value={line.name}
              onChange={(e) => set(index, { name: e.target.value })}
            />
          </div>
          <div className="col-span-3 col-start-1 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
            <Input
              aria-label={`${label} ${index + 1} detail`}
              placeholder="45–60 seconds"
              maxLength={QUOTE_DETAIL_MAX}
              value={line.detail}
              onChange={(e) => set(index, { detail: e.target.value })}
            />
          </div>
          <div className="col-start-2 row-start-1 min-w-0 sm:col-start-3">
            <Input
              aria-label={`${label} ${index + 1} price (USD)`}
              placeholder="$"
              inputMode="numeric"
              value={line.price}
              onChange={(e) => set(index, { price: e.target.value })}
            />
          </div>
          <div className="col-start-3 row-start-1 flex justify-center pt-1 sm:col-start-4">
            {/* Hidden, not disabled, when the last deliverable can't go (WMDS Buttons rule U6). */}
            {!allowEmpty && lines.length === 1 ? null : (
              <IconButton
                aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
                size="sm"
                role="ghost"
                icon={<X />}
                onClick={() => onChange(lines.filter((_, i) => i !== index))}
              />
            )}
          </div>
        </div>
      ))}
      {lines.length < QUOTE_LINES_MAX ? (
        <div>
          <Button role="ghost" size="sm" onClick={() => onChange([...lines, blank()])}>
            {addLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Prices for one brand. Off: the pitch page shows your kit rates. On: starts
 * from your kit rates; deliverables, add-ons (priced separately) and a total
 * (empty = the sum of the deliverables).
 */
export function PitchQuoteEditor({ value, onChange }: { value: QuoteDraft; onChange: (next: QuoteDraft) => void }) {
  const itemsSum = sum(value.items);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Switch
        label="Set prices for this brand"
        description={value.on ? "Shown as “Quote for” the brand on the link." : "Off: the link shows your kit rates."}
        checked={value.on}
        onChange={(e) => onChange({ ...value, on: e.target.checked })}
      />
      {value.on ? (
        <>
          <LineRows
            label="Deliverables"
            addLabel="Add a deliverable"
            lines={value.items}
            allowEmpty={false}
            onChange={(items) => onChange({ ...value, items })}
          />
          <LineRows
            label="Add-ons, priced separately"
            addLabel="Add an add-on"
            lines={value.add_ons}
            allowEmpty
            onChange={(add_ons) => onChange({ ...value, add_ons })}
          />
          <Input
            label="Total (USD)"
            description={
              itemsSum > 0
                ? `Leave empty to use the deliverables' sum, $${itemsSum.toLocaleString("en-US")}.`
                : "Leave empty to use the deliverables' sum."
            }
            inputMode="numeric"
            placeholder={itemsSum > 0 ? String(itemsSum) : "$"}
            value={value.total}
            onChange={(e) => onChange({ ...value, total: e.target.value })}
          />
          <p className={PATTERN_SUPPORTING_CLASS}>Brands see these prices only on this link.</p>
        </>
      ) : null}
    </div>
  );
}
