-- pitches.quote — prices set for one brand (V1-PLAN-2026-12 §3: "Quote for {brand}").
-- { items: [{ name, detail, price }], add_ons: [{ name, detail, price }], total } in whole USD.
-- NULL = the pitch page shows the kit's own rates (rate_cards).

ALTER TABLE pitches ADD COLUMN IF NOT EXISTS quote jsonb
  CHECK (quote IS NULL OR jsonb_typeof(quote) = 'object');
