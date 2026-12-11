/**
 * Per-pitch quote: the prices a creator sets for one brand (V1-PLAN §3
 * "Pitch link … the rates card becomes Quote for {brand}"). Stored on
 * `pitches.quote` (db/019); null = the pitch shows the kit's own rates.
 * Whole USD. Total = the creator's number, or the sum of the deliverables
 * when they leave it empty (add-ons are priced separately, as on the kit).
 * Client-safe.
 */

import type { KitPriceLine, KitRates } from "./kit-layout";
import type { RateCard } from "./rate-card";
import { RATE_DELIVERABLE_LABELS } from "./rate-model";

export const QUOTE_LINES_MAX = 8;
export const QUOTE_NAME_MAX = 60;
export const QUOTE_DETAIL_MAX = 80;
export const QUOTE_PRICE_MAX = 1_000_000;

export type QuoteLine = { name: string; detail: string | null; price: number };
export type PitchQuote = { items: QuoteLine[]; add_ons: QuoteLine[]; total: number | null };

/** Whole USD ≥ 1: round first, then check, so "0.4" is refused rather than stored as $0. */
function amount(value: unknown): number | null {
  if (typeof value === "string" && value.trim() !== "") value = Number(value.replace(/[$,\s]/g, ""));
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= 1 ? Math.min(QUOTE_PRICE_MAX, rounded) : null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

function lines(value: unknown): QuoteLine[] {
  if (!Array.isArray(value)) return [];
  const out: QuoteLine[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = text(r.name, QUOTE_NAME_MAX);
    const price = amount(r.price);
    if (!name || price == null) continue;
    out.push({ name, detail: text(r.detail, QUOTE_DETAIL_MAX), price });
    if (out.length >= QUOTE_LINES_MAX) break;
  }
  return out;
}

/** Tolerant read (stored JSON). Null when there is no priced deliverable. */
export function normalizePitchQuote(value: unknown): PitchQuote | null {
  const parsed = typeof value === "string" ? safeJson(value) : value;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const v = parsed as Record<string, unknown>;
  const items = lines(v.items);
  if (items.length === 0) return null;
  return { items, add_ons: lines(v.add_ons), total: amount(v.total) };
}

function safeJson(t: string): unknown {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

export type QuoteInputError = "invalid_quote";

/**
 * Owner input. `undefined` → leave the stored quote alone; `null` / no priced
 * line → clear it (fall back to the kit rates). A line with a name but a bad
 * price is refused rather than dropped.
 */
export function parseQuoteInput(value: unknown): { ok: true; quote: PitchQuote | null | undefined } | { ok: false; error: QuoteInputError } {
  if (value === undefined) return { ok: true, quote: undefined };
  if (value === null) return { ok: true, quote: null };
  if (typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "invalid_quote" };
  const v = value as Record<string, unknown>;
  for (const key of ["items", "add_ons"] as const) {
    const list = v[key];
    if (list == null) continue;
    if (!Array.isArray(list) || list.length > QUOTE_LINES_MAX) return { ok: false, error: "invalid_quote" };
    for (const raw of list) {
      if (!raw || typeof raw !== "object") return { ok: false, error: "invalid_quote" };
      const r = raw as Record<string, unknown>;
      const named = typeof r.name === "string" && r.name.trim() !== "";
      const priced = r.price != null && r.price !== "";
      if (named !== priced) return { ok: false, error: "invalid_quote" };
      if (priced && amount(r.price) == null) return { ok: false, error: "invalid_quote" };
    }
  }
  if (v.total != null && v.total !== "" && amount(v.total) == null) return { ok: false, error: "invalid_quote" };
  return { ok: true, quote: normalizePitchQuote(v) };
}

const usd = (value: number) => `$${value.toLocaleString("en-US")}`;

export function quoteTotal(quote: PitchQuote): number {
  return quote.total ?? quote.items.reduce((sum, line) => sum + line.price, 0);
}

/** The pitch page's "Quote for {brand}" card. Valid-until comes from the pitch. */
export function quoteRates(quote: PitchQuote, validUntil: string | null): KitRates {
  const toLine = (line: QuoteLine, addOn: boolean): KitPriceLine => ({
    name: line.name,
    detail: line.detail,
    price: addOn ? `+${usd(line.price)}` : usd(line.price),
  });
  const total = usd(quoteTotal(quote));
  return {
    currency: "USD",
    validUntil,
    items: quote.items.map((l) => toLine(l, false)),
    addOns: quote.add_ons.map((l) => toLine(l, true)),
    total,
    note: null,
    from: total,
    quote: true,
  };
}

/** Editor starting point: the kit's priced, visible deliverables. */
export function quoteFromRateCard(card: RateCard | null | undefined): PitchQuote {
  const items = (card?.rows ?? [])
    .filter((r) => r.visible && r.price != null && r.deliverable !== "story")
    .map((r) => ({ name: RATE_DELIVERABLE_LABELS[r.deliverable], detail: null, price: r.price! }));
  return { items, add_ons: [], total: null };
}
