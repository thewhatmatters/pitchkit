-- kit_profile — Pitchkit-owned kit fields, moved from the KV Graph snapshot.
-- Not Instagram biography. past_brands keeps { id, name, logo_key?, result_label? }, max 8.
-- Hidden posts stay on media.hidden_from_kit_at (one row per post).

CREATE TABLE IF NOT EXISTS kit_profile (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  intro text,
  topics text[] NOT NULL DEFAULT '{}',
  city text,
  reply_note text,
  past_brands jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(past_brands) = 'array' AND jsonb_array_length(past_brands) <= 8),
  theme text NOT NULL DEFAULT 'light',
  updated_at timestamptz NOT NULL DEFAULT now()
);
