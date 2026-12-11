/**
 * The creator's rate card (V1-PLAN-2026-12 §4 `rate_cards`, §7).
 * One row per deliverable. `price` is the creator-set number and the only one
 * brands see; `suggested_low` / `suggested_high` / `inputs` / `model_version`
 * record what the owner was shown when they saved. Add-ons are separate lines:
 * paid usage (1 month, perpetual) as a percent of the base price, whitelisting
 * as a monthly fee. Valid until = saved date + `valid_days`.
 * SQL: `rate_cards` (db/018). KV: the Graph snapshot's `rate_card`.
 * Client-safe.
 */

import type { KitPriceLine, KitRates } from "./kit-layout";
import {
  RATE_DELIVERABLE_LABELS,
  RATE_DELIVERABLES,
  RATE_VALID_DAYS_DEFAULT,
  storyRateUnlocked,
  type RateDeliverable,
  type RateInputs,
} from "./rate-model";

export const RATE_PRICE_MAX = 1_000_000;
export const RATE_PCT_MAX = 500;
export const RATE_VALID_DAYS_MAX = 365;
export const RATES_PATH = "/api/kit/rates";

export type UsageLine = { kind: "one_month" | "perpetual"; percent: number };

export type RateRow = {
  deliverable: RateDeliverable;
  /** Whole USD the creator set. Null = not offered. */
  price: number | null;
  visible: boolean;
  suggested_low: number | null;
  suggested_high: number | null;
  model_version: string | null;
  inputs: RateInputs | null;
};

export type RateCard = {
  currency: "USD";
  rows: RateRow[];
  usage_lines: UsageLine[];
  whitelisting_monthly: number | null;
  valid_days: number;
  /** Last save (ISO). Valid until counts from here. */
  updated_at: string | null;
};

export const EMPTY_RATE_CARD: RateCard = {
  currency: "USD",
  rows: [],
  usage_lines: [],
  whitelisting_monthly: null,
  valid_days: RATE_VALID_DAYS_DEFAULT,
  updated_at: null,
};

/**
 * Whole USD (or percent) ≥ 1. Rounds first, then checks, so "0.4" is refused
 * instead of stored as 0 (which shows "$0" on KV and fails the SQL CHECK).
 */
function wholeAmount(value: unknown, max: number): number | null {
  if (typeof value === "string" && value.trim() !== "") value = Number(value.replace(/[$,%\s]/g, ""));
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= 1 ? Math.min(max, rounded) : null;
}

function presentButInvalid(value: unknown, max: number): boolean {
  return value != null && value !== "" && wholeAmount(value, max) == null;
}

function isDeliverable(value: unknown): value is RateDeliverable {
  return typeof value === "string" && (RATE_DELIVERABLES as readonly string[]).includes(value);
}

function normalizeInputs(value: unknown): RateInputs | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const medianReach = num(v.medianReach);
  const posts = num(v.posts);
  const windowDays = num(v.windowDays);
  const cpmLow = num(v.cpmLow);
  const cpmHigh = num(v.cpmHigh);
  if (medianReach == null || posts == null || windowDays == null || cpmLow == null || cpmHigh == null) return null;
  return { medianReach, posts, windowDays, cpmLow, cpmHigh, engagementRate: num(v.engagementRate) };
}

/** Tolerant read of a stored card (SQL rows or KV JSON). Unknown → empty. */
export function normalizeRateCard(value: unknown): RateCard {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...EMPTY_RATE_CARD, rows: [], usage_lines: [] };
  const v = value as Record<string, unknown>;
  const rows: RateRow[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(v.rows) ? v.rows : []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (!isDeliverable(r.deliverable) || seen.has(r.deliverable)) continue;
    seen.add(r.deliverable);
    rows.push({
      deliverable: r.deliverable,
      price: wholeAmount(r.price, RATE_PRICE_MAX),
      visible: r.visible !== false,
      suggested_low: wholeAmount(r.suggested_low, RATE_PRICE_MAX),
      suggested_high: wholeAmount(r.suggested_high, RATE_PRICE_MAX),
      model_version: typeof r.model_version === "string" ? r.model_version : null,
      inputs: normalizeInputs(r.inputs),
    });
  }
  rows.sort((a, b) => RATE_DELIVERABLES.indexOf(a.deliverable) - RATE_DELIVERABLES.indexOf(b.deliverable));
  const usage_lines: UsageLine[] = [];
  for (const raw of Array.isArray(v.usage_lines) ? v.usage_lines : []) {
    if (!raw || typeof raw !== "object") continue;
    const u = raw as Record<string, unknown>;
    if ((u.kind !== "one_month" && u.kind !== "perpetual") || usage_lines.some((l) => l.kind === u.kind)) continue;
    const percent = wholeAmount(u.percent, RATE_PCT_MAX);
    if (percent != null) usage_lines.push({ kind: u.kind, percent });
  }
  const validDays = wholeAmount(v.valid_days, RATE_VALID_DAYS_MAX);
  return {
    currency: "USD",
    rows,
    usage_lines,
    whitelisting_monthly: wholeAmount(v.whitelisting_monthly, RATE_PRICE_MAX),
    valid_days: validDays ?? RATE_VALID_DAYS_DEFAULT,
    updated_at: typeof v.updated_at === "string" && !Number.isNaN(Date.parse(v.updated_at)) ? v.updated_at : null,
  };
}

