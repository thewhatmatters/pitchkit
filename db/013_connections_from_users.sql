-- One-off: creators who connected before M1 keep their Instagram token on
-- `users`. Give each one a `connections` row so the hourly cron sees them.
-- Idempotent (ON CONFLICT DO NOTHING). Data migration from existing rows,
-- not seed data. New writes go through writeGraphSnapshot, which upserts
-- the connection itself.

INSERT INTO connections (
  id, user_id, platform, platform_user_id, handle,
  token_encrypted, token_expires_at, token_refreshed_at, status, connected_at
)
SELECT
  gen_random_uuid(), u.id, 'instagram', u.ig_user_id, u.handle,
  u.token_encrypted, u.token_expires_at, NULL,
  CASE WHEN u.disconnected_at IS NULL THEN 'ok' ELSE 'disconnected' END,
  COALESCE(u.connected_at, now())
FROM users u
WHERE u.ig_user_id IS NOT NULL AND u.handle IS NOT NULL
ON CONFLICT DO NOTHING;
