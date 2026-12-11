-- kit_profile.theme — the three launch kit themes (V1-PLAN-2026-12 §3, DECISIONS #19).
-- paper (WMDS soft), studio, report. Old values: light / soft → paper, dark → studio.
-- Run AFTER the app that writes paper / studio / report is deployed: the CHECK below
-- rejects the old app's light / soft / dark upserts, and a failed kit_profile write
-- has no KV fallback, so running it first breaks every owner profile save until the
-- deploy lands. The new app also maps old values on read, so stored rows are safe
-- either way.

UPDATE kit_profile
SET theme = CASE WHEN theme = 'dark' THEN 'studio' ELSE 'paper' END
WHERE theme NOT IN ('paper', 'studio', 'report');

ALTER TABLE kit_profile ALTER COLUMN theme SET DEFAULT 'paper';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kit_profile_theme_check') THEN
    ALTER TABLE kit_profile ADD CONSTRAINT kit_profile_theme_check
      CHECK (theme IN ('paper', 'studio', 'report'));
  END IF;
END $$;
