# Shell C report (2026-12-13)

**PR:** https://github.com/thewhatmatters/pitchkit/pull/108 (draft), head: see PR.
**Preview:** http://Bos-Mac-mini.local:3113 (Orca terminal "shell-c dev :3113", kept open). Sign in with Continue with Instagram (demo), then `/insights?history=sample`; flags `?state=first|long|offline`, `?grid=pulling`, `?view=insights|pitches|account|edit`, `&range=7d|30d|90d|year`.

## Checks
- `npm test` 545/545, `tsc` clean, `next build` ok, OpenNext build ok, `wrangler deploy --dry-run` **9,605.58 KiB / gzip 2,411.39 KiB** (includes #107; main before #107 was 3,024.54).
- Workers Builds on the PR: pass.
- Playwright Chromium + WebKit, 17 screens × 1440/1024/1023/390/320: sideways overflow 0, console errors 0. Axe (experimental `label-content-name-mismatch` enabled): 0 in Chromium and WebKit. The one axe exception, WebKit only: rule `aria-command-name` on `[data-base-ui-focus-guard][role=button]` (Base UI focus guards get role=button on Apple WebKit for VoiceOver; upstream advice https://github.com/mui/base-ui/issues/5237). It lives in `withoutWebKitFocusGuards` in `artifacts/app-shell-c/verify/shots.mjs`; every other rule and element stays on, Chromium has no exception. The Share popover is proven by keyboard in both engines (`popover-keyboard.txt`).
- Keyboard: skip link first, Enter → next Tab is the Today tab; rail controls then tabs; arrows move between tabs. Reduced motion: StickyHeader swap instant (only button colour transitions remain).

## WMDS gaps and stand-ins
- Stand-ins left: none. Pin `f70d4ef` (#164 head, not merged): final repin pending.
- Popover keyboard (both engines): Enter opens with focus on Close; Tab (WebKit Option+Tab) visits the link field, Copy link, Email a brand, Add to bio, then leaves to Open and the popover closes; Shift+Tab from the first control returns focus to Share but leaves the popover open (closes on Escape or outside click); Escape closes and returns focus to Share.
- Reported and fixed in #164: Tab `end` label-in-name, AppShell height.

## Locked-range copy (Randy: free keeps saving)
- `RANGE_LOCK_NOTE` "Pitchkit keeps saving your numbers. Weeks older than a month open with 90 days or Year, on Pro."
- `RANGE_LOCK_OPEN_NOTE` "90 days and Year are Pro. They are open to everyone for now."
- Enforcement switch: `rangeOpen` in `lib/insights-range.ts` (returns true; no plan read).
- Retention: nothing prunes or skips by plan or age (cron batch SQL filters only disconnected/dead tokens; `account_daily`/`account_monthly` deleted only by the full erase). Pinned by `lib/shell-c.test.ts`.

## Open questions for Product Designer (safe reading built)
1. Pitches Free offer would gate: working list for everyone + Pro tag.
2. Pitches headline "has opened theirs" breaks the opens rule; pitch cards kept as today (opens line with country/device/sections).
3. Copy counts ("Link copied 3 times") need a new tracked field: meta line shows the look only.
4. Edit kit "Show on your kit" toggles and "Name on your kit" do not exist: the rail opens the existing editors; per-editor saves, so Done/Preview instead of Save/Cancel.
5. Story card and QR code: not built.
6. Kit offline vs the lock (disconnect → Connect screen, /k 404): offline state is preview-only.
7. Change email and a Pro purchase button: not built.
8. Strip menu button: ⋯ IconButton plus the name as a button.
9. "Follow up with <brand>" Do next row: left out (waiting-on-you).
10. Insights chart: the existing 30-day line chart, not range-driven bars; desktop refresh-failed and long-content not drawn; refresh failed has no stored signal.
11. Reading chip uses Badge status `active` (no info status on Badge).
12. At 320 WMDS Tab moves Pitches into "More".

## docs/QA.md
- Changed rows: IN-1, IN-2, IN-6, IN-8, HI-1..3, PK-1, PK-9, AS (heading) AS-1, AS-3, AS-4.
- Added: SH-1..SH-7 (shell C).

## Not tested
- Live data / Randy-only flows (real Instagram connect, switch Instagram, email sign-in with Supabase): the shell only changes where Account lives; the routes are unchanged.
- Delete account and Disconnect confirms were opened, not executed, on the demo.
- Workers preview URL (tested on `next dev`).

## QA round 1 (PR #108 at 557c11a) — fixes

Checks for each item are in `verify/` (`shots.mjs` overflow on every scroll container, `focus.mjs`, `align.mjs`, `probe.mjs`); results in `results-*.json`, `focus-checks.txt`, `align-checks.txt`.

| # | Item | Before | After |
|---|---|---|---|
| 1 | Range control at 320 | AppShell scroller +25px at 320, +5px at 340 (my old probe read only the document, which does not scroll in AppShell: the page scrolls inside AppShell's own scroller) | 0px at 320/340/360/390, both engines; phone control fills the column (272px in 272px at 320), labels 7d / 30d / 90d / 1y under 360px with the full names as accessible names, lock icons kept; items are 40px with WMDS's 44px coarse-pointer tap area (`pointer-coarse:after:h-11`) |
| 2 | Edit kit focus | body after Enter on Edit and after Done | Edit → "Look" heading (desktop) / "Edit your kit" bar (phone); Done → rail Edit (desktop) / Kit menu (phone); Preview and Back to editing on phones land on the control that remains |
| 3 | AS-3 focus | QA read focus after `page.reload()`; the query is dropped on first view, so after reload there is no Notice by design | Before reload: refusal Notice focused (`div "@x wasn’t connected"`) in both engines at 1440 and 390; cancelled note in `role=status`, not focused (as on main). QA.md AS-3 now says so |
| 4 | `?menu=open` hydration error | Hydration failed, both engines | Menu opens after mount; 0 console errors (also swept as a screen) |
| 5 | Stat labels / figures | ER label 8px low; figures 20px apart at 1024 and 320 (wrapped labels) | 0px at 1440/1024/390/320: the formula tooltip moved from the label row to the Engagement rate context line (still on that Stat); four-up only from 1200px (two-up at 1024–1199 beside the rail), one column under 360px |
| 6 | Refreshed vs tabs | +6px | 0px (row centred) |
| 7 | Live chip vs name | +4px | 0px (chip on the name's line) |
| 8 | See what drove it | text 20px in | 0px (WMDS TextLink, 44px tall) |
| 9 | Tab labels 12px in from the column edge | WMDS Tab padding | unchanged; for Product Designer |
| 10 | Strip Copy kit link at 320 | 56px, two lines | 48px, one line: "Copy link" under 360px and Share icon-only there (name kept) |
| 11 | Empty band under Do next | last row border + numbers border 33px apart | last row has no border (one rule) |
| 12 | Delete my data | 85×20 | 169×48 (WMDS Button ghost lg) |
| 13 | CopyField confirmation | QA.md IN-8 named the toast | IN-8 corrected (rail field confirms inline "Copied"; strip, Do next and Account toast). **WMDS gap:** CopyField's copied state is not announced (its `role=status` line only carries the fallback hint; "Copied" is a button-label change). Reported, not worked around. Also: the http preview is not a secure origin, so every copy there falls back. |
| 14 | HI-2 empty state | not reachable | `/insights?view=insights&history=empty` (preview builds only) |

Sign-in (SI-5, code step): unchanged by this PR (`git diff origin/main -- app/signin components/sign-in-layout.tsx components/email-sign-in.tsx app/auth lib/email-signin.ts` is empty). On a `next dev` with `PITCHKIT_DEV_CONNECT_PREVIEW=1`, QA reaches them with `/signin?preview=signin[&step=code&state=sending|verifying|wrong|expired|resend|limit][&error=…]` (docs/QA.md Dev setup).

Alignment notes against the artboards: 5–8 and 11 now match the artboards (shared label/figure lines, chip on the name line, link on the column edge, one rule). 9 does not (the artboard has tab text on the edge). 10 differs at 320 only (the artboard shows the full label at 390).

## QA round 2 (a7032d7): range labels, truncation sweep, dates by zone

**Range control.** Cause: the short labels switched on a 360px *viewport* while the control stretched four equal items across the column, so each item had 67px at 320 and the lock + "90d" needed about 81px; above 360 the full labels needed ~440px in a ~290–380px column. Fix: on phones the control hugs its labels at WMDS `lg` (44px track; items 40px with WMDS's 44px coarse-pointer tap area), and a container query on its wrapper picks the labels by the space the control has: full labels from a 26rem (416px) column, else 7d / 30d / lock 90d / lock 1y (the full names stay the accessible names). Measured (`range-r2/measurements.txt`, both engines identical): 320–430 → 263px control in a 272–382px column, items 48 / 59 / 83 / 69px, all labels whole; 768 → full labels, 355px in 704px; 1024 and 1440 (desktop tab row) → 315px, full labels. Full labels need ~361px, so they switch on with ≥55px to spare. Before: `range-r2/before-*.png` (QA's); after: `range-r2/range-after-*.png`. No WMDS gap needed. Option for Product Designer, not built: one lock beside or under the control instead of a lock inside "90 days" and "Year".

**Truncation sweep** (`verify/trunc.mjs`, `truncation-checks.txt`): every visible element that clips text (ellipsis or overflow hidden) with scrollWidth > clientWidth is a FAIL when it sits in a SegmentedControl item, Tab, Button/link or Badge, at 320, 340, 359, 360, 375, 390, 414, 430, 768, 1023, 1024 and 1440 in Chromium and WebKit over 16 screens (Share open included). Visually hidden text (sr-only) is skipped. Allowed by design and marked `data-allow-truncate`: the strip's name and live line (spec: Long content). Everything else that truncates is listed as INFO. On a7032d7 it fails the range control at 320, 390 and 430 ("90 days90d" +16/+23/+13px, "Year1y" +3px).

**Dates by zone** (`verify/tz.mjs`, `tz-zoned.txt`; instants via preview `?state=midnight` = 23:30 UTC and `?state=midnight-early` = 00:30 UTC):

| Place | Server / first render | After hydration | Verdict |
|---|---|---|---|
| Tab row "Refreshed" | "N min ago" / "N h ago" from the server clock; older: UTC day | relative: same; older: day in the owner's zone (Auckland Nov 30 23:30Z → Dec 1; LA Dec 1 00:30Z → Nov 30) | zoned after hydration |
| Today "Tuesday's Reel…" | UTC weekday | owner's weekday (Auckland 23:30Z Friday → Saturday; LA 00:30Z Friday → Thursday) | zoned after hydration |
| Account "connected Aug 1" | UTC day | owner's day | zoned after hydration |
| Old owner-chrome "refreshed Sep 2, 12:00 PM" (not shown in the shell) | UTC clock | owner's clock | zoned after hydration |
| Pitch "last Tue 14:02" | UTC (server line) | owner's zone (unchanged from main) | already correct |
| Week labels "Aug 28 to Sep 3" | UTC days | unchanged | stays: weeks are built from account_daily's UTC days |
| Post dates in Recent proof (`formatPostedAt`) | UTC day | unchanged | same as main and the public kit; listed, not changed |

All 36 zoned assertions pass in Chromium and WebKit with the browser in Pacific/Auckland, America/Los_Angeles and UTC; 54 hydration runs have no errors.

What the truncation sweep catches besides the range control (INFO, all at the final head): the strip and rail name and live line under Long content (intended); and the first-sync Progress label "Reading posts. Audience and reach come next." is cut by WMDS Progress's own single-line label at narrow widths (14 screen × width runs). It is not a control, so it is INFO, not a failure; options are a shorter label or a Progress label that wraps (WMDS).

## QA round 3 (3117255)

- **Range targets.** The radios are drawn 40px high on phones, but WMDS SegmentedControl adds a 44px touch target on coarse pointers (`pointer-coarse:after:h-11`, centred on the item). Measured with `elementFromPoint` above and below each radio under a touch context (`verify/tap.mjs`, `tap-checks.txt`): 44px tap height for all four items at 320, 390, 768 and 1023 in Chromium (isMobile + touch) and WebKit (touch). No change needed; QA.md IN-2 says how to measure it.
- **First-sync progress.** WMDS Progress keeps its label on one line (`min-w-0 truncate`, no wrap prop): **WMDS gap (label wrap)**, not overridden. App fix with Progress's own props: label "Reading your posts" (fits at 320) and "Audience and reach come next." on Progress's wrapping status line (`timeLeft`, also in the bar's `aria-valuetext`: "Working…, Audience and reach come next."). After: `progress-320-after.png`. The truncation sweep now fails any cut text that is not marked `data-allow-truncate` (only the strip and rail name/address, spec'd Long content), with no INFO exemption, and passes on every screen.
- **Today weekday sentence** on demo data: `/insights?state=midnight` (or `state=midnight-early`): a post two days ago at 23:30 / 00:30 UTC with 3× typical reach, so Today reads "Friday’s Reel is already at 3 times your typical reach…" (weekday follows the browser's zone after hydration).

## Product Designer's answers (round 4)

| # | Point | Done |
|---|---|---|
| 1 | Pitches Pro line | "Pitch links are Pro. They are open to everyone for now." (`PITCHES_PRO_OPEN_NOTE`, beside the range notes in `lib/copy.ts`), shown under the pitches with the same lock + Pro tag line as the range note (`ProNote`). QA.md PT-6. |
| 2 | No copy counts | Confirmed: no "You last copied…" anywhere (no copy tracking exists); the rail meta line is the look plus "This is exactly what brands see." |
| 3 | Chart vs range | Follows the range when stored days cover it, else shows what it has and says so. Weeks beyond 30 days are stored (account_daily, two years read), so following the range is the honest default: the chart uses the range's stored days and is titled "Reach, last 7 days / 30 days / 90 days / year". Where the stored days don't reach back that far (Year on a young kit, or a KV-only kit without account_daily), it shows Instagram's last 30 days titled "Reach, last 30 days"; 7 days on the Graph series is its last 7 days. `chartSeriesForRange` (tested); `verify/chart.mjs` checks the titles. QA.md IN-3. |
| 4 | Deltas / refresh failed | As built: a change shows only when both windows are complete; there is no stored refresh-failed signal and nothing is shown for it. |
| 5 | Reading chip | Badge status `active` is not green: Live is rgb(197,229,192) on green text rgb(0,112,4); Reading is a 10% navy tint with navy text rgb(1,18,114); Offline is red. Kept `active`. QA.md SH-9. |
| 6 | Tabs at 320 | Fixed on WMDS 9e9050a: the empty desktop-only wrapper (Refreshed / range) no longer takes a box or the row's 16px gap below lg, and the tabs are WMDS Tab `md` (the default): 62 + 74 + 121 = 257px of the 272px column, versus 281px at `lg`. `verify/tabs.mjs`: all three tabs, no More, at 320, 340, 360 and 390 on Today, Insights and Pitches in Chromium and WebKit. QA.md SH-8. |
| 7 | 44px tabs | `md` tabs are drawn 36px and WMDS now gives `md`/`sm` tabs a 44px coarse-pointer tap layer: `elementFromPoint` measures 44px for every tab at 320–1440 in both engines (`verify/tabtap.mjs`). Desktop: drawn 36px at 1440 too; the artboard's tab row is taller (label centre about 24px above the 2px underline, so about a 48px tab), i.e. closer to `lg`. Tab has no per-breakpoint size, so lg-from-lg-up would need two tab lists or a media hook; not built, for Product Designer. |
| 8 | History | Option 2 only: no History tab, the week table under Insights, `?view=history` → Insights on Year. Nothing follows Option One. |

## Product Designer sign-off round (5ecedba)

| # | Point | Before → after |
|---|---|---|
| 1 | Phones edge to edge | **Stopped: WMDS gap.** AppShell has no option below lg: `appShellCanvasClasses` = `flex min-h-0 min-w-0 flex-1 gap-2 p-2` (the 8px grey margin on all sides) and `appShellSurfaceClasses` = `flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface shadow-soft-card` + `rounded-[var(--radius-surface…)]` (16px radius), applied at every width; `railBelowLg="strip"` does not change them. Needed in #164: with a `railStrip` below lg, canvas `max-lg:p-0` and surface `max-lg:rounded-none max-lg:shadow-none` (or a prop such as `insetBelowLg={false}`). Not overridden from the app. `verify/surface.mjs` measures it: left 8px, right 8px, radius 16px at 320, 390, 768, 1023 (fails until the pin). |
| 2 | Grey behind Pitches and Edit | Pitches' root used the kit pattern ground `bg-body` (rgb 248,248,248) behind the heading and the New pitch card; the Edit preview's contact notice sat on a `bg-body` band. Both now sit on the white surface (rgb 255,255,255). `verify/surface.mjs`: failed before on all three, passes after. (The card's inner form well is the WMDS card-body well, unchanged.) |
| 3 | Pitches heading | Was a visible PageHeader h1 "Pitches" + one grey line. Now the shell's visually hidden h1 "Pitches" (like Today and Insights), the serif sentence "One link per brand. You see when it is opened and what they looked at." and "Your own views are not counted." in small text (`PITCHES_SENTENCE`, `PITCHES_NOT_COUNTED`). One h1 per view. |
| 4 | Strip avatar → name | 40px → 12px (the name is a WMDS Button `layout="row"` with its 6px inset, beside the avatar at a 6px gap), resting and collapsed, both engines (`verify/stripgap.mjs`). |
| 5 | SH-5 wording | "<Weekday>’s post is already at …" (the demo post is a photo). |
| 6 | Tab height | md everywhere, no change. |
| 7 | Missing days inside a window | New sentence when a window is long enough but Instagram sent no numbers for some days: "Instagram sent no numbers for 3 of the last 90 days, so there is no 90-day total." (Year: "…for 2 days of the last year, so there is no total for the year."; singular "for 1 of the last 90 days"). Not enough days keeps "Pitchkit shows your reach here once Instagram has sent a full window of days." Reach keeps the dash, the chart its hatched band. `missingInWindow` + `insightsMissingDaysSentence` with unit tests; preview `?view=insights&history=sample&range=90d`; QA.md IN-3a. |