export type RatesBodyError = "invalid_body" | "invalid_price";

export type RatesBody = {
  rows: { deliverable: RateDeliverable; price: number | null; visible: boolean }[];
  usage_lines: UsageLine[];
  whitelisting_monthly: number | null;
  valid_days: number;
};

/** Owner POST. Only creator-set fields; suggestions are computed on the server. */
export function parseRatesBody(body: unknown): { ok: true; value: RatesBody } | { ok: false; error: RatesBodyError } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "invalid_body" };
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.rows)) return { ok: false, error: "invalid_body" };
  const rows: RatesBody["rows"] = [];
  for (const raw of b.rows) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "invalid_body" };
    const r = raw as Record<string, unknown>;
    if (!isDeliverable(r.deliverable) || rows.some((x) => x.deliverable === r.deliverable)) {
      return { ok: false, error: "invalid_body" };
    }
    if (presentButInvalid(r.price, RATE_PRICE_MAX)) {
      return { ok: false, error: "invalid_price" };
    }
    if (r.visible != null && typeof r.visible !== "boolean") return { ok: false, error: "invalid_body" };
    // Story rate stays hidden until there is story history (§7).
    const price = r.deliverable === "story" && !storyRateUnlocked() ? null : wholeAmount(r.price, RATE_PRICE_MAX);
    rows.push({ deliverable: r.deliverable, price, visible: r.visible !== false });
  }
  // Add-ons and valid days: refuse a bad value rather than silently dropping it.
  if (b.usage_lines != null && !Array.isArray(b.usage_lines)) return { ok: false, error: "invalid_body" };
  for (const raw of Array.isArray(b.usage_lines) ? b.usage_lines : []) {
    const u = raw as Record<string, unknown> | null;
    if (!u || (u.kind !== "one_month" && u.kind !== "perpetual")) return { ok: false, error: "invalid_body" };
    if (presentButInvalid(u.percent, RATE_PCT_MAX) || u.percent == null || u.percent === "") {
      return { ok: false, error: "invalid_price" };
    }
  }
  if (presentButInvalid(b.whitelisting_monthly, RATE_PRICE_MAX)) return { ok: false, error: "invalid_price" };
  const card = normalizeRateCard({
    rows: rows.map((r) => ({ ...r })),
    usage_lines: b.usage_lines,
    whitelisting_monthly: b.whitelisting_monthly,
    valid_days: b.valid_days,
  });
  if (presentButInvalid(b.valid_days, RATE_VALID_DAYS_MAX)) {
    return { ok: false, error: "invalid_body" };
  }
  return {
    ok: true,
    value: { rows, usage_lines: card.usage_lines, whitelisting_monthly: card.whitelisting_monthly, valid_days: card.valid_days },
  };
}

export function validUntil(card: RateCard): Date | null {
  if (!card.updated_at) return null;
  const at = new Date(card.updated_at);
  at.setUTCDate(at.getUTCDate() + card.valid_days);
  return at;
}

const usd = (value: number) => `$${value.toLocaleString("en-US")}`;

const DELIVERABLE_DETAIL: Record<RateDeliverable, string | null> = {
  reel: "Instagram Reel",
  feed: "One photo",
  carousel: "Up to 10 slides",
  story: "Story frames",
};

/**
 * What brands see: visible rows with a price (story only once unlocked), the
 * add-on lines, valid-until. Null when nothing is priced (the kit omits the card).
 */
export function publicRates(card: RateCard | null | undefined, now: Date = new Date()): KitRates | null {
  if (!card) return null;
  const rows = card.rows.filter(
    (r) => r.visible && r.price != null && (r.deliverable !== "story" || storyRateUnlocked()),
  );
  if (rows.length === 0) return null;
  const items: KitPriceLine[] = rows.map((r) => ({
    name: RATE_DELIVERABLE_LABELS[r.deliverable],
    detail: DELIVERABLE_DETAIL[r.deliverable],
    price: usd(r.price!),
  }));
  const addOns: KitPriceLine[] = [];
  for (const line of card.usage_lines) {
    addOns.push({
      name: line.kind === "one_month" ? "Paid usage, 1 month" : "Paid usage, perpetual",
      price: `+${line.percent}% of the price`,
    });
  }
  if (card.whitelisting_monthly != null) {
    addOns.push({ name: "Whitelisting", price: `${usd(card.whitelisting_monthly)} a month` });
  }
  const until = validUntil(card);
  return {
    currency: card.currency,
    validUntil:
      until && until.getTime() > now.getTime()
        ? until.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
        : null,
    items,
    addOns,
    from: usd(Math.min(...rows.map((r) => r.price!))),
  };
}
