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
