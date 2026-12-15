# WMDS #166 draft pin (e397bdc) — verification, 2026-12-14

Local `next dev -H Bos-Mac-mini.local -p 3241` (Demo sign-in, `PITCHKIT_DEV_MEMORY_PITCHES=1`); control = `origin/main` (a1f458a) on :3242.
Scripts in `verify/` need `playwright` (and `@axe-core/playwright` for `top-bar/verify/shots.mjs`) resolvable from the script's folder.

| Check | Branch (e397bdc) | main (a1f458a) |
|---|---|---|
| (a) `reduced-motion.mjs`, reduce: kit / edit / kit&grid=pulling | no hydration error; /kit-preview 1 / 1 / 0 requests; shimmer hidden, still — Chromium + WebKit | "Hydration failed" on all 3; /kit-preview 2 / 2 / 0 — both engines |
| (a) no-preference | clean, 1 request, shimmer visible and moving — both engines | clean, 1 request |
| (b) `more-flash.mjs` one-step 320 → 1440, rAF + mutation sampling, 30 tries × Kit / Insights / Pitches | Chromium 0/90, WebKit 0/90 (More never seen) | Chromium 30/30 flash, WebKit 15/15 flash (control runs, 10 and 5 per page) |
| `top-bar/verify/resize.mjs` | 41 checks, 0 bad, both engines | |
| `discard.mjs` 1440 / 390 | 218 / 85 PASS, 0 FAIL, both engines | |
| `saves.mjs` 1440 / 390 | 20 / 20 PASS, 0 FAIL, both engines | |
| `overlays.mjs` 1440 | 12 PASS, both engines | |
| `overlays.mjs` 390 | "Share kit closes on an outside click" fails (the fixed click lands on the phone sheet) | same failure (pre-existing; script is written for desktop) |
| `shots.mjs` | output identical to main, both engines (100 lines each) | |
| `saving.mjs` (Edit profile Save held 3 s) | "Saving…", aria-busy + aria-disabled, status line "Saving…", glyph turns (still under reduce) | identical markup and announcements; screenshots differ only in spinner angle |

## Repin to WMDS main 7515025 (#166 merged), 2026-12-14

`7515025` is on WMDS `main` (its head at repin time) and has the same tree as `e397bdc` (`git diff e397bdc 7515025` is empty); the lockfile integrity is unchanged. Rerun on the clean `npm ci`:
npm test 620/620; tsc clean; `reduced-motion.mjs` 6/6 PASS in Chromium and WebKit (no hydration error, `/kit-preview` once, shimmer still under reduce and moving otherwise); `more-flash.mjs` 0/90 per engine; `resize.mjs` 41 checks 0 bad per engine; `discard.mjs` 218 PASS; `overlays.mjs` 1440 12/12 per engine, 390 same pre-existing Share kit outside-click FAIL as main; worker gzip 2,420.55 KiB.
