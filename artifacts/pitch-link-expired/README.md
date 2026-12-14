# Pitch link expired: browser evidence (2026-12-13)

`check.mjs <base> <path> <variant> <outDir>` (Playwright 1.66 + @axe-core/playwright, run from a scratch folder) opens the archived pitch link in Chromium and WebKit at 320×640, 390×844, 768×1024 and 1440×900, waits past the 3 s beacon threshold, and records: status, sideways scroll, heading count, footer pinned to the viewport bottom, footer link heights, button text/size, avatar and H1 size, running animations, axe violations, the first five Tab stops (WebKit: Alt+Tab), beacon requests and console errors.

| Run | Where | Result |
|---|---|---|
| `default`, `long` ("Alexandra Montgomery-Fitzgerald", 31 chars), `s` ("Chris Jonas") | `next dev` + `PITCHKIT_DEV_MEMORY_PITCHES=1` (seed name changed locally for the two variants, not committed) | All 24: no sideways scroll, axe clean, one heading, footer at the viewport bottom, footer links 44px, Tab = Skip to content → button → footer links, 0 animations, 0 beacon requests, 0 console errors. Status 200 (dev has no worker; see below). Buttons: "See Demo Creator’s kit", "See their kit", "See Chris Jonas’s kit". |
| `workerd` | `opennextjs-cloudflare preview` (workerd, `worker.ts`) with the memory pitch store switched on for the run only | All 8: status **410 Gone**, same checks pass. The one console error is the browser's own "Failed to load resource: … 410 (Gone)" for the page itself. |

curl on the workerd preview: live pitch 200 → archive → 410 (`Cache-Control: private, no-cache, no-store`) → unarchive → 200 → archive → 410; a slug that never existed → 404; the brand's note never appears in the HTML.

JSON results are in `results/`. Screenshots are `<engine>-<variant>-<width>.png`.
