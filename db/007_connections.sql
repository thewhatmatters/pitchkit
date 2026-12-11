-- connections — one row per connected platform (Instagram first).
-- token_encrypted is ciphertext (TOKEN_KEY, a Workers secret; never in SQL or git).
-- Deleting the user deletes every connection (ON DELETE CASCADE) and
-- eraseCreatorData deletes them explicitly too.

CREATE TABLE IF NOT EXISTS connections (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  platform_user_id text NOT NULL,
  handle text NOT NULL,
  token_encrypted text,
  token_expires_at timestamptz,
  token_refreshed_at timestamptz,
  status text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'expiring', 'dead', 'disconnected')),
  connected_at timestamptz NOT NULL,
  UNIQUE (platform, platform_user_id),
  UNIQUE (user_id, platform)
);

CREATE INDEX IF NOT EXISTS connections_user_idx ON connections (user_id);
