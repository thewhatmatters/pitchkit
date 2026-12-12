-- users.parked_by — Switch Instagram (keep the account). A creator who
-- disconnected Instagram may connect a different Instagram account. The old
-- Instagram's kit row (handle, history, kit profile, rates, pitches) moves to
-- its own `users` row with no email, no session and no token, linked back to
-- the email account here. It is never shown and never polled. Reconnecting
-- that Instagram later moves it back onto the account row. Delete account
-- erases every parked row (and the FK cascades as a backstop).
--
-- Safe to apply before the code that writes it: nullable, no default, no
-- existing reader. Until the code ships the column stays NULL everywhere.

ALTER TABLE users ADD COLUMN IF NOT EXISTS parked_by uuid REFERENCES users (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS users_parked_by_idx ON users (parked_by) WHERE parked_by IS NOT NULL;
