# Round 3 (2026-12-18): past its valid-until day, new body line

`../check.mjs` (Playwright 1.66 + @axe-core/playwright, run from a scratch folder) on `next dev` + `PITCHKIT_DEV_MEMORY_PITCHES=1`, seed `demo`, local in-memory pitches only. Two links: `archived` (archived pitch) and `pastdate` (valid until 2026-12-17, checked 2026-12-18). Chromium and WebKit at 320 / 390 / 768 / 1440 (16 runs each, `results/`; screenshots kept for 390 and 1440).

All 32: body "This pitch from Demo Creator is no longer available. Their kit is still live, with this week’s numbers."; no sideways scroll; axe clean; one heading; footer at the viewport bottom, links 44px; button 48px tall, "See Demo Creator’s kit"; Tab = Skip to content → button → Make your own kit; 0 animations; 0 beacon requests; 0 console errors. Status 200 because `next dev` has no worker (see `../workerd/README.md` for the 410).

curl on the same server: archived and past-date links render the expired page with no brand name, note or quote price in the HTML; a pitch valid until today (2026-12-18) renders the pitch; a slug that never existed is 404.

## Workerd 410 and the beacon (2026-12-18, after the 12:00 UTC boundary change)

`opennextjs-cloudflare preview` (workerd, `worker.ts`) on a fresh build, with a local Postgres: PGlite socket server on 127.0.0.1:5433, `db/*.sql` applied, and a `users` row for `demo`. `.dev.vars` held `PITCHKIT_LOCAL_PREVIEW=1` and `HYPERDRIVE_LOCAL_CONNECTION_STRING`. The preview passes only the first of two `--var` flags through to wrangler, so `.dev.vars` is the way to set both; the file was removed afterwards. Run at 12:22 UTC on Dec 18.

| Link | Status | Notes |
|---|---|---|
| Live pitch | 200 | pitch page |
| Same pitch archived | **410** | expired page; no brand name, note or price in the HTML; noindex |
| Valid until 2026-12-16 | **410** | expired page |
| Valid until 2026-12-17 (past 12:00 UTC Dec 18) | **410** | expired page; a beacon `open` answers 204 and stores nothing (`pitch_views` 0 → 0) |
| Valid until 2026-12-18 | 200 | pitch page; a beacon `open` is counted (0 → 1) |
| Unarchived, or date moved to 2027-01-31 | 200 | the pitch page again |
| Slug that never existed | 404 | unchanged |
