-- account_monthly — the history the kit shows, one row per calendar month (UTC).
-- `month` is the first day of the month. `partial` = first month or any gap.
-- Closed once on the 3rd of the next month; recomputed only if late data arrives.

CREATE TABLE IF NOT EXISTS account_monthly (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  followers_start integer,
  followers_end integer,
  reach_total bigint,
  views_total bigint,
  posts integer NOT NULL DEFAULT 0,
  median_reach_reel integer,
  median_reach_feed integer,
  median_reach_carousel integer,
  median_story_views integer,
  engagement_rate double precision,
  audience jsonb,
  days_with_data integer NOT NULL DEFAULT 0,
  partial boolean NOT NULL DEFAULT false,
  closed_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, month)
);
