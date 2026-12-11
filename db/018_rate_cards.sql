-- rate_cards — the creator's rates, one row per deliverable (V1-PLAN-2026-12 §4, §7).
-- price is creator-set and the only number brands see. suggested_low/high,
-- model_version and inputs record the suggestion the creator was shown (owner only).
-- usage_lines: [{ kind: one_month | perpetual, percent }], whitelisting_monthly in
-- whole USD, valid_days counts from updated_at. Story stays hidden until story history.

CREATE TABLE IF NOT EXISTS rate_cards (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  deliverable text NOT NULL CHECK (deliverable IN ('reel', 'feed', 'carousel', 'story')),
  suggested_low integer CHECK (suggested_low IS NULL OR suggested_low > 0),
  suggested_high integer CHECK (suggested_high IS NULL OR suggested_high > 0),
  model_version text,
  inputs jsonb,
  price integer CHECK (price IS NULL OR price > 0),
  currency text NOT NULL DEFAULT 'USD',
  usage_lines jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(usage_lines) = 'array'),
  whitelisting_monthly integer CHECK (whitelisting_monthly IS NULL OR whitelisting_monthly > 0),
  valid_days integer NOT NULL DEFAULT 30 CHECK (valid_days BETWEEN 1 AND 365),
  visible boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, deliverable)
);
