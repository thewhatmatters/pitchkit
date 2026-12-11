-- pitches — one per brand pitch (V1-PLAN-2026-12 §4, §8).
-- URL /k/[handle]/[slug]; slug = brand name + 13 random base32 chars, 65 bits (unique, unguessable).
-- Archived pitches fall back to the plain kit, untracked (DECISIONS #22).

CREATE TABLE IF NOT EXISTS pitches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  brand_name text NOT NULL CHECK (length(brand_name) BETWEEN 1 AND 80),
  slug text NOT NULL UNIQUE,
  note text CHECK (note IS NULL OR length(note) <= 500),
  valid_until date,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS pitches_user_id_idx ON pitches (user_id, created_at DESC);
