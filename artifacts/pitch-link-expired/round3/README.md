# Round 3 (2026-12-18): past its valid-until day, new body line

`../check.mjs` (Playwright 1.66 + @axe-core/playwright, run from a scratch folder) on `next dev` + `PITCHKIT_DEV_MEMORY_PITCHES=1`, seed `demo`, local in-memory pitches only. Two links: `archived` (archived pitch) and `pastdate` (valid until 2026-12-17, checked 2026-12-18). Chromium and WebKit at 320 / 390 / 768 / 1440 (16 runs each, `results/`; screenshots kept for 390 and 1440).

All 32: body "This pitch from Demo Creator is no longer available. Their kit is still live, with this week’s numbers."; no sideways scroll; axe clean; one heading; footer at the viewport bottom, links 44px; button 48px tall, "See Demo Creator’s kit"; Tab = Skip to content → button → Make your own kit; 0 animations; 0 beacon requests; 0 console errors. Status 200 because `next dev` has no worker (see `../workerd/README.md` for the 410).

curl on the same server: archived and past-date links render the expired page with no brand name, note or quote price in the HTML; a pitch valid until today (2026-12-18) renders the pitch; a slug that never existed is 404.
