-- media — M1: backfill past one page; keep insights fresh while a post is young.
-- insights_final_at is set once a post is 30 days old; the poll stops refreshing it.

ALTER TABLE media ADD COLUMN IF NOT EXISTS views integer;
ALTER TABLE media ADD COLUMN IF NOT EXISTS insights_final_at timestamptz;
