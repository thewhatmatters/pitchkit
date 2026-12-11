-- account_audience — demographics captures (Meta only returns "now").
-- Saved weekly and on the last day of the month by the hourly cron. Month
-- close uses the last capture inside that month for account_monthly.audience.

CREATE TABLE IF NOT EXISTS account_audience (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  captured_on date NOT NULL,
  audience jsonb NOT NULL,
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, captured_on)
);
