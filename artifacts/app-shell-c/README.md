# Shell C "Kit rail": verification evidence

Branch `feat/app-shell-kit-rail` (PR #108), WMDS `f70d4ef` (#164 head). Demo session on `next dev` with
`PITCHKIT_DEV_CONNECT_PREVIEW=1 PITCHKIT_DEV_MEMORY_PITCHES=1`, `&history=sample` for weeks. Files are
`<Screen>-<width>-<engine>.png` (viewport) and `…-end.png` (scrolled to the end). Committed here: Chromium
at 1440 / 1024 / 390 / 320 and WebKit 390; the full set (1440, 1024, 1023, 390, 320 × Chromium + WebKit,
plus `-end`) was captured locally.

- `results-chromium.json`, `results-webkit.json`: per screen and width: sideways overflow (0 everywhere),
  console errors (0), axe violations (0 in both engines; WebKit runs with the one documented exception in
  `verify/shots.mjs` `withoutWebKitFocusGuards`, see mui/base-ui#5237).
- `popover-keyboard.txt`: the Share popover by keyboard in Chromium and WebKit.
- `verify/`: the scripts (`shots.mjs`, `keys.mjs`, `popover-keys.mjs`).
- `keyboard-pass.txt`: tab order, skip link, arrow keys, reduced motion.
- `reduced-motion/`: Today with `prefers-reduced-motion: reduce`.

## Against the artboards

| Screen (artboard) | Status | Differences |
|---|---|---|
| Today first run (C Kit Rail Desktop / Phone), `?state=first` | Built | Sentence uses the real 30-day reach. "Set your rates" opens the free rates editor (no "$9 a month"). Status chip is the WMDS Badge status pill. Rail meta line has the look only (no copy counts). Kit URL shows the full origin. |
| Today returning (C Today Returning) | Built | Hot-post sentence only when a post this week is at 2× typical reach; else 7-day reach. No "Turn this week into a story card" row, no "This week's posts" list. "Posts this week" counts posts in the last 7 days. |
| Insights (C Insights Tab, C Insights Scrolled Phone) | Built | The chart is the existing 30-day reach chart (line, fixed 30 days), not range-driven bars; Audience and Recent proof stay as today. Range control sits in the tab row on desktop and above the sentence on phones. |
| History option 2 (C History Option Two Range) | Built | Week table under Insights; reach "—" for a week with a missing day. Lock note copy is Randy's retention decision (see below). |
| Pitches (C Pitches On Pro) | Existing list in the shell | Same pitch cards as today (opens line incl. country, device and sections), no table layout, no serif headline. Pitches Free offer not built (would gate). |
| Account (C Account) | Built | No Change email; Plan row shows Free with no buy button; Danger zone is the existing control. |
| Edit kit (C Edit Kit Desktop / Phone) | Built, different | Rail = Look + section buttons opening the existing editors + Done / Preview (saves happen per editor, so no Save changes / Cancel); right side is the kit in edit mode, not a scaled preview card; no "Show on your kit" toggles or "Name on your kit". Phone: edit bar + the kit, not a full-screen form. |
| Share (C Share Popover / Sheet) | Built | Copy link, Email a brand, Add to your Instagram bio; no story card, no QR. Row lists use Button `layout="row"` (no leading icons). |
| Kit menu (C Kit Menu Sheet Phone) | Built | Rows without leading icons (row layout). |
| Empty, first sync (C Empty No History), `?grid=pulling` | Built | Progress is indeterminate ("Working…"); while-reading rows: intro (when missing), look. |
| Kit offline (C Kit Offline), `?state=offline` | Preview only | A real disconnect still lands on the Connect screen and 404s the kit (AGENTS lock); open question. |
| Refresh failed (C Insights Refresh Failed Phone) | Not built | No stored "poll failed" signal to drive it; the existing token banners (expiring / dead) show instead. |
| Long content (C Long Content Phone), `?state=long` | Built | Name and address truncate; at 320 the tab row moves Pitches into WMDS Tab's "More". |
| Loading on tab switch (not drawn) | n/a | Tabs switch client-side with data already loaded; Refresh shows skeleton numbers + chart loading. |
