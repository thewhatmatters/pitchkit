-- account_daily — the raw daily record, one row per creator per UTC day.
-- Meta can be 48h late, so the poll refetches the last 3 days and upserts.
-- Missing days stay missing: never fill gaps with estimates.

CREATE TABLE IF NOT EXISTS account_daily (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day date NOT NULL,
  followers integer,
  reach integer,
  views integer,
  accounts_engaged integer,
  total_interactions integer,
  likes integer,
  comments integer,
  saves integer,
  shares integer,
  profile_links_taps integer,
  source text NOT NULL CHECK (source IN ('backfill', 'poll')),
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, day)
);
