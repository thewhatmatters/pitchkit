-- users — M1 (V1-PLAN-2026-12 §4). Sign-in moves to email (Supabase Auth OTP);
-- Instagram becomes a row in `connections`. A user can exist before any
-- platform is connected, so the Instagram columns become nullable.
-- `handle` stays the frozen kit URL once the first Instagram connect lands.

ALTER TABLE users ALTER COLUMN ig_user_id DROP NOT NULL;
ALTER TABLE users ALTER COLUMN handle DROP NOT NULL;
ALTER TABLE users ALTER COLUMN name DROP NOT NULL;
ALTER TABLE users ALTER COLUMN followers SET DEFAULT 0;
ALTER TABLE users ALTER COLUMN media_count SET DEFAULT 0;
ALTER TABLE users ALTER COLUMN connected_at DROP NOT NULL;

-- Sign-in email, linked to the Supabase Auth user (auth.users.id).
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id uuid;
-- Shown on the kit; never the sign-in unless the creator copies it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'free';
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_status text NOT NULL DEFAULT 'ok';
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_snapshot_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS history_started_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_plan_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_plan_check CHECK (plan IN ('free', 'paid'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_token_status_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_token_status_check
      CHECK (token_status IN ('ok', 'expiring', 'dead'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_idx ON users (auth_user_id);
-- Hourly cron: oldest snapshot first.
CREATE INDEX IF NOT EXISTS users_last_snapshot_at_idx ON users (last_snapshot_at NULLS FIRST);
