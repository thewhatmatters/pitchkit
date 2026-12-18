# WMDS 0.6.2 under its own name (2026-12-18)

`"@whatmatters/wmds": "npm:@thewhatmatters/wmds@0.6.1"` → `"@thewhatmatters/wmds": "0.6.2"`, every import and path renamed. 0.6.2 Consumer actions: none.

| Check | Before (0.6.1, 78f9821) | After |
|---|---|---|
| `npm test` | 1336 pass / 0 fail | 1336 pass / 0 fail |
| `tsc --noEmit` | clean | clean |
| `opennextjs-cloudflare build` | ok | ok |
| `wrangler deploy --dry-run` | 9870.65 KiB / gzip 2468.04 KiB | 9871.46 KiB / gzip 2467.83 KiB |

## Screens (`shots.mjs`, `diff.mjs`)

Local `next start` (:3157, local Postgres with places, demo session) for landing, sign-in, `/k/demo`, `/privacy`, `/terms`, Insights, Kit, Edit kit, Edit profile (top and Location); `PITCHKIT_DEV_MEMORY_PITCHES=1 next dev` (:3158) for Pitches and the pitch page. Chromium and WebKit, 1440×900 and 390×844, full page. 48 shots: 44 identical to the pixel (`diff-result.txt`). The 4 Pitches shots differ only because the pitch link's random slug differs between server runs (a shorter slug lets the open-link icon sit on the same line; `diff-11-pitches-chromium-390.png`). The pitch page itself is identical.

## Combobox fixes (`combobox.mjs`, `combobox-result.txt`)

City search held back 1.5 s: "york" + Enter while loading keeps "york", nothing picked; Enter after the results picks York, Pennsylvania. Touch (390): clear hit area 44 × 44 (probe reads 45 with its half-pixel steps), drawn ✕ 24 × 24 as before; a tap on the text keeps the value; a tap on the ✕ clears.

## City after Tab from State (`city-tab.mjs`)

0.6.2 did not change it. WebKit 390×844: City bottom 853 vs the dialog body's visible bottom 842 (11px under, body not scrolled; Chromium scrolls 11px). Fixed locally in `components/kit/location-fields.tsx` (focus in the fieldset → `scrollIntoView({ block: "nearest" })`): 0px in both engines at 1440×900, 1440×760, 1280×720, 390×844, 390×664 (`city-tab-after.txt`, `city-tab-webkit-390x844-before.png` / `-after.png`).
