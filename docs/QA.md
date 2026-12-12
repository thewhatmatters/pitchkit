# Pitchkit QA checklist

**Docs:** [README](../README.md) · [AGENTS](../AGENTS.md) · [DATA](../DATA.md) · [V1 plan](./V1-PLAN-2026-12.md)

Every user flow, with steps and the expected result. QA Engineer runs the affected sections on every Pitchkit PR before Randy sees it, and the whole list before a release. Product rules live in [AGENTS.md](../AGENTS.md) and [DATA.md](../DATA.md); where this file disagrees with them, they win and this file gets fixed.

## How to run it

- **Two widths, every check.** 1440×900 desktop and 390×844 phone (touch, `isMobile`). A check passes only when it passes at both. Rows marked *(desktop)* or *(phone)* run at that width only.
- **Two engines for layout and scrolling.** Chromium for the run; WebKit (Safari) again for anything in [X. Every page](#x-every-page) and any scroll container, since headless Chromium hides scrollbars.
- **Look, don't assume.** For each page: what is on screen, the console (no errors), and failed network requests (none except expected 4xx).
- **Evidence.** One screenshot per row that fails, named `<id>-<width>.png` (e.g. `SI-4-390.png`), plus the URL and console output.
- **Report.** One line per failing row: `<id> <width> — what happened` (expected is in this file).

### Who can run what

| Mark | Meaning |
|---|---|
| (none) | QA runs it on live https://pitchkit.app with no account, or on a PR preview / `next dev`. |
| **QA-acct** | Needs a signed-in **QA test email account** (never Randy's). A sign-in that sends an email needs Chief of Staff's OK first. |
| **Randy-only** | Needs a real Instagram Professional login. Randy runs it, or QA runs it on a `next dev` preview flag where one exists (named in the row). |
| **Dev** | Dev preview flag, `next dev` only (production ignores `?preview=`). |

### Rules

- Never sign in with Randy's email or Instagram. Never change live data (no hide/restore, profile, pitches, disconnect or delete on a real kit). Destructive rows run on a test account or a preview build.
- Don't open live pitch links (`/k/<handle>/<slug>`) of real creators: views are counted. Use `?preview=1` as the owner, or the seed demo.
- Dev previews: `PITCHKIT_DEV_CONNECT_PREVIEW=1 next dev` for `/signin?preview=connect…`; `/signin?preview=signin&step=code&state=sending|verifying|wrong|expired|resend|limit`; `/settings?preview=settings&error=oauth_account_connected&handle=…`; `/insights?view=pitchkit&contact=offer|offer-long`; `/k/demo?sample=kit|pitch&theme=paper|studio|report`. In the code-step preview, `000000` is a wrong code and `111111` an expired one.

---

## X. Every page

Run on every page a change touches, at both widths.

| ID | Steps | Expected |
|---|---|---|
| X-1 | Load the page. Read `document.documentElement.scrollWidth` and `clientWidth`. | Equal. No sideways scroll or scrollbar at 1440 or 390. |
| X-2 | For every scroll container (dialogs, sheets, carousels, lists) where the content fits. | `scrollHeight == clientHeight` and `scrollWidth == clientWidth`; no phantom scrollbar in WebKit. |
| X-3 | Open devtools console, reload. | No errors, no hydration warnings, no failed requests other than expected 401/404. |
| X-4 | Measure each row (headers, toolbars, tab strips, list rows, form rows) with `getBoundingClientRect` (helper: QA's `align.js`). | Controls and their icon/text share one centre line; columns share a left edge. Any offset over 1px is a bug (report the numbers). |
| X-5 | Tab through the page from the address bar. | Every control reachable, in visual order, with a visible focus ring. No focus on hidden or off-screen items. |
| X-6 | Zoom to 200% (desktop). | Nothing cut off or overlapping; X-1 still holds. |
| X-7 | Emulate `prefers-reduced-motion: reduce`. | No auto-moving content (carousel autoplay, brand marquee wraps instead). |
| X-8 | Check headings and landmarks (axe or the a11y tree). | One `h1`; `main` landmark; every input labelled; images have alt (decorative ones empty alt). |
| X-9 | Text contrast on each theme (paper, studio, report, light, dark). | Body text ≥ 4.5:1, large text and UI ≥ 3:1. |
| X-10 | Footer links: Privacy, Support. | Privacy opens `/privacy`; Support shows the support address. |

## SI. Sign in: email step (`/signin`)

| ID | Steps | Expected |
|---|---|---|
| SI-1 | Open `/` signed out. | Redirects to `/signin` keeping the query. Desktop: form column + sample kit on the right. Phone: form only, no sample kit, no "See a sample kit" link. |
| SI-2 | Open `/insights`, `/settings` signed out. | Both land on `/signin`. |
| SI-3 | Look at the form. | Pitchkit mark, serif headline "A media kit that keeps itself up to date.", email field (placeholder `you@example.com`, labelled), "Email me a code", note "We'll send a 6-digit code and a sign-in link. No password." |
| SI-4 | Submit empty. | Browser's own required-field message on the field; focus on the field; no request sent. |
| SI-5 | Type `foo`, `foo@`, `foo@bar`, `a b@c.com`, then submit each with the button. | `foo`, `foo@`: the browser's own email message, no request. `foo@bar`, `a b@c.com`: the server refuses (no email sent) and "Enter a valid email address." shows in the card, tied to the field (`aria-describedby`). Never the code step. |
| SI-6 | Type a bad email and press **Enter**. | Same as SI-5: Enter submits what the field shows. |
| SI-7 | Leading/trailing spaces and capitals: ` QA@Example.com `. **QA-acct** | Accepted; code step shows `qa@example.com` (trimmed, lower case). |
| SI-8 | Type a valid email, press **Enter**. **QA-acct** | Same as pressing the button: button shows "Sending your code…", then the code step (SC-1). |
| SI-9 | Let the browser **autofill** the email (or set the value without an `input` event), then press Enter, then the button. **QA-acct** | The autofilled value is sent; no "Enter a valid email" for a visibly filled field. |
| SI-10 | Double-click "Email me a code". **QA-acct** | One request, one email. |
| SI-11 | Send codes until the limit (Dev: `?preview=signin&step=code&state=limit`, or an email containing `limit` in preview). | "Too many codes sent…" with the reset time; button usable again after it. |
| SI-12 | With JavaScript off, submit a valid email. **QA-acct** | The no-JS form still works (303 to `?step=code`). |
| SI-13 | `/signin?error=<code>` for each of `oauth_state`, `oauth_exchange`, `oauth_me`, `personal`, `oauth_poll`, `persist`, `oauth_account`. | Each shows its own plain message; `personal` shows the Professional (Business or Creator) copy. No stack trace or raw code on screen. |
| SI-14 | `/signin?deleted=1`. | "Your account was deleted." toast once; reload does not show it again. |

## SC. Sign in: code step

Live rows need **QA-acct**; every state also runs on **Dev** `/signin?preview=signin&step=code&state=…`.

| ID | Steps | Expected |
|---|---|---|
| SC-1 | Arrive on the code step. | Same page (no reload), URL `?step=code`. Title "Check your email", "We sent a 6-digit code to **<email>**", 6 cells drawn 3 · 3, focus in the first cell. |
| SC-2 | Type 6 digits one at a time. | Each lands in the next cell; auto-submits at the 6th ("Signing in…"). |
| SC-3 | Paste `123456`, and ` 123 456 ` with spaces. | Fills all 6 cells and submits; spaces ignored. |
| SC-4 | Paste or type letters. | Ignored; cells stay digits only. |
| SC-5 | Backspace across cells, arrow keys. | Deletes back one cell; arrows move between cells. |
| SC-6 | Wrong code (Dev `000000`). | Error state on the cells and "That code didn't match. Check the 6 digits and try again."; focus stays in the input; can retype. |
| SC-7 | Expired code (Dev `111111`). | "This code has expired. We can send you a new one." with **Send a new code**. |
| SC-8 | Resend button right after arriving. | Disabled with a 60 s countdown; at 0 it enables and announces "You can resend the code now." |
| SC-9 | Press **Resend code** at 0. | "Sending…", new code sent, countdown restarts at 60. |
| SC-10 | Press **Use a different email**. | Back to the email step with the old email in the field (editable); URL drops `?step=code`. |
| SC-11 | Phone: open the code step. | Numeric keyboard (`inputmode=numeric`), `autocomplete=one-time-code` so iOS offers the code from Mail/Messages. |
| SC-12 | Reload on `?step=code`. | Still a usable state (code step with the email, or back to the email step), never a blank or broken page. |
| SC-13 | Correct code. **QA-acct** | Lands on the Connect Instagram dialog (CI) for a new account, `/insights` for one with a kit. |
| SC-14 | Open the emailed sign-in link instead. **QA-acct** | `/auth/email/confirm` → "Finish signing in to Pitchkit." → same landing as SC-13. Opening it in another browser works or shows the device message, not an error page. |
| SC-15 | Screen reader (VoiceOver) on the code input. | Read as "Sign-in code, 6 digits", one field (not six); errors announced. |

## CI. Connect Instagram dialog

Shown to an email account without a kit. **QA-acct** live; **Dev** `PITCHKIT_DEV_CONNECT_PREVIEW=1`, `/signin?preview=connect`.

| ID | Steps | Expected |
|---|---|---|
| CI-1 | Open it. | Dialog "Build your live media kit", benefit carousel "What you get", Platforms list with Instagram + **Connect**, the disclosure ("We only use your public posts and Instagram Insights…") before the button. |
| CI-2 | Carousel **Next slide** through every slide, then **Previous slide** back to the first. | Each press moves one slide both ways; Back is never stuck; first slide disables Previous, last disables Next (or wraps, consistently). |
| CI-3 | Repeat CI-2 after resizing the window (1440→900→1440) and on phone after rotating. | Still moves one slide each way (the scaling dialog must not leave stale snap points). |
| CI-4 | Swipe the carousel on phone; arrow keys with it focused on desktop. | Moves one slide; page does not scroll sideways. |
| CI-5 | X-1 and X-2 inside the dialog. | No sideways scroll on the page or inside the dialog; no horizontal scrollbar under the carousel. |
| CI-6 | Tab through the dialog; press Esc. | Focus stays inside; Esc closes (or the dialog is not dismissible, consistently, with a visible way out). |
| CI-7 | Press **Connect**. | "Opening Instagram…", then Instagram's authorize page with only `instagram_business_basic` + `instagram_business_manage_insights`. |
| CI-8 | Cancel on Instagram's page. **Randy-only** | Back on the dialog with a message in the Instagram row and "Press Connect to try again."; no session for a kit. |
| CI-9 | Generic error (`&error=oauth_exchange`). **Dev** | Error text inside the Instagram row (13px, full width of the box on desktop); carousel still shown. |
| CI-10 | Returning variant after Disconnect (`&returning=1`, `?disconnected=1`). **Dev** | "Connect Instagram to bring your kit back"; "Instagram disconnected" success Notice once. |

## IG. Connect, disconnect, reconnect, switch

All **Randy-only** (real Instagram Professional), unless marked Dev. Use a test Instagram, never Randy's main kit, for disconnect.

| ID | Steps | Expected |
|---|---|---|
| IG-1 | Connect a Professional Instagram for the first time. | Skeleton loading, then `/insights` with real numbers. `/k/<handle>` is public right away. |
| IG-2 | Connect a **Personal** Instagram. | `/signin?error=personal` with the Professional copy; no kit. |
| IG-3 | Account settings → **Disconnect Instagram…**. | AlertDialog "Disconnect Instagram?", focus on **Keep connected**; it names removing Pitchkit in Instagram's settings and links Delete account instead. |
| IG-4 | Press Keep connected. | Dialog closes, focus back on the trigger, nothing changes. |
| IG-5 | Press **Disconnect Instagram**. | "Disconnecting…", then the Connect screen returning variant with the "Instagram disconnected" Notice once; `/k/<handle>` 404s; still signed in. |
| IG-6 | Reconnect the **same** Instagram. | Same handle and URL, history, intro, rates, pitches and hidden posts back; `/k/<handle>` live again. |
| IG-7 | Reconnect after renaming on Instagram. | Offer **Update kit URL to @{new}** (default keep, warns old links stop working); keep = old URL works; update = new URL, old 404s, `-2` on collision. |
| IG-8 | Disconnect, then connect a **different** Instagram. | New kit from zero at its own handle (`-2` on collision); old `/k/<old>` 404s; no contact email (offer banner appears again). |
| IG-9 | Disconnect the new one, reconnect the first. | First kit comes back with its history, profile, rates, pitches; second is parked (404). |
| IG-10 | While connected, connect a different Instagram (also Dev `/settings?preview=settings&error=oauth_account_connected&handle=x`). | Lands on `/settings`; Notice at the top of Account settings, focused, `role=alert`, names @x and "Disconnect it below first". Never shown in the first-connect dialog. |
| IG-11 | Connect an Instagram that belongs to another Pitchkit account (also Dev `/signin?preview=connect&returning=1&error=oauth_account_taken&handle=x`). | Carousel swapped for the refusal Notice (focused, `role=alert`, names @x, says nothing about the other account); button reads **Connect a different Instagram**. |
| IG-12 | Leftover cache/session from an earlier account (old `pitchkit_session`, KV `demo` leftovers) then connect. | Connect succeeds for the right handle; never refused or signed into `demo` because of leftover data. |
| IG-13 | Refresh on Insights; token expired. | Reconnect banner; public kit keeps the last snapshot. |

## IN. Insights (`/insights`)

**QA-acct** with a kit, or **Randy-only**. Demo: stub build `demo` session.

| ID | Steps | Expected |
|---|---|---|
| IN-1 | Open `/insights`. | Header: PitchKit label, segmented control (Insights · PitchKit · History · Pitches), Avatar. URL changes per segment without a full reload; selected pill moves. |
| IN-2 | Stats. | Four Stats (followers, Engagement rate, reach, saves). Spelled "Engagement rate" (never "ER"); its info tooltip shows the formula. Missing reach → Engagement rate hidden, not a fallback. |
| IN-3 | Reach chart and Audience. | Chart from real series; thin/zero series → "No data" empty band, not zeros. Audience empty → "No audience data yet". Both empties can show at once. |
| IN-4 | Recent proof tabs. | Read-only, no kebab. Six posts, saves then reach then likes. |
| IN-5 | Refresh. | Header + chart loading state, then data; no layout jump. |
| IN-6 | Avatar menu. | Account settings, Share kit, Disconnect Instagram…, Sign out. Keyboard: Enter opens, arrows move, Esc closes and returns focus. |
| IN-7 | Sign out. | No confirm; lands on `/signin`; `/k/<handle>` still public; `/insights` now redirects to `/signin`. |
| IN-8 | Share kit. | Copies `https://pitchkit.app/k/<handle>`; toast with title + description. |

## HI. History (Insights → History)

| ID | Steps | Expected |
|---|---|---|
| HI-1 | Open History. **QA-acct** | Follower/reach history from stored days only; partial months marked; no invented trends or deltas. |
| HI-2 | New account (< 2 months). | Honest empty state, not zeros. |
| HI-3 | Phone. | Charts fit (X-1), axis labels readable. |

## PK. Your Pitchkit (owner kit editor)

**QA-acct** with a kit; **Dev** `/insights?view=pitchkit&sample=kit` for display.

| ID | Steps | Expected |
|---|---|---|
| PK-1 | Open PitchKit. | Kit in its theme, edit mode: Edit buttons (profile, rates, brands, contact), "From Instagram" badges, "Only you see this" cards for missing pieces. Owner bar: theme control, Preview, Share kit (phone: Share icon top, Theme/Preview bottom bar). |
| PK-2 | No contact email, email account: banner (Dev `&contact=offer` and `offer-long`). | "Brands can't reach you yet" with **Use {sign-in email}** and **Use a different email**. Long emails wrap inside the banner (X-1). |
| PK-3 | Press **Use {email}**. | "Saving…", then saved toast; banner gone; contact shows that email. Nothing saved before the press. |
| PK-4 | Press **Use a different email**. | Contact sheet opens with the field focused; invalid email refused; valid saves. |
| PK-5 | Legacy Instagram-only account. **Randy-only** | Plain **Add your email** banner. |
| PK-6 | Edit profile / rates / brands. | Sheet (side on desktop, bottom on phone); save → "Saved" toast and the kit updates; Cancel discards; Esc closes and returns focus. Rates: suggested range owner-only; Story locked until 14 days of Stories. Brands max 8, result label max 24. |
| PK-7 | Hide a post from kit, then Undo / Restore. | AlertDialog confirm, toast with Undo; "N shown" count updates; public kit drops/regains it after reload. |
| PK-8 | Theme switch paper/studio/report. | Kit repaints; public kit matches after reload. |
| PK-9 | Preview. | Visitor view with "Back to editing"; no edit marks. |

## PT. Pitches

**QA-acct**; **Dev** `PITCHKIT_DEV_MEMORY_PITCHES=1 next dev`.

| ID | Steps | Expected |
|---|---|---|
| PT-1 | New pitch: brand, note, valid-until, optional quote. | Card appears with Preview, Copy link, Edit, Archive. Empty brand refused with a message. |
| PT-2 | Preview (`?preview=1`). | Pitch page with a "not counted" bar; no view counted. |
| PT-3 | Edit. | Dialog; form scrolls inside on phone; slug unchanged after save. |
| PT-4 | Archive → confirm → Restore. | Link 404s while archived, works after Restore. |
| PT-5 | Quote. | Pitch page shows "Quote for {brand}" with the total (creator's number or sum); no quote → kit rates under "Rates". |

## AS. Account settings (`/settings`, Avatar → Account settings)

| ID | Steps | Expected |
|---|---|---|
| AS-1 | Open it both ways. **QA-acct** | Dialog "Account settings": Connected Instagram, Reconnect Instagram, Disconnect Instagram…, Share kit link + Copy, Danger zone last. |
| AS-2 | Copy. | Copies the kit URL; toast. |
| AS-3 | Phone. | Dialog fits, scrolls inside, X-1/X-2 hold. |
| AS-4 | Esc / close. | Returns to Insights, focus back on the Avatar. |

## DA. Delete account

Only on a throwaway **QA-acct** or a preview build.

| ID | Steps | Expected |
|---|---|---|
| DA-1 | Danger zone → **Delete account…**. | AlertDialog "Delete your Pitchkit account?", focus on Cancel; copy never says "disconnect"; Delete disabled until the confirm word is typed. |
| DA-2 | Cancel. | Nothing changes; focus returns. |
| DA-3 | Confirm. | `/signin?deleted=1` + "Your account was deleted." toast; `/k/<handle>` 404s; parked kits gone; signing in with the same email starts from zero. |
| DA-4 | `/delete` signed out. | Meta-review page with the instructions; no delete without a session. |
| DA-5 | `/data-deletion/status?code=bogus`. | Plain "not found" state, no error page. |

## KP. Public kit (`/k/<handle>`)

Live on `/k/demo` (seed) plus `?sample=kit|pitch&theme=paper|studio|report` on preview builds.

| ID | Steps | Expected |
|---|---|---|
| KP-1 | Open `/k/demo` signed out. | Identity (avatar, name, @handle, followers), Engagement rate / reach / saves when sourced, compact reach (demo: "No data" empty well), top 3 countries, posts (likes/comments only), contact link and past brands when set. No edit chrome. |
| KP-2 | Footer. | "Make your own kit" link to `/signin` for signed-out visitors only. |
| KP-3 | `/k/does-not-exist`, `/k/DEMO`, `/k/demo%20`, `/k/<disconnected>`. | Missing-kit 404 page (404 status), not someone else's kit. |
| KP-4 | Post images. | All load (no broken images); carousel shows first frame, video shows poster. |
| KP-5 | Past brands overflow. | Marquee only on overflow, pauses on hover/focus, wraps under reduced motion. |
| KP-6 | Pitch page `/k/<handle>/<slug>` (seed or `?preview=1` only). | Kit plus the brand's note, valid-until, quote/rates. Bad slug → 404. |
| KP-7 | Link preview. | `<title>` and Open Graph tags name the creator; image present. |

## A11Y. Keyboard and screen reader basics

Run once per release on sign-in, Connect dialog, Insights, PitchKit, Account settings, public kit.

| ID | Steps | Expected |
|---|---|---|
| A11Y-1 | Keyboard only through each flow end to end. | Completable without a mouse; visible focus everywhere; dialogs trap focus and return it on close. |
| A11Y-2 | VoiceOver (Safari) on each flow. | Buttons and inputs have names; status messages (sending, errors, toasts, refusal Notices) are announced once. |
| A11Y-3 | Touch targets on phone. | Every control at least 44×44px. |

## Regression list

Bugs found by hand before this checklist existed. Each must stay fixed.

| Date | Bug | Row |
|---|---|---|
| 2026-12-11 | Carousel Back stuck inside the scaling Connect dialog | CI-2, CI-3 |
| 2026-12-11 | Sideways scrollbar in the Connect dialog | CI-5, X-1 |
| 2026-12-11 | Switch to a different Instagram refused by leftover cache data | IG-12 |
| 2026-12-11 | Enter on the email step didn't send what the field showed | SI-6, SI-8, SI-9 |
| 2026-12-11 | Contact-email banner (use sign-in email / different email) | PK-2 to PK-4 |
