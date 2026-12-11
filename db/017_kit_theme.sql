-- kit_profile.theme — the three launch kit themes (V1-PLAN-2026-12 §3, DECISIONS #19).
-- paper (WMDS soft), studio, report. Old values: light / soft → paper, dark → studio.
-- The app maps the old values on read too, so this can run before or after the deploy.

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
