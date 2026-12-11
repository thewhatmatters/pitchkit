-- pitch_views — one row per visit to a pitch link (V1-PLAN-2026-12 §8).
-- Never a raw IP: visitor_hash = sha256(IP + UA + pitch + daily salt), where the
-- salt is random, lives 48h in KV and is then gone; visitor_hash is nulled once
-- the visit is past the 30-minute merge window (only needed for merging).
-- Bot hits are stored with counted = false and filtered_reason so the filter
-- can be checked; they are never shown as views. user_id is the pitch owner
-- (so erase and the cascade from users cover it directly).

CREATE TABLE IF NOT EXISTS pitch_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pitch_id uuid NOT NULL REFERENCES pitches (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  dwell_ms integer NOT NULL DEFAULT 0,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sections) = 'array'),
  country text,
  device text,
  referrer_host text,
  visitor_hash text,
  counted boolean NOT NULL DEFAULT true,
  filtered_reason text
);

CREATE INDEX IF NOT EXISTS pitch_views_pitch_idx ON pitch_views (pitch_id, last_seen_at DESC);
-- One live visit per (pitch, visitor_hash): opens upsert on this, so two
-- concurrent beacons cannot create two visits. Rows whose hash was nulled
-- (past the merge window) drop out of the index.
CREATE UNIQUE INDEX IF NOT EXISTS pitch_views_live_visit_uidx
  ON pitch_views (pitch_id, visitor_hash) WHERE visitor_hash IS NOT NULL;
