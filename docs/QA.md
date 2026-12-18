# Pitchkit QA checklist

**Docs:** [README](../README.md) · [AGENTS](../AGENTS.md) · [DATA](../DATA.md) · [V1 plan](./V1-PLAN-2026-12.md)

Every user flow, with steps and the expected result. QA Engineer runs the affected sections on every Pitchkit PR before Randy sees it, and the whole list before a release. Product rules live in [AGENTS.md](../AGENTS.md) and [DATA.md](../DATA.md); where this file disagrees with them, they win and this file gets fixed. Copy is quoted from `lib/copy.ts` with its typographic apostrophes (’).

## How to run it

- **Two widths, every check.** 1440×900 desktop and 390×844 phone (touch, `isMobile`). A check passes only when it passes at both. Rows marked *(desktop)* or *(phone)* run at that width only. Phones show bottom sheets where desktop shows dialogs.
- **Two engines for layout and scrolling.** Chromium for the run; WebKit (Safari) again for [X. Every page](#x-every-page) and any scroll container, since headless Chromium hides scrollbars.
- **Look, don't assume.** For each page: what is on screen, the console (no errors), and failed network requests (none except expected 4xx).
- **Evidence.** One screenshot per failing row, named `<id>-<width>.png` (e.g. `SI-4-390.png`), plus the URL and console output.
- **Report.** One line per failing row: `<id> <width> — what happened` (expected is in this file).

### Where each row runs

| Mark | Meaning |
|---|---|
| (none) | Live https://pitchkit.app signed out, a Workers preview, or Dev. |
| **Dev** | Local `next dev` with the preview flags (setup below). No email is sent and no live data changes. |
| **Demo** | Dev, signed in as the seed `demo` session (setup below). Covers display of Insights (and History), Kit and Edit kit with its dialogs, Pitches, Account and the Disconnect/Delete dialogs. |
| **Inbox** | Needs a real email inbox QA can read. Not available; on live, sign in with the QA test login instead ([QL](#ql-qa-test-login-fixed-code)). |
| **Randy-only** | Needs a real Instagram Professional login (and on live, email sign-in with Supabase + Hyperdrive). Randy runs it. |
| **Unit** | Production-data shaped; covered by the named unit test, not by hand. |

### Dev setup

1. `npm ci`, then `PITCHKIT_DEV_CONNECT_PREVIEW=1 PITCHKIT_DEV_MEMORY_PITCHES=1 npm run dev`, and open `http://localhost:3000` (other hosts must be added to `allowedDevOrigins` in `next.config.ts`, or pages don't hydrate).
2. `PITCHKIT_DEV_CONNECT_PREVIEW=1` turns on every `?preview=`; without it `/signin` on `next dev` is the Instagram-only page (no email form):
   - `/signin?preview=signin[&step=code&state=sending|verifying|wrong|expired|resend|limit][&error=…]`. The preview field starts filled with `noor@example.com`. An email containing `limit` is refused after its first send (until dev restarts); one containing `fail` never sends. Code `000000` is wrong, `111111` expired, any other code goes to `/signin?preview=connect`.
   - `/signin?preview=connect[&returning=1][&disconnected=1][&error=…&handle=…]`
   - `/settings?preview=settings[&error=oauth_account_connected&handle=…]`
   - `/delete?preview=email`
3. **Demo session:** on `/signin` (no `?preview`) press **Continue with Instagram**; with no Instagram secrets it signs you in as `demo`. Then `/insights?state=full` (every Insights briefing part filled), `?grid=pulling` (first sync: opens on Kit, Reading chip), `?state=offline` (offline: opens on Kit), `?state=first|long`, `?view=edit&contact=offer|offer-long`, `?view=history&history=sample`, `?history=empty`, `?token=expiring|dead`, `?grid=retrieving`, `?view=pitches` (needs `PITCHKIT_DEV_MEMORY_PITCHES=1`; archive a pitch there and open its link for "This link has expired").
4. `/k/demo?sample=kit|pitch&theme=paper|studio|report` needs no session (no live Instagram secrets).

### Rules

- Never sign in with Randy's email or Instagram. Never change live data (no hide/restore, profile, pitches, disconnect or delete on a real kit).
- On live, block every non-GET request in the test browser. The exceptions: invalid emails the server refuses (`foo@bar`), which send nothing, and the [QL](#ql-qa-test-login-fixed-code) steps with the QA address and code (sent privately). Any other valid email POST to `/auth/email` sends a real email.
- The QA address and code are sent to you privately. Never write them in a report, screenshot name, ticket, commit or chat; blur them in screenshots.
- Don't open real creators' pitch links (`/k/<handle>/<slug>`): views are counted. Use `/k/demo?sample=pitch`, or `?preview=1` as the owner.

---

## X. Every page

Run on every page a change touches, at both widths.

| ID | Steps | Expected |
|---|---|---|
| X-1 | Load the page. Read `document.documentElement.scrollWidth` and `clientWidth`. | Equal. No sideways scroll or scrollbar at 1440 or 390. |
| X-2 | Every scroll container (dialogs, sheets, lists) where the content fits. | `scrollHeight == clientHeight` and `scrollWidth == clientWidth`; no phantom scrollbar in WebKit. (A carousel's own track is meant to scroll sideways.) |
| X-3 | Devtools console, reload. | No errors, no hydration warnings, no failed requests other than expected 401/404. |
| X-4 | Measure each row (headers, toolbars, tab strips, list rows, form rows) with `getBoundingClientRect` (QA's `align.js`). | Controls and their icon/text share one centre line; columns share a left edge. Any offset over 1px is a bug (report the numbers). |
| X-5 | Tab through the page from the address bar. | Every control reachable, in visual order, with a visible focus ring. No focus on hidden or off-screen items. |
| X-6 | Zoom to 200% *(desktop)*. | Nothing cut off or overlapping; X-1 still holds. |
| X-7 | Emulate `prefers-reduced-motion: reduce`. | No auto-moving content (the brand marquee wraps instead). |
| X-8 | Headings and landmarks (axe or the a11y tree). | One `h1`; a `main` landmark; every input labelled; images have alt (decorative ones empty alt). |
| X-9 | Text contrast on each kit theme (paper, studio, report; legacy light/soft read as paper, dark as studio). | Body text ≥ 4.5:1, large text and UI ≥ 3:1. |
| X-10 | Footer links. | **Privacy** opens `/privacy`; **Support** is a `mailto:` link; on inside pages **Delete your data** opens Account at the Danger zone. |

## SI. Sign in: email step (`/signin`)

Live for the signed-out rows; **Dev** `/signin?preview=signin` for anything that sends.

| ID | Steps | Expected |
|---|---|---|
| SI-1 | Open `/?x=1` signed out. | Redirects to `/signin?x=1`. Desktop: form column + sample kit ("Sample kit. Yours fills in once Instagram is connected."). Phone: form only, no sample kit. |
| SI-2 | Open `/insights`, `/settings` signed out. | Both land on `/signin`. |
| SI-3 | Look at the form. | Pitchkit mark; serif headline "A media kit that keeps itself up to date."; supporting line (a shorter one on phones, `SIGN_IN_SUPPORTING_PHONE`); **Email** field (placeholder `you@example.com`); **Email me a code**; "We’ll send a 6-digit code and a sign-in link. No password." |
| SI-4 | Submit empty. | The browser's own required-field message; focus on the field; no request. |
| SI-5 | Submit `foo`, `foo@`, `a b@c.com`, then `foo@bar`. | First three: the browser's own email message, no request. `foo@bar`: the server refuses it (nothing sent) and "Enter a valid email address." shows under the field (JS and no-JS), with `aria-invalid`, `aria-describedby` and `role="alert"`. Never the code step. |
| SI-6 | Type `foo@bar` and press **Enter**. | Same as SI-5: Enter submits what the field shows. |
| SI-7 | ` QA@Example.com ` (spaces, capitals), send. **Dev** | Code step names `qa@example.com`. |
| SI-8 | Valid email, press **Enter**. **Dev** | Same as the button: "Sending your code…", then the code step. |
| SI-9 | Autofill the email (or set the value with no `input` event), press Enter. **Dev**; on live check the blocked POST body. | The value on screen is sent. |
| SI-10 | Double-click **Email me a code**. **Dev** | One request. |
| SI-11 | Email-step limit: send `limit@x.com` twice. **Dev** | "Too many codes sent. Wait a minute, then try again." (no time shown). |
| SI-12 | Send failure: an email containing `fail`. **Dev** | "We could not send your code. Try again." |
| SI-13 | `/signin?error=<code>` for `oauth_state`, `oauth_exchange`, `oauth_me`, `personal`, `oauth_poll`, `persist`, `oauth_account`, `oauth_account_taken`, and junk. | Each known code shows its own plain message (`personal`: the Professional, Business or Creator, copy); the raw code never shows; junk shows nothing. |
| SI-14 | `/signin?deleted=1`. | "Your account was deleted." toast once; reload doesn't show it again. |
| SI-15 | **Pending email, typed over.** After a code was requested (`pitchkit_email` cookie set; on live set it yourself in the test browser), open `/signin`: the field is prefilled with that address. Replace it (select all + type, fill, and type before hydration), press Enter. Also from `/signin?step=code` → **Use a different email**. Live with POSTs blocked; on **Dev** the preview prefills `noor@example.com` itself (no cookie). | The POST body carries the typed address, never the cookie's; the code step names the typed address. |
| SI-16 | Signed in with a kit, open `/` and `/signin`. **Demo** | Both go to `/insights`. `/signin?error=oauth_account_connected` goes to `/settings?error=…`. |
| SI-17 | Instagram-only sign-in page. **Dev** (`next dev` without the preview flag, or any build without email sign-in) | Disclosure + Professional note + **Continue with Instagram** + "Opens the demo Insights session." |

## SC. Sign in: code step

**Dev** `/signin?preview=signin`, then send any email (or `&step=code&state=…`). SC-13 and SC-14 need **Inbox**.

| ID | Steps | Expected |
|---|---|---|
| SC-1 | Arrive on the code step. | Same page (no reload), URL `?step=code`. "Check your email", "We sent a 6-digit code to **<email>**", **Use a different email**, one code input drawn as 3 · 3 cells with focus in it, **Sign in**, hint "You can also open the sign-in link in that email…", "Resend code in 0:59". |
| SC-2 | Type 6 digits. | Each fills the next cell; auto-submits at the 6th ("Signing in…"). |
| SC-3 | Paste `123456`, `123 456`, `123-456`. | Fills the cells and submits. |
| SC-4 | Type letters among digits (`12ab3`). | Letters ignored (`123`). |
| SC-5 | Backspace and arrow keys. | Backspace deletes one digit back; arrows move the caret. |
| SC-6 | Wrong code `000000`. | Cells in the error look and "That code didn’t match. Check the 6 digits and try again."; focus stays in the input. |
| SC-7 | Expired code `111111` (or `state=expired`). | "This code has expired. We can send you a new one." with **Send a new code**. |
| SC-8 | Wait on the code step. | "Resend code in 0:59" counts down (no button yet); at 0 a **Resend code** button appears and "You can resend the code now." is announced. |
| SC-9 | Press **Resend code**. | "Sending…", then "New code sent to {email}." replaces the hint for about 6 s; countdown restarts at 60; cells clear. |
| SC-10 | **Use a different email**. | Back to the email step with the old email in the field; URL drops `?step=code`. |
| SC-11 | Phone. | `inputmode=numeric`, `autocomplete=one-time-code`. |
| SC-12 | Reload the code step (Dev: open `/signin?preview=signin&step=code`, since the code step drops `preview` from the URL; live: `/signin?step=code` with the pending cookie). | Code step again, naming the pending email. |
| SC-13 | Correct code. **Inbox** | New account: the Connect Instagram dialog (CI). Account with a kit: `/insights`. |
| SC-14 | Open the emailed link instead; also in another browser. **Inbox** | `/auth/email/confirm` → "Finish signing in to Pitchkit." → same landing as SC-13; another browser shows the device message, not an error page. |
| SC-15 | VoiceOver on the code input. | One field, read "Sign-in code, 6 digits"; errors announced. |
| SC-16 | `state=sending` and `state=verifying`. | Buttons read "Sending your code…" / "Signing in…". |
| SC-17 | Resend refused, `state=limit`. | Notice "You’ve asked for 5 codes in the last hour. Use the newest code or sign-in link we sent, or ask for another after {time}." and the button reads "Resend available at {time}". |
| SC-18 | Without JavaScript: `?step=code&error=email_code`. | Error on the code card; no Resend button. |

## QL. QA test login (fixed code)

One address, the QA address and code (sent privately), signs in on https://pitchkit.app with a fixed 6-digit code and no email. Every other address still gets an emailed code. Code: `lib/qa-login.ts`; unit tests: `lib/qa-login.test.ts` (marked **Unit** below). It is on only while Randy has set both Workers secrets (`QA_LOGIN_EMAIL`, `QA_LOGIN_CODE`); with either unset, empty, or a weak code, the QA address is an ordinary address and would get a real email (**Unit**). Ask Randy before the first run whether they are set.

The account it reaches is an ordinary email account with no Instagram: it lands on the Connect Instagram dialog (CI) and has no kit. Don't press **Connect** with it (that needs a live Instagram and links one to this account). Pitchkit has no public listing, sitemap, directory or creator count, so the account appears nowhere public.

Every pass through step 2 uses one of the address's 5 codes an hour, and every code typed one of its 8 tries per 15 minutes: spread a full run (both widths) over more than an hour, or expect step 10's limit early.

Each step is marked **signed out**, **signed in** (as the QA account), or **Randy** (needs Randy's real account or live Instagram). Run at 1440×900, then again at 390×844 (step 12).

1. **signed out.** Open https://pitchkit.app/signin in a fresh private window. See the sign-in page (SI-3): **Email** field and **Email me a code**.
2. **signed out.** Type the QA address (any capitals, spaces around it are fine) and press **Email me a code**. See "Sending your code…", then the code step on the same page, URL `/signin?step=code`: "Check your email", "We sent a 6-digit code to **<the QA address, lower case>**", the 3 · 3 code cells focused, "Resend code in 0:59". Exactly what any other address sees (SC-1). No email is sent (**Unit**: no Supabase send for the QA address; others still sent).
3. **signed out.** Type the QA code. See it auto-submit at the 6th digit ("Signing in…"), then the Connect Instagram dialog "Build your live media kit" with "Signed in as <the QA address>" (CI-1). (**Unit**: right address + right code signs in; the session is a normal email session, no Instagram, no kit.)
4. **signed in.** Open https://pitchkit.app/insights. See the same Connect Instagram dialog (no kit yet), not Insights. Open https://pitchkit.app/k/ followed by any handle you might guess for it: 404 "Not found". The account has no kit.
5. **signed in.** In the dialog press **Sign out**. See `/signin`. Open `/insights`: back on `/signin`.
6. **Randy.** Connecting Instagram on this account, and anything after it (Insights, Kit, Pitches), needs a live Instagram Professional login. Not part of this run.

Edge cases:

7. **signed out. Wrong code.** Steps 1–2, then type a wrong 6-digit code (change the last digit of the QA code). See the cells in the error look and "That code didn’t match. Check the 6 digits and try again."; focus stays in the input; still signed out (SC-6). (**Unit**: wrong code fails and counts toward the limit.)
8. **signed out. Pasted code.** Steps 1–2, then paste the QA code as `123 456` or `123-456` style (a space or hyphen in the middle). Signs in like step 3 (SC-3).
9. **signed out. Another address with the fixed code.** No email is sent in this step. In a fresh private window open https://pitchkit.app/signin, set the cookie `pitchkit_email` to `nobody%40example.com` on pitchkit.app in devtools (as in SI-15), open https://pitchkit.app/signin?step=code, type the QA code. See "That code didn’t match…"; still signed out. (**Unit**: other address + the fixed code fails; near-miss addresses, such as the QA address with `+x` before the @, one letter added or dropped, or another domain ending, are ordinary addresses: they get a real email and the fixed code fails for them. Don't try near misses on live: each one sends a real email.)
10. **signed out. Lockout (run last: it locks the QA address for up to 15 minutes).** Steps 1–2, then enter a wrong code 8 times on the code step. On the 9th try enter the right QA code. See "Too many codes sent. Wait a minute, then try again." and no sign-in; still signed out. After the 15-minute window ends the right code works again. (**Unit**: lockout applies to the fixed code.) The QA address also has everyone's send limit, 5 codes an hour: a 6th **Email me a code** in the hour shows the same message (**Unit**).
11. **signed out. Keyboard.** Steps 1–3 with the keyboard only: Tab to the field, type, Enter sends; on the code step focus is already in the cells, type the code, it submits; in the Connect dialog focus starts on Connect and Tab reaches **Sign out** (CI-6). Press Enter on **Sign out**.
12. **signed out, then signed in. 390 width.** Steps 1–5 at 390×844 (touch). The code input has `inputmode=numeric` and `autocomplete=one-time-code` (SC-11); the Connect step is a bottom sheet; no sideways scroll on any page (X-1).
13. **Randy.** Setting, changing or removing the two secrets (Cloudflare Workers settings). Changing the code ends the old one at once; removing either secret turns the QA login off (**Unit**: off when missing, empty or weak). Pick an address that has never signed in to Pitchkit: if a Pitchkit account already holds it with a real emailed sign-in, the fixed code reaches the sign-in error instead of that account.

## CI. Connect Instagram dialog

**Dev** `/signin?preview=connect`. Live needs **Inbox**.

| ID | Steps | Expected |
|---|---|---|
| CI-1 | Open it. | Dialog (phone: bottom sheet) "Build your live media kit", subtitle "Connect Instagram once and Pitchkit keeps your numbers, audience and best posts up to date."; carousel "What you get" (the sample creator on slide 1 is the letter avatar "NH", never a photo of a person); Platforms: Instagram row with the Professional note and **Connect** (name "Connect Instagram"), focused on open; then the disclosure "We use your email to sign you in. We only use your public posts…"; then "Signed in as {email}" + **Sign out**. Outside the panel a pill with Privacy · Support · Delete your data. |
| CI-2 | **Next slide** to the end, then **Previous slide** back. | Three slides ("Your numbers, live", "Rates beside your numbers", "One link per pitch"), counter "1 of 3" to "3 of 3", one slide per press both ways. Previous disabled on slide 1, Next on slide 3 (no wrap). No autoplay. |
| CI-3 | Resize mid-carousel (1440→900→1440) *(desktop)*; rotate *(phone)*. Then Previous back to the start. | Still one slide per press; Back never stuck. |
| CI-4 | Swipe *(phone)*; arrow keys with the carousel focused *(desktop)*. | Moves one slide; the page doesn't scroll sideways. |
| CI-5 | X-1 and X-2 with the dialog open. | No sideways scroll on the page or in the dialog outside the carousel track. |
| CI-6 | Tab through; press Esc; click the scrim. | Focus stays inside. Esc and the scrim do nothing; no close button. Ways out: Connect, Sign out, the pill links. |
| CI-7 | Press **Connect** on a build with Instagram secrets. **Randy-only** | "Opening Instagram…", then Instagram's authorize page asking only `instagram_business_basic` + `instagram_business_manage_insights`. On `next dev` (no secrets) Connect signs in as `demo` and goes to `/insights`. |
| CI-8 | Cancel on Instagram's page. **Randy-only** (offline: open `/auth/instagram?error=access_denied&error_reason=user_denied`) | First connect: 303 to `/signin?error=oauth_cancelled`; the Connect dialog shows the neutral note "Instagram wasn’t connected. Try again when you’re ready." (polite, not an error, no red Instagram row). Still signed in by email. Reconnect from Account settings: back on `/settings` with "Reconnect cancelled. Your Instagram is still connected." above the Connected card, and the kit stays connected. Check at 1440 and 390, JS and no-JS. |
| CI-9 | `&error=oauth_exchange`. | Error text inside the Instagram row (13px, full box width on desktop); carousel kept; focus on Connect. |
| CI-10 | `&returning=1&disconnected=1`. | Title "Connect Instagram to bring your kit back", subtitle names @handle. "Instagram disconnected" Notice replaces the carousel and takes focus; `disconnected` drops from the URL, so a reload shows the carousel. |
| CI-11 | **Sign out** in the dialog. | `/signin`. |
| CI-12 | Without JavaScript. | The `<noscript>` card: Connect, Sign out, links. |

## IG. Connect, disconnect, reconnect, switch

Use a test Instagram, never Randy's main kit, for disconnect and switch.

| ID | Steps | Expected |
|---|---|---|
| IG-1 | Connect a Professional Instagram for the first time. **Randy-only** | Skeleton loading, then `/insights` with real numbers; `/k/<handle>` public right away. |
| IG-2 | Connect a Personal Instagram. **Randy-only** | `/signin?error=personal` with the Professional copy; no kit. |
| IG-3 | Account → **Disconnect Instagram…**. **Demo** | AlertDialog "Disconnect Instagram?", focus on **Keep connected**; tells you to remove Pitchkit in Instagram's settings; "Want to erase everything instead? Use Delete account". |
| IG-4 | **Keep connected**. **Demo** | Closes, focus back on the trigger, nothing changes. |
| IG-5 | **Disconnect Instagram**. **Randy-only** | "Disconnecting…", then the Connect screen returning variant with the "Instagram disconnected" Notice once; `/k/<handle>` 404s; still signed in. |
| IG-5b | **Disconnect Instagram** on the demo session. **Demo** | Refused: "Couldn’t disconnect. Nothing changed. Try again." inside the confirm, focused. |
| IG-5c | **Delete account** link in the Disconnect confirm. **Demo** | Closes it and opens the Delete confirm on Account. |
| IG-6 | Reconnect the same Instagram. **Randy-only** | Same handle and URL; history, intro, rates, pitches and hidden posts back; kit live again. |
| IG-7 | Reconnect after renaming on Instagram. | **Not built (WHA-313):** no UI offers "Update kit URL to @{new}"; only `update_handle=1` on the OAuth callback. Expected today: the URL stays the old handle. |
| IG-8 | Disconnect, connect a different Instagram. **Randy-only** | New kit from zero at its own handle (`-2` on collision); old `/k/<old>` 404s; no contact email (the offer banner returns). |
| IG-9 | Disconnect the new one, reconnect the first. **Randy-only** | First kit back with history, profile, rates, pitches; second parked (404). |
| IG-10 | Still connected, connect a different Instagram. Dev `/settings?preview=settings&error=oauth_account_connected&handle=x` | `/settings` redirects to Account with a Notice at the top, focused, `role=alert`: "@x wasn’t connected", "…Disconnect it below first, then connect @x."; `error`/`handle` drop from the URL; never in the first-connect dialog. |
| IG-11 | Instagram on another Pitchkit account. Dev `/signin?preview=connect&returning=1&error=oauth_account_taken&handle=x` | Notice replaces the carousel, focused, `role=alert`, "@x is already on another Pitchkit account", nothing about the other account; button **Connect a different Instagram**. |
| IG-12 | Switch refused by leftover data (a no-login row holding that Instagram). **Unit** `lib/switch-instagram.test.ts` | Connect succeeds onto the account (claim), never refused or signed in as `demo`. |
| IG-13 | Token banners. **Demo** `?token=expiring|dead` | "Your Instagram connection expires soon" / "Your stats stopped updating" + **Reconnect Instagram**; public kit keeps the last snapshot. |

## SH. Owner top bar frame (`/insights`)

Randy 2026-12-14 (top-bar-frame spec; replaces shell C). **Demo**; `&history=sample` for weeks, preview flags `?state=first|long|offline`, `?grid=pulling` for first sync. Verify: `artifacts/top-bar/verify/shots.mjs` (every page and dialog at 1440, 1024, 390, 320; Chromium and WebKit; sideways overflow on every scroller, three tabs on screen, footer, axe). Inside pages have no dark theme (nothing sets `data-theme="dark"` or reads `prefers-color-scheme` there), so there is no dark run. `artifacts/top-bar/verify/resize.mjs`: 320 → 1440 → 1024 → 390 → 320 → 768 → 1440 while moving between all five pages: three tabs every time, never "More". `artifacts/top-bar/verify/tap44.mjs`: 44px hit areas on phones by `elementFromPoint`.

| ID | Steps | Expected |
|---|---|---|
| SH-1 | 1440 and 1024. | One 64px white bar inside the 1140px column: Pitchkit logo, the tab pill centred (Insights, Kit, Pitches with its PRO tag), **Share kit** and the avatar. The page on the grey ground below, in the same 1140px column. |
| SH-2 | 390 and 320. | Two rows: logo, Share (ghost 44px icon) and the avatar; then the full-width pill. Scrolling: the first row scrolls away, the pill row stays (sticky). All three tabs fully on screen at 320; no sideways scroll. |
| SH-3 | Tab from the address bar. | Order: skip link ("Skip to content", jumps to the page), logo, tabs, Share kit, Account menu. |
| SH-4 | Headings. | One h1 per view: the tab name (visually hidden), Account's own "Account". |
| SH-5 | Default tab. | `/insights` opens on Insights; on Kit during first sync (`?grid=pulling`: Reading chip, skeleton numbers, progress) and when the kit is offline (`?state=offline`). `?state=first` is first *run* (connected just now, numbers in): it opens on Insights. Old links: `?view=history` → Insights, Year; `?view=today` → Kit; `?view=edit` / `?view=pitchkit` → Kit in edit mode; `/settings` → Account. |
| SH-6 | Avatar menu. | Name and @handle at the top; Account (opens Account, no tab selected), Open kit (new tab), Sign out (no confirm). Esc closes and returns focus. Phones: the avatar, the tabs and each menu row have a 44px hit area (`artifacts/top-bar/verify/tap44.mjs`). |
| SH-10 | Resize 320 → 1440 and move between the five pages (`artifacts/top-bar/verify/resize.mjs`, both engines). | Three tabs every time; never a "More" button (WMDS 8fb52f9). |
| SH-7 | Share kit. | Popover (sheet on phones): Copy link, Email a brand, Add to your Instagram bio. |
| SH-8 | Footer. | Privacy, Support and "Delete your data" (opens Account at the Danger zone) under every inside page. |
| SH-9 | Long content (`?state=long`). | Name truncates; 7-digit numbers fit; X-1 holds at 320. |

## IN. Insights (`/insights`)

**Demo** for display; real data is **Randy-only**.

| ID | Steps | Expected |
|---|---|---|
| IN-0 | Full demo: `/insights?state=full` (preview builds, the seed demo). | Every briefing part filled: the second sentence, change lines on all four numbers, Who saw your posts, Top cities (8, so **All cities**), Age and gender, Posts that did the work. Display only; nothing saved. |
| IN-1 | Open `/insights?view=insights`. | Top bar frame (see SH): tabs Insights · Kit · Pitches (Pitches only with pitch links; Pro tag display only). The address bar follows the tab (`?view=`, `&range=`). Order: range, sentence, numbers, metric picker + chart, the three audience cards, Posts that did the work, week table. |
| IN-2 | Numbers and range. | Range 7 days · 30 days · 90 days · Year, all open to everyone with no lock icon and no Pro label (Randy, 2026-12-15: until Pro exists); each radio is named by its label only ("90 days", "Year"). No Pro line under the week table either. WMDS SegmentedControl `size="sm"` at every width (28px track, 24px items, 12px type), secondary to the 44px nav pill. From 1024: the right end of a meta row above the sentence, with "Insights · Refreshed <time>" (mono, muted) at its left; 16px from the row to the sentence. Phones (below 1024): left aligned, hugging its labels, 16px above the sentence, 7d / 30d / 90d / 1y when the column is under 416px; each item is drawn 24px high and WMDS gives it a 44px touch target on coarse pointers (`pointer-coarse` ::after layer) — measure with `elementFromPoint` under a touch context (`artifacts/app-shell-c/verify/tap.mjs`), not the box height. Sentence "Your daily reach added up to N over the last 30 days." (", 40% more than the 30 days before." only with a percent) + four numbers: "Daily reach, 30 days" (the range's daily reach added up; info button: "Instagram counts the accounts that saw your content each day. This adds those days together, so an account that saw you on three days counts three times."; context: a percent, else "Up from / Down from N the 30 days before" or "Same as the 30 days before" under the floor, else "added up day by day"), Typical reach ("median of N posts" in the range, "median of your last N posts" when it falls back to older posts), Followers (the live total, with "N new in this period", never a signed or net change; under 100 followers with no daily values: "Instagram shares daily numbers at 100 followers."), Engagement rate ("of accounts reached"; when it falls back to posts older than the range, as Typical reach does: "of accounts reached, last N posts"; info tooltip shows the formula; missing reach → —). Never "people" or "your posts". |
| IN-3 | Reach chart and Audience, at every range. | The chart's title names the period it shows: "Daily reach, last 7 days / 30 days / 90 days / year" when stored days cover the range; otherwise (90 days or Year without that much stored history, e.g. a KV-only kit) it shows Instagram's last 30 days titled "Daily reach, last 30 days". Subtitle "Accounts that saw any of your content each day." One line, daily account reach only: no Typical reach line (a post's lifetime median is another unit; it is its own tile) and no legend (the title names the series); the y axis labels whole numbers only. Days are keyed by the day the value describes (Graph `end_time` − 24h) in both account_daily and the Insights-load series; series stored before that are shifted back on read. Thin/zero series → "No data" band, never zeros. Today (Instagram's current day: the Pacific date, because every series is keyed by the day that ends at Graph `end_time`, midnight Pacific) without a stored value is pending, not missing — also in a US evening, when the UTC date is already tomorrow (Randy, #116): the running day is never hatched or labelled "No data": no "No data" band, no zero, the line ends on the latest stored day, and under the plot a WMDS Badge (status active) "Gathering data" + "Today’s numbers are still coming in." (also appended to the chart's accessible name). Once today's value is saved it is a normal point and the line is gone. `?view=insights&history=sample&range=30d` shows today pending; `&state=full` shows today collected. Empty audience → "No audience data yet". Both can show at once. Changes ("+12% vs the 30 days before") show only when both windows are complete; a failed refresh shows nothing. |
| IN-3a | Pending days and partial totals (Product Designer, 2026-12-15). Run the Randy fixture (RF below) at `range=7d / 30d / 90d / year`, plus `state=randy-gap` and `state=randy-complete`. | **Window:** `INSTAGRAM_PENDING_DAYS = 2` (`lib/week-rows.ts`): today and the day that just closed, days ending at Graph `end_time` (midnight Pacific). A day in the window with no numbers is pending ("Gathering data"): never hatched, never "No data", never counted as missing. An older day with no numbers is a gap. Windows end yesterday (today once its reach is stored). **Headline:** complete → "Your daily reach added up to N over the last 30 days." (comparison clause when it applies); pending only → "Your daily reach added up to 8 from Nov 15 to Dec 13."; with gaps → "…, with 1 day missing." / "…, with 3 days missing."; gaps over half the range → "Instagram sent no numbers for most of the last 30 days, so there is no total." (Year: "…most of the last year…") and the tile shows —. The start date carries a year only when it differs from this year ("Dec 15, 2025"). A partial total never compares: no "% more than", no "Up from". **Tile:** "added up, Nov 15 to Dec 13" (+ " · 1 day missing"); wraps to two lines at 390, never truncated. **Chart:** the axis reaches the window's end; the line stops on the last day with numbers; pending days empty (no hatch, no zero); gap days hatched + a row "No data · Instagram sent no numbers for Dec 3." / "…for 3 days." under the Gathering data row ("Today’s / Yesterday’s numbers are still coming in.", "Numbers for yesterday and today are still coming in."). Accessible name gets ", through Dec 13" and ", 1 day missing". **Week by week:** "2 · through Dec 13", "1 · 1 day missing", both joined with a comma; a week of only gap days "—" (read as "No data"); only pending days → the Gathering data badge. Phone line: "daily reach through Dec 13". **History shorter than the range** (the fixture at 90 days and Year; any range on a new account): the same rule, the days we have. Days before the first stored day are outside the total, never gaps or "missing": "Your daily reach added up to 14 from Oct 16 to Dec 13.", tile "added up, Oct 16 to Dec 13", no comparison, the chart titled by the selected range ("Daily reach, last 90 days" / "…last year") plotting from the first stored day, a week partly before it labelled from that day. No stored days at all (`state=randy-none`): "Your daily reach will show here once Instagram sends its first day of numbers." in every range, and the empty well "No reach data yet" / "Instagram hasn’t sent any daily numbers yet." The empty well is only for a range with no stored day; otherwise the chart is drawn (all zeros and gaps included). The named dates start at the range start (or the first stored day) even when that day is a gap, so every missing day lies inside them. A week wholly before the first stored day (kept for its post) shows "—" read as "Before your history" (never "No data"), and on the phone its reach part is left out; a week of only gap days leaves the phone reach part out too. Phone week caption uses the desktop separator: "daily reach · through Dec 13". The No data and Gathering data rows are the same Badge (status pill, sm, 28px). Unit: `lib/insights-pending.test.ts` (every state × surface × range × history length 800 / 45 / 20 / 5 days, America/Chicago, three times of day + DST). |
| IN-3a1 | The refresh retries yesterday. | A creator polled just after midnight Pacific (yesterday not sent yet) is due again every `POLL_RETRY_HOURS` (3h) while yesterday has no reach and the day before has; then back to the 20h rhythm. The Insights-load Graph series also fills yesterday per day before the cron stores it. No key changes, no deletes, cron schedule unchanged. Unit: `lib/insights-pending.test.ts` "the cron retries yesterday". |
| IN-3c | Chart picker **New followers** (`?view=insights&history=sample`, `&state=full`). | Instagram's `follower_count` is new followers per day (follows only; no unfollows metric), not the total. The card reads "New followers, last 30 days", subtitle "People who started following you each day. Instagram doesn’t report unfollows.", no legend (one series: the title names it), no typical line; the y axis shows small daily counts (demo about 6–21 a day), never the follower total. The week table's New followers is the week's sum, unsigned ("84"; dashes for no value in the desktop table). Phones leave out any part with no value: Today reads "0 posts" (with its "Gathering data" badge), a gap week "1 post · 19.5%", a full week "1 post · 100 new followers · 19.5%"; never "— new followers". |
| IN-3d | Small account, every day stored: `/insights?view=insights&state=randy-complete` (preview builds, seed demo: 97 followers, two posts older than 30 days at reach 90 and 92, daily reach 0–2). | Sentence "Your daily reach added up to 9 over the last 30 days."; tiles "Daily reach, 30 days 9" + "Up from 6 the 30 days before", "Typical reach 91" + "median of your last 2 posts", "Followers 97" + "Instagram shares daily numbers at 100 followers.", Engagement rate "of accounts reached"; chart "Daily reach, last 30 days", one line scaled 0–2, no legend, no picker; Top cities and Age and gender "Not available yet" + "Instagram shares this at 100 followers."; Week by week has "Reach is each day’s count, added up." and the column "Daily reach"; the desktop table has no New followers column (under 100 followers Instagram sends none); Engagement rate reads "of accounts reached, last 2 posts". |
| IN-3e | Today is gathering, not "No data" (Randy, #116, 2026-12-14). Check in a US evening (00:00–08:00 UTC) and by day: `?view=insights&history=sample&range=7d`, `30d`, `90d`, `&state=low`, `&state=full`. | The chart's right edge ends on the last complete day; the running Instagram day has no hatched band and no "No data" pill, only the "Gathering data" badge under the chart (and the Today row in Week by week). A missing yesterday is pending too (IN-3a); only a day older than that with no numbers is hatched "No data". Unit: `lib/shell-c.test.ts` "the running Instagram day is never a No data gap". |
| IN-3f | Chart dates in the browser's time zone (QA #116): `?view=insights&history=sample&range=7d` with the browser zone America/Chicago, and UTC (also Asia/Tokyo). | The x axis and the tooltip read the series day in every zone: the last point is "Dec 13, 2026 · 3,063" where the week table and Best day say Dec 13; a 7-day axis reads Dec 7 … Dec 13 (1440) or Dec 7, 9, 11, 13 (390, no overlap, the last day always labelled). The public kit's Follower history tooltip reads the 1st of the month. Unit: `lib/chart-date.test.ts` runs each zone in its own process. Known: on touch screens WMDS shows no tooltip on tap (pre-existing). |
| IN-3b | Week table, today pending: `?view=insights&history=sample`. | A "Today" row leads the table (table and phone list) with "Gathering data" in Reach, today's post count, — for followers and Engagement rate; weeks below end on the latest stored day. No Today row once today is collected (`&state=full`) or when there are no weeks yet. |
| IN-4 | Posts that did the work. | Top five posts posted in the range as tiles (five across from 1280, three from 1024, two on phones): rank, the number in serif, "3.1× typical" (reach and saves; shares have no typical), caption (two lines, then cut) and type. Sort Reach / Saves / Shares. The line under the title: "Ranked by reach. Each shows how it did against your typical 2.2K." No posts in the range: the section is left out. Read-only (hide/restore lives in Edit kit). |
| IN-5 | Loading `?grid=pulling` and `?grid=retrieving`; Refresh. | Skeleton for first connect; header + chart loading for refresh; no layout jump. |
| IN-6 | Briefing sentence. | One sentence: the range headline, then (muted, same size) the post that clearly drove the rise. See [BS. Insights summary sentence](#bs-insights-summary-sentence) for the rule and the play-by-play. |
| IN-9 | Change lines. | Under each number, vs the same-length window before: Daily reach "+38% vs previous", Typical reach "+9% vs previous", Engagement rate "−0.4 pts vs previous" (Followers shows "N new in this period"). No percent when the earlier value is under 30 (`PERCENT_MIN_BASE`, lib/percent.ts): Daily reach shows "Up from 6 the 30 days before" instead, the sentence drops its comparison and the "Most of the jump came from one post…" line goes; Typical reach falls back to its median line. No previous period: the old line (median of N posts / of accounts reached) and no change. Sign and words, never colour alone. |
| IN-10 | Metric picker and chart. | The chart follows the range (title and data). SegmentedControl "Chart shows" offers only metrics with a daily series: Reach, and Followers when daily follower counts are stored; with Reach alone the picker is left out. Line chart (bars, pins and comparison marks are a WMDS follow-up); the typical reach line stays. Under the reach chart, one caption: "Dec 11 · <caption> · Reel · 6,400 reached, 3.2× typical", or "Best day: Dec 11 · 3,889 reached" when nothing was posted that day. |
| IN-11 | Who saw your content. | The non-follower share in serif ("71%"), "don’t follow you yet. That’s the reach brands pay extra for.", a Meter, "Not following · 43.6K" and "Followers · 17.8K" (30-day reach). No data: the card is left out. |
| IN-12 | Top cities; Age and gender. | Top five cities as ranked bars; **All cities** sits on the "Top cities" title's line and opens a Sheet with every city and a second list, "Top countries". Age bands as ranked bars; no gender bars ("64% women" covers it). "64% women" at the top right and "Half your audience is 25–34." (or "<n>% of your audience is <band>."). Under 100 engaged followers: "Not available yet" / "Instagram shares this once 100 people engage with your posts." |
| IN-13 | Layout. | 1280 and up: the three cards in one row at one height, five post tiles across. 1024–1279: cards stacked, tiles three across. Under 1024: one column, numbers two across (one under 360), tiles two across. Offline: numbers, chart and cards mute. |
| IN-7 | Sign out. | No confirm; `/signin`; `/k/<handle>` still public; `/insights` now goes to `/signin`. |
| IN-8 | Copy link and Share. | The Kit page's **Copy kit link**, Do next **Copy link** and Account's **Copy link** copy `{current origin}/k/<handle>` and show the toast "Kit link copied" / "The public kit URL is ready to paste." On a non-secure origin (the `http://Bos-Mac-mini.local` preview) the browser refuses the clipboard and the toast reads "Couldn't copy". Share: popover (sheet on phone) with Copy link, Email a brand (mail app), Add to your Instagram bio (copies + where to paste). |

## BS. Insights summary sentence

The sentence at the top of Insights (Insights Briefing, Wonder PitchKit → 03 Insights; shipped 2026-12-18 without the Compare switch, which waits on WMDS). Code: `lib/insights-sentence.ts` (`insightsSentence`), the rule `DRIVER_RULE` + `jumpDriver` in `lib/insights-briefing.ts`, copy in `lib/copy.ts`. Unit: `lib/insights-sentence.test.ts`.

**Rules as built.**
- **Lead** (text colour): the range headline, the same `RangeSummary` as the Daily reach tile, so its total and percent are the tile's. Wording stays "Your daily reach added up to N …": the range figure is Instagram's daily reach (unique accounts per day) added up over the range, not unique people.
- **Rest** (muted): "Most of the jump came from one Reel: <caption cut at 40>." (no caption → "Most of the jump came from one Reel."). It holds no number. Shown only when all hold: the lead states a rise of 10% or more; the range has 3 or more posts with Insights reach; the top post's reach is at least 2× the median of the other posts; and at least 1.5× the runner-up's. Otherwise the lead stands alone (the plain summary). The named post is #1 in Posts that did the work (sorted by Reach).
- **Pending days** (today in progress, yesterday not reported) are never zeros: windows end yesterday when today has no value; a pending yesterday makes the total partial, which names its dates and never compares (so no rest either). The like-with-like comparison (the reported days against the previous period's same days, day 1 against day 1) is built and tested behind `COMPARE_REPORTED_DAYS` in `lib/week-rows.ts`, **off** until the Product Designer agrees.
- **Real gaps** are counted ("with 1 day missing"), never filled, and never compared. **History shorter than the range**: the days we have, no comparison.
- **Small base:** no percent when the previous total is under 30 (`PERCENT_MIN_BASE`, lib/percent.ts): the lead has no comparison clause, no rest, and the tile says "Up from N the 30 days before".
- Nothing reads followers or audience: under 100 followers the sentence is the same kind of sentence.

**Local setup (both fixtures).** Dev setup step 1 and 3 above (`PITCHKIT_DEV_CONNECT_PREVIEW=1 npm run dev`, Continue with Instagram → seed `demo`). Browser time zone America/Chicago.
- Fixture A, Randy-like: `/insights?view=insights&state=randy&range=30d&at=early` and `&at=late` (97 followers, 2 posts 45 and 70 days old, daily reach 0 to 2, yesterday not reported, today in progress).
- Fixture B, real-shaped (100+ followers, posts every few days, today stored): `/insights?view=insights&state=full&range=30d`. It stores Aug 4 to Dec 18 (130 days) with a 7-day gap, so 7 and 30 days are complete and compare, 90 days has no complete period before it (no comparison), and Year is a partial total "from Aug 4 to Dec 18, with 7 days missing".

| ID | Where | Steps | Expected |
|---|---|---|---|
| BS-1 | signed out | Open https://pitchkit.app/insights. | Redirects to `/signin`. No sentence is ever shown signed out. |
| BS-2 | Dev, Unit | Fixture B, `range=30d`, 1440. | Lead "Your daily reach added up to N over the last 30 days, P% more than the 30 days before." where N is the Daily reach tile's value (the tile rounds it: 115,354 → 115.4K) and P its "+P% vs previous". The rest follows in grey only when one post clearly drove it (rule above). The word after "one" follows the post type: "one Reel", "one carousel", "one post" (this fixture's top post is a feed post: "Most of the jump came from one post: Five breakfast tacos under $4, made in…"). A caption ending in . ! ? or … gets no second full stop; a cut never splits an emoji, flag or skin-tone emoji (Unit). |
| BS-3 | Dev, Unit | Fixture B at `range=7d`, `90d`, `year`. | Each lead says its own span ("the last 7 days" / "the last 90 days") with the tile's total and percent, and the chart title names the same span. Week by week shows whole weeks only (28 of 30 days, 84 of 90, 364 of a year), so its rows add up to less than the sentence (about 107.7K against 115,354 on fixture B at 30 days); that is expected, not a mismatch. Year: the partial total with its dates and "7 days missing", no comparison. |
| BS-4 | Dev, Unit | Fixture A, `at=early`, then `at=late`, `range=30d`. | "Your daily reach added up to 8 from <30 days ago> to <the day before yesterday>." No percent, no grey rest, no word about followers. Tile "8" + "added up, <same dates>". Chart: Gathering data row; no hatch on the pending days. |
| BS-5 | Dev, Unit | Fixture A at `range=7d`, `90d`, `year`. | 7 days: a dated partial total. 90 days and Year: the days we have ("from <first stored day> to …"), no comparison. |
| BS-6 | Dev, Unit | `state=randy-gap`. | "…, with 1 day missing." The gap is hatched on the chart, never filled. |
| BS-7 | Dev, Unit | `state=randy-complete`, `range=30d`. | "Your daily reach added up to 9 over the last 30 days." (previous total 6 is under 30: no percent); tile "Up from 6 the 30 days before"; no rest. |
| BS-8 | Dev | `state=randy-none`. | "Your daily reach will show here once Instagram sends its first day of numbers." in every range (empty). |
| BS-8a | Dev, Unit | `state=randy-most&at=early`. | 7 and 30 days: "Instagram sent no numbers for most of the last 7 days, so there is no total." (and "…30 days…"), tile —. 90 days and Year: "Your daily reach added up to 8 from Oct 16 to Dec 13, with 20 days missing.", tile "added up, Oct 16 to Dec 13 · 20 days missing". |
| BS-8b | Dev, Unit | `state=randy-5&at=early` and `state=randy-20&at=early` (history shorter than every range). | randy-5, every range: "Your daily reach added up to 1 from Dec 10 to Dec 13." randy-20: 7 days "…to 2 from Dec 8 to Dec 13."; 30 days, 90 days and Year "…to 6 from Nov 25 to Dec 13." No comparison, no grey rest; tile "added up, <same dates>". |
| BS-9 | Dev | `?grid=pulling` (first sync), then `state=full&grid=retrieving` (refresh). | First sync: skeleton page, no sentence. Refresh: the sentence shows two skeleton bars in its own place while the four tiles show theirs (the sentence and the tiles always agree: no number in the sentence while the tiles have none); the region is `aria-busy`. When the numbers return the text takes the same space: nothing below moves. |
| BS-10 | Dev | 390 (Chromium touch, WebKit) for BS-2 and BS-4. | The sentence wraps under the range control, no horizontal scroll, never truncated; the grey rest continues the same paragraph. |
| BS-11 | Dev | Keyboard and screen reader. | The sentence is one plain paragraph (no focus stop); VoiceOver reads lead then rest as one sentence. Range control: arrow keys change the range and the sentence updates without a layout jump in the rows below beyond the sentence's own height. |
| BS-12 | signed in, needs Randy's real account or live Instagram | **Randy check** on https://pitchkit.app/insights (Randy signs in; QA never does). | With 97 followers and 2 posts older than 30 days, and the morning after a day (yesterday not yet sent): "Your daily reach added up to <the tile's number> from <date> to <the day before yesterday>." No percent, no grey second part (fewer than 3 posts with reach in any range), nothing about followers. Once yesterday arrives: "… over the last 30 days." with "Up from N" on the tile while the previous total is under 30. Every number in the sentence equals the Daily reach tile for the same range. |

## RF. Randy fixture (standing: run on every Insights change)

Randy's account is the edge case: under 100 followers (97), 2 posts, no daily follower numbers and no audience data, yesterday not yet reported, today in progress, and he reads in America/Chicago. Demo data in UTC hides every bug that hit him. Preview builds only (no live Instagram secrets), seed demo session (Continue on `/signin`).

- Load: `/insights?view=insights&state=randy&range=30d&at=early` (alias `state=low`). Variants: `state=randy-gap` (adds a real gap 12 days back), `state=randy-complete` (yesterday stored), `state=randy-most` (20 gap days in the last 30: the no-total headline at 7 and 30 days, the chart still drawn with its hatch and both badge rows; 90 days still totals "with 20 days missing"), `state=randy-none` (no stored days at all: "Your daily reach will show here once Instagram sends its first day of numbers." in every range, and the empty well "No reach data yet · Instagram hasn’t sent any daily numbers yet."), `state=randy-5` and `state=randy-20` (only the last 5 / 20 days stored: totals from the first stored day at every longer range). Note: `history=empty` is not the no-stored-days state; it is a stale Aug–Sep history that reads "no numbers for most of the last …".
- Pin "now" with `at=`: `early` (02:30 Central, just after the Pacific day closes), `mid` (10:00 Central), `late` (22:30 Central, already the next UTC date), `dst` (US fall-back day), or any ISO time. Set the browser zone to America/Chicago.
- Check at 1440 and 390, for 7 and 30 days, at `early` and `late`: the IN-3a strings; Followers "97" + "Instagram shares daily numbers at 100 followers."; Top cities / Age and gender "Not available yet"; no New followers column; no hatch for pending days.
- Test helper: `lowPreviewDaily(now, "demo", "pending" | "gap" | "complete")` and `RANDY_AT_PRESETS` in `lib/preview-low-insights.ts`; table test in `lib/insights-pending.test.ts`.
- What the fixture cannot imitate: Randy's real posts, captions and reach split ("Who saw your content" is left out), the refresh time ("Refreshed 5 h ago" is faked from the pinned now), and live Graph lag. The final check is Randy's own account on the Workers preview deployment: it shares production's KV, Hyperdrive (same id) and secrets, so it reads his real data and the fixtures and `at=` are off there. The cron retry only runs on the deployed production version.

## HI. History

| ID | Steps | Expected |
|---|---|---|
| HI-1 | `?view=history&history=sample`. **Demo** | Lands on Insights, range Year. "Week by week" table under Insights from stored days only; a week with a missing day shows — for reach; no invented trends. |
| HI-2 | No stored days: `/insights?view=insights&history=empty` (preview builds only). **Demo** | "Weeks show up here after Pitchkit has a full week of your numbers." No Pro or lock note under it. |
| HI-3 | Phone. | Weeks are stacked rows (week, posts · followers · rate, reach); table from 768px. |

## PK. Kit page and Edit kit (`?view=kit`, `?view=edit`)

**Demo**. Dialogs follow the edit-profile-dialog spec: WMDS Dialog bar header (close X left, title, action right), centred, full screen on phones; closing with changes (X, Escape from a field or the dialog body, or a click on the scrim) asks "Discard your changes?" with focus on **Keep editing**; Keep editing returns focus to where it was (X for X); **Discard** closes without saving and focus returns to what opened the dialog (the Profile / Rates row, **Use a different email** on the notice, **New pitch**, the pitch's **Edit**); without changes all three close at once. Applies to Edit profile, Rates, New pitch and Edit pitch (`artifacts/top-bar/verify/discard.mjs`, both engines, 1440 and 390). "Scrim" is anywhere on the dimmed area, including right beside the panel (WMDS 4bdc632): at 1440 and 1024, clicks 60px left, right, above and below the panel ask with changes and close without; Past brands and Posts close; focus goes back to the opener; a click inside the panel never closes. AlertDialogs (archive a pitch, hide a post) ignore scrim clicks; the Share kit popover and the All cities sheet close on an outside click and Escape (`artifacts/top-bar/verify/overlays.mjs`). Saves: `artifacts/top-bar/verify/saves.mjs`.

| ID | Steps | Expected |
|---|---|---|
| PK-1 | Kit tab, 1440 and 1024. | Meta line "Kit · Live · Refreshed …" / "Look: Paper"; the Kit sentence; then the preview canvas and a side column (`minmax(0,1fr) 300px`, 32px apart, at 1024; `320px` and 40px from 1280): left, one 28px row with the help line "Your kit, live. Scroll it like a brand would." and the **Preview size** switch at its right end (PK-12), then the **canvas**: 16px radius, hairline, height 780px or the window minus 300px, never under 520px (the header row and canvas are one section, sticky 88px under the top bar in both states: with two or three Do next rows the side column is the taller cell and the section holds at 88px while the page scrolls, then rides up with the end of the grid; at page end the switch top is 64.2 to 124 at 1440 and 1280, 71.7 at 1024 × 768 and 63.7 to 63.9 at 1024 × 760, the same with one, two or three rows; at 1440 × 900 the canvas bottom is inside the window at scroll 0), showing the **whole public kit** in a phone frame centred on a muted ground (12px `fg` bezel, 44px / 32px radii, screen 414px wide, 24px from the canvas top and bottom) that scrolls inside with no scroll bar and 32px fades (PK-13); right, "Your kit link" (host and path, **Copy kit link**, Open kit and Edit kit), then Do next 32px below, each row stacked (title and text, then its button underneath, one line). The kit is an iframe of `/kit-preview` (PK-11), titled "Preview of your kit", one tab stop, inside a region with the same name. Phones: sentence, link card, "Your kit, as a brand sees it", the kit in a hairline frame (16px radius) showing the first 560px with a fade, **Show the whole kit** (44px, full width, `aria-expanded`) grows it to the kit's full height (no inner scroll) and reads **Show less**; then Do next. No sideways scroll at 320. |
| PK-1a | First sync (`?grid=pulling`) and offline (`?state=offline`). | First sync: sentence, "Audience and reach come next." and the progress bar; above the frame an info Notice "Still reading your Instagram. Your numbers fill in here as they arrive."; the frame shows the kit so far (avatar, name, handle, intro) with skeletons for numbers and posts (no iframe yet). Offline: the offline Notice with Reconnect; the frame at 60% opacity, still scrolling, showing the kit as brands last saw it, and "Brands can’t open your kit while Instagram is disconnected. This is how it looked, with numbers from <date>." under it (true: `/k/<handle>` answers 404 to brands while disconnected); Open kit disabled. In first sync and offline the live caption "The whole kit, live. Scroll it like a brand would…" is left out; the state's own line stands alone. Loading: skeleton blocks in the frame. Load failure (a 404 or error page in the frame, or no load in 20s): "The preview didn’t load." and **Try again**, which reloads it. |
| PK-2 | No contact email, email account: `&contact=offer` and `offer-long` in edit mode. | "Brands can’t reach you yet" above the Edit card, with **Use {sign-in email}** and **Use a different email** (opens Edit profile with focus on Contact email; **Add your email** does the same). A long email wraps inside the banner (X-1). |
| PK-3 | **Use {email}**. | "Saving…", then toast "Contact email added"; banner gone. Nothing saved before the press. |
| PK-4 | **Edit kit**. | The link card becomes the Edit card (focus on its title): Look (Paper / Studio / Report; saves at once, toast) and rows Profile, Rates, Past brands, Posts, each with a chevron at the right edge. Meta line "Editing your kit" with Done (phones: Done pinned at the bottom). There is no Preview button: the kit stays on the page. Phones: Edit card first, then the kit, already expanded. Done returns focus to Edit kit. |
| PK-5 | Edit profile. | One dialog for profile and contact: identity row (from Instagram), About you, Topics, Location (PK-14), Contact email, Reply note; focus on About you; **Save** disabled until something changes, "Saving…", toast "Profile saved", dialog closes. Bad email or too many topics: the error on the field, focus to it. Failure: Notice in the dialog, values kept. Request: the same `POST /api/kit/profile` patch as main. |
| PK-6 | Rates; Past brands. | Rates: the Rates editor in a large dialog, **Save rates** at the header right, no second "Rates" heading (toast "Rates saved"; closing with changes asks first; suggested range owner-only; Story locked until 14 days of Stories). Past brands: the editor in the dialog with no second heading, saves on its own; max 8, result label max 24; on phones Add, move and manage have 44px hit areas. |
| PK-7 | Edit kit → **Posts** ("Choose which posts show on your kit"): Hide, then Undo; Restore. | The bar dialog lists posts on the kit and Hidden ones. Hide asks first (AlertDialog "Hide from kit"), then a toast and, inside the dialog, a status Notice with **Undo** (the modal dialog blocks the toast). Restore brings it back. The public kit drops/regains it after reload. `?view=edit&full=1` and the per-section Edit buttons are gone. |
| PK-8 | Theme paper/studio/report. | The framed kit repaints at once (one postMessage, same origin, theme from the allowed list; no reload); the public kit matches after reload. |
| PK-9 | Save in a dialog (Profile, Rates, Past brands, Posts hide/restore, Use {email}). | The frame reloads and scrolls to the part that changed: Profile to the top, Rates to the rates card, Past brands to the brands list, Posts to recent posts, contact to contact. Desktop scrolls inside the frame; phones scroll the page. With reduced motion it jumps. Past brands and Posts save while their dialog stays open: the scroll waits until the dialog has closed (Close, Escape, scrim) and focus is back on the opening row, so in Chromium and WebKit, touch or keyboard, the row has focus and the change is in view (`artifacts/kit-full-preview/close.mjs`). |
| PK-10 | **Profile save persists.** Signed in, Edit kit → **Profile**: set **Location** (PK-14) and one other field, **Save**. Reload, reopen Profile, then open `/k/<handle>`. Failure path: block `POST /api/kit/profile`, change Location, **Save**. **Demo** on a Workers preview; **Randy-only** on live (SQL path). **Unit**: `lib/postgres-params.test.ts`. | Toast "Profile saved"; after reload both values show in the dialog and on the public kit. Failure: "That didn’t save. Check your connection and try again." in the dialog; values kept; nothing changes after reload. |
| PK-11 | `/kit-preview` (the frame's page). | Signed out → 404; signed in → only the session's own kit (no handle in the URL); no kit → 404. A disconnected owner (`disconnected_at` set; `resolvePreviewOwner`, same session record, snapshot must be the session's user) gets the last saved kit as brands saw it before the disconnect (hidden posts out), while `/k/<handle>` stays a 404 for brands. Renders through the same loader and component as `/k/<handle>` (`loadPublicKitView` → `PublicKitPage`), so hidden posts and owner-only fields never show; no "Make your own kit" (signed in). Headers on every response (Worker + next.config): `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`, `Content-Security-Policy: frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`; `<meta name="robots">` noindex. No beacon. Links and buttons inside are `inert` with `tabindex=-1`; text stays readable; the sticky Email bar shows at the frame's bottom. The iframe is sandboxed (`allow-same-origin allow-scripts`). `?sample=kit` follows the `/k/demo?sample=kit` gate. |
| PK-12 | **Phone / Desktop switch** (kit-preview-fixed-canvas spec), 1440, 1280, 1024, 1023, 390, 320. Toggle at scroll top and at page end, reload with Desktop, resize across 1024; also first sync (`?grid=pulling`), offline (`?state=offline`), Edit kit, a failed preview and a save. Probe: `artifacts/kit-preview-canvas/rects.mjs`. **Unit**: `lib/kit-preview-size.test.ts`. | 1024 and up: WMDS SegmentedControl sm "Preview size" (Phone with a phone icon, Desktop with a monitor icon), Phone by default, at the right end of the header row. One tab stop, arrows change it, focus stays on it. **Nothing outside the canvas moves**: the `getBoundingClientRect()` of the canvas, the switch, the kit link card and Do next, the page height and the scroll position are identical before and after a toggle, to the pixel, at scroll top and scrolled, in Chromium and WebKit (canvas 732 × 600 at 1440 × 900, 732 × 520 at 1280 × 800, 644 × 520 at 1024 × 768). Only the canvas contents change: they fade out (100ms) and in (150ms), opacity only; with reduced motion they swap at once. **Phone**: the phone frame centred on the muted ground. **Desktop**: a 36px bar with `pitchkit.app/k/<handle>` centred (muted, not a link, not selectable, hidden from screen readers) over the kit laid out at 1280px and scaled to the canvas: scale = canvas width ÷ 1280 (0.572 at 1440 and 1280, 0.503 at 1024; never above 1; under 0.5 the switch hides and the canvas shows Phone). The iframe does not reload on a switch and the kit starts at its top. Remembered on this device in the first-party cookie `pitchkit_preview_size`, which the server reads: a reload with Desktop paints Desktop, with Desktop selected, from the first frame (no Phone flash), with no hydration warning; a junk cookie value is Phone; with cookies refused the switch still works for the visit and a reload shows Phone, with no errors. Under 1024 (1023, 390, 320) there is no switch and no canvas, today's layout, even with the cookie set to desktop (the choice is kept). First sync: no header row at all (no switch, no help line); the reading Notice, then the canvas in the Phone state with the skeleton in the phone. Offline: switch works, canvas contents at 60%, offline line under the canvas. Failed: "The preview didn’t load." and **Try again** centred in the canvas on the page colour (no phone, no address bar). Edit kit: the Edit card replaces the kit link, the canvas is unchanged, and after a save the preview reloads and scrolls to the part that changed in either state. Do next: no button on two lines. |
| PK-13 | **Scroll fade** (1024 and up), Chromium and WebKit, Paper and Studio, a long kit and a short one. Scroll by wheel, then Tab to the frame and use arrows, Page Up / Down, Space, Home, End. Emulate reduced motion and save Rates. | No scroll bar in either engine. At the top only a bottom fade; mid-scroll both; at the end only a top fade; 32px on screen in both states and both engines, at top, middle and end (the frame page's `[data-kit-scroller]` carries WMDS `scroll-fade-y`; the kit's page colour shows through, any Look). The computed mask in Desktop view uses 32 ÷ scale frame px (56.0 at 1440 and 1280, 63.6 at 1024) in WebKit as in Chromium, including after switching Phone ↔ Desktop and resizing. Only WebKit restarts the fade animation when the size changes; in Chromium the fade stays on while the window is resized. A kit shorter than the frame: no fade. Phone state with the kit's fixed Rates / Email bar: the bar is not faded (top fade only). The canvas is one tab stop; with keyboard focus in it a 2px focus ring goes around the canvas box, and every key above scrolls the kit; a press inside shows no ring. Reduced motion: the post-save scroll jumps. Under 1024 nothing changes (first 560px, the bottom fade on the clipped state, Show the whole kit). |
| PK-14 | **Location.** Edit profile → Location. **Dev** with a local database loaded by `scripts/places-import.mts` and `HYPERDRIVE_LOCAL_CONNECTION_STRING` (docs/PLACES.md); never on a preview or live until Randy has applied db/021–022. | Legend "Location", help "Where you’re based. Leave empty to hide it on your kit." (with a pick: "Shown on your kit as “…”. Clear the fields to hide it."). Old free text and no pick: "You had “…”. Pick it from the lists to keep it." Country: "uni" lists United Arab Emirates, United Kingdom, United States first; an exact other name comes first: "uk" → United Kingdom (before Ukraine), "america" → United States (before American Samoa), "usa", "uae", "britain", "holland". State / Province / Region label follows the country (US State, CA Province, FR Region); before a country: "State or province", disabled, "Choose a country first"; Singapore (no admin1) and Monaco (one) show no state field. City: disabled until a country (screen readers hear "Choose a country first"); 1 letter: no list; while waiting past 300 ms "Searching…" (`PITCHKIT_DEV_PLACES_DELAY_MS=1200`); "spring" in US lists Spring, Springfield …; order: shown name starts with the text; then, by population, another name that starts with it or a later word of the shown name ("munchen" → Munich, "bombay" → Mumbai, "nyc" and "york" → New York City first, Warner Robins after); then a later word of another name only (Texas + "san": Laredo last, from "Villa de San Augustine de Laredo"); with the state at the right and "Showing 50 of 67. Keep typing to narrow it down." under the rows, read out "50 cities, 67 in all"; "montreal" in CA finds Montréal; "Bartonvile" in Texas: "No city in Texas matches “Bartonvile”" with "Check the spelling, or pick the nearest larger city." under it; each field with text has an X ("Clear country" / "Clear state" / "Clear city", 44px on phones); API down: "Couldn’t search cities. Try again." Picking a city with State empty fills State. Changing Country clears State and City. Leaving City with unpicked text always puts back the last pick, even an exact name ("york" + Tab picks nothing); only Enter or a click picks. Country and State: leaving with an exact name picks it ("canada" + Tab → Canada). While a city search loads, the old rows stay but none is active: Enter picks nothing ("spring", ↓, "x", Enter), and the list carries `aria-busy`. Save: toast; kit line "Springfield, Illinois" (US / CA / AU) or "Lyon, France"; country only: the country; clearing the fields hides the line. Before db/021–022 (a Workers preview today): the Country load error only, no "You had …" line (docs/PLACES.md → Before the migrations). The list opens below the field, or above it when there is no room below (City at the bottom of the dialog at 390×844, 1440×760 and 1440×1000; 390×508 for a phone with the keyboard up): always fully visible, never over the field; no blank space at the end of the dialog; Tab from City to Contact email does not jump. Menus elsewhere (account menu, Past brands Logo): one filled row, which follows the arrow keys and the pointer. City-states read once: "Monaco", "Singapore". Open: docs/PLACES.md → Still open. **Unit**: `lib/places-*.test.ts`. |

## LC. Location on pitchkit.app (live)

Production has the place data since 2026-12-18: db/021 + db/022 applied, GeoNames 2026-12-17 dump loaded (252 countries, 3,871 admin1, 34,273 cities, 197,365 search spellings; docs/PLACES.md). The location fields themselves are PK-14; this is the live run of them, in order. The place routes are owner-only: a session with no kit (the QA test login, [QL](#ql-qa-test-login-fixed-code)) gets 401 like a signed-out visitor, so everything inside Edit profile needs Randy's real account. Saving changes live data: Randy only, on his own kit.

Each step is marked **signed out**, **signed in** (the QA account), or **Randy** (needs Randy's real account or live Instagram). **Unit** names the test that covers the same behaviour. Run at 1440×900, then again at 390×844.

1. **signed out.** Open https://pitchkit.app/ and https://pitchkit.app/k/demo. Both load (200).
2. **signed out.** Open https://pitchkit.app/api/places/countries, then `/api/places/admin1?country=US` and `/api/places/cities?country=US&q=aus`. Each answers 401 `{"error":"unauthenticated"}` (not 503: 503 `places_unavailable` would mean the tables are missing). (**Unit**: `lib/places-route.test.ts`, owner session only.)
3. **signed in.** Sign in with the QA test login (QL steps 1–3), then open the three URLs from step 2. Still 401: an account without a kit is not an owner. Sign out.
4. **Randy.** Signed in to your own kit, open `/api/places/countries`. 200, `countries` has 252 entries; `/api/places/admin1?country=US` has 51 with `field.label` "State"; `/api/places/admin1?country=SG` is empty. (**Unit**: `lib/places-route.test.ts`, `lib/places-search.test.ts`.)
5. **Randy.** `/insights?view=edit` → **Profile**. Location shows the legend "Location" and its help line; no "Couldn’t load the list" error. If the kit had a typed city: "You had “…”. Pick it from the lists to keep it."
6. **Randy.** Country: type "uk": United Kingdom first, before Ukraine; "usa" → United States. Pick United States. State is enabled with the label "State"; City is enabled. (**Unit**: `rankCountryOptions` in `lib/places-label.test.ts`.)
7. **Randy.** City: type "a": no list. Type "aus": Austin, Texas near the top, the state at the right of each row. Type "springfield": "Showing 50 of …" only if more than 50 match; otherwise every match. (**Unit**: ranking and limits, `lib/places-search.test.ts`.)
8. **Randy.** Type "york" then Tab: nothing is picked and the field puts back the last pick (empty). Type "austin", press Enter on Austin: City is Austin and State fills with Texas. (**Unit**: `lib/location-value.test.ts`.)
9. **Randy.** Change Country to Canada: State and City clear; the label reads "Province". Type "montreal" in City: Montréal, Quebec. Pick it.
10. **Randy.** **Save**. Toast "Profile saved". Reload, reopen Profile: Country Canada, Province Quebec, City Montréal. Open `/k/<your handle>` signed out in a private window: the kit line reads "Montréal, Quebec". (**Unit**: `lib/places-resolve.test.ts`, `lib/places-label.test.ts`.)
11. **Randy.** Put your real location back (or clear all three with the X buttons, Save, and see the line disappear from `/k/<your handle>`).
12. **Randy.** At 390×844: the City list opens above the field when the keyboard leaves no room below; it is fully visible and never covers the field. No sideways scroll.

## WM. WMDS 0.6.2 push on pitchkit.app (2026-12-18)

The app now installs `@thewhatmatters/wmds` 0.6.2 under its own name (the `npm:` alias is gone). Nothing should look different except two Combobox fixes in the location fields, plus one local fix: in Safari, Tab from State now brings City fully into view. Locally, before/after screenshots of every page below (Chromium and WebKit, 1440 and 390) were identical to the pixel apart from the random pitch link (`artifacts/wmds-062/`).

Each step is marked **signed out**, **signed in**, or **Randy** (needs Randy's real account or live Instagram). **Unit** names the test that covers the same thing. The QA test login ([QL](#ql-qa-test-login-fixed-code)) has no Instagram connection: signed in, it only reaches the Connect Instagram dialog, so Insights, Kit, Edit profile and Pitches are **Randy**. Run at 1440×900 and 390×844, in Chromium and Safari (WebKit). Never save anything on a real kit except in steps 8–10, on Randy's own kit.

1. **signed out.** Open https://pitchkit.app/, `/signin`, `/k/demo`, `/k/demo?sample=pitch`, `/privacy` and `/terms`. Each loads (200), no console errors, and looks as it did yesterday: same fonts (Geist, Geist Serif headings), colours, spacing, buttons. (**Unit**: `lib/page-contracts.test.ts` checks the pin and that `app/globals.css` imports `@thewhatmatters/wmds/theme.css`.)
2. **signed out.** On `/` and `/k/demo`, Network tab: no failed requests; the font files (`.woff2`, `.woff`) load with 200. (Chunk names are hashed in production, so the package name can't be seen there.)
3. **signed in.** QA test login, QL steps 1–3: the Connect Instagram dialog looks as before (carousel, Connect button, Sign out). Sign out.
4. **Randy.** `/insights`: Insights, then the Kit tab, then Pitches (a pitch row and its Preview). Nothing moved or changed colour.
5. **Randy.** `/insights?view=edit` → **Profile**: the dialog, About you, Topics and the Location fields (Country, State, City with their clear ✕ buttons) look as before.
6. **Randy. Enter while searching keeps the text.** In City type "york" and press Enter at once, before the list fills. The field still says "york"; nothing is picked and State stays as it was. When the results show, Enter picks the highlighted row (York, Pennsylvania) and fills State. (Before 0.6.2, Enter during the search emptied the field.) Use the Network tab's throttling (Slow 4G) if the results come back too fast to press Enter first.
7. **Randy. Clear button tap area (390, touch: a phone, or devtools device mode with touch).** With a country picked, tap the last letters of "United States": the cursor moves into the text and the field keeps its value. Tap the ✕: the field clears and stays focused. The tap area round the ✕ is 44 × 44px and does not reach over the text; the ✕ itself looks the same as before.
8. **Randy. City after Tab, in Safari at 390×844** (an iPhone, or Safari's responsive mode at 390×844). Edit profile: pick Country United States, State Texas, then press Tab from State. City is fully inside the dialog, its bottom border visible above the dialog's bottom edge (before: cut off by about 10px). Same in Chrome. Close with **Discard** (don't save).
9. **Randy.** Pick a city (Enter or tap), **Save**: toast "Profile saved"; `/k/<your handle>` shows the line. Put your real location back afterwards (LC step 11).
10. **Randy.** On `/k/<your handle>` and one pitch link opened with `?preview=1`: unchanged from before.

What can't be seen on the live site: the package name in `package.json` and the lockfile (**Unit**: `lib/page-contracts.test.ts`), and the Worker size (2,467.83 KiB gzip, was 2,468.04).

## PT. Pitches

**Demo** with `PITCHKIT_DEV_MEMORY_PITCHES=1`, `?view=pitches`.

| ID | Steps | Expected |
|---|---|---|
| PT-1 | **New pitch** (right of the sentence; full width under it on phones): brand, note, valid-until, optional quote. | Bar dialog "New pitch", focus on Brand, action **Create and copy link** (**Create link** under 480px). On create: "Creating…", the dialog closes, the new card (Preview, Copy link, Edit, Archive) is focused, link copied, toast "Pitch link copied". |
| PT-1a | Brand is required. Keyboard only: with Brand empty; then only spaces and **Create**; then a name. | Empty: the action is disabled. Spaces only (or a server refusal): nothing is created, "Add the brand’s name" under Brand (`aria-invalid`, described by the message, announced), focus moves to Brand, the dialog stays open. Typing a name clears the error. `POST /api/pitches` with an empty or spaces-only `brand_name` answers 400 `{ error: "brand_required", message: "Add the brand’s name" }`; over 80 characters stays 400 `brand_too_long`. |
| PT-6 | Pitches view, any account. | Under the pitches: lock, "Pitch links are Pro. They are open to everyone for now." and a Pro tag. Nothing is locked. |
| PT-7 | Pitches heading. | The view opens with the serif sentence "One link per brand. You see when it is opened and what they looked at." with "Your own views are not counted." in small text under it; the h1 "Pitches" is visually hidden as on the other tabs (one h1). **New pitch** sits beside it. |
| PT-2 | Preview (`?preview=1`). | Pitch page with a "not counted" bar; no view counted. |
| PT-3 | Edit. Also clear Brand, then spaces only, and **Save**. | Bar dialog "Edit the <Brand> pitch" / "The link stays the same."; **Save** disabled until something changes and while Brand is empty; full screen on phones; closing with changes asks first; slug unchanged after save, toast "Pitch saved". Spaces only: not saved, the error under Brand, focus to it; `POST /api/pitches/update` answers the same 400. |
| PT-4 | Archive → "Keep pitch" / "Archive" → Restore. | Toast "Pitch archived". The archived link shows "This link has expired" ([PE](#pe-expired-pitch-link-khandleslug-archived-or-past-its-date)); Restore shows the pitch again. |
| PT-5 | Quote. | "Quote for {brand}" with the total (creator's number or the sum); no quote → kit rates under "Rates". |
| PT-8 | A pitch past its valid-until day (12:00 UTC the day after, the [PE-9](#pe-expired-pitch-link-khandleslug-archived-or-past-its-date) rule, `pitchPastValidUntil`); then archive it; then Edit its date to today or later, or clear it. **Unit** | A muted neutral "Expired" Badge where "Archived" sits (beside the brand, before the quote pill); the brand heading reads "Brand, Expired" (`aria-describedby`). Archived and past its date: "Archived" only (one label). Through 11:59:59 UTC the day after: no label. Save a later date or clear it: the label goes. A tab left open flips the row at 12:00 UTC without a reload (server clock + time elapsed in the tab; re-checked when the tab comes back). No new copy; nothing else in the row, the link or its counting changes. |

## PX. Expired label in the Pitches tab

The rule is the public link's: a pitch stops working at **12:00 UTC on the day after its Valid until date** ([PE-9](#pe-expired-pitch-link-khandleslug-archived-or-past-its-date)). From that moment its row in the owner's Pitches tab shows **Expired**.

**Where each step runs** (the **Runs** column):
- **Signed out**: https://pitchkit.app, GET only.
- **Signed in**: a local build, because the Pitches tab needs a session and these steps save pitches. Never sign in or save on pitchkit.app or a preview: previews share production's database.
- **Randy**: needs Randy's real account and live Instagram. Randy runs it.

**Local setup for signed-in steps.**
1. `npm ci`, then `PITCHKIT_DEV_MEMORY_PITCHES=1 npm run dev`, and open `http://localhost:3000/signin`.
2. Press **Continue with Instagram**. With no Instagram secrets you are signed in as the seed `demo` account.
3. Open `http://localhost:3000/insights?view=pitches`. Pitches live in memory: a dev restart empties the list, which is the "no pitches" state.

**Making a pitch that is already past its date (UI).** **New pitch** → Brand `QA expired` → **Valid until**: a date **two or more days ago** → **Create and copy link** (**Create link** below 480px wide). The date field takes past dates. Over plain `http://localhost` the browser refuses the clipboard, so a "Couldn't copy the link" toast shows after create: that is expected locally, the pitch is still created.
- Two days back is always past.
- Yesterday is past only from 12:00 UTC today.
- Today is never past.

Steps marked **Unit** are covered by `lib/pitch-expiry.test.ts` and `lib/pitch-link-expired.test.ts`. A local browser run with a faked clock is in `artifacts/pitch-expired-label/run.mjs`. Skip those steps.

| # | Runs | Steps | What you should see |
|---|---|---|---|
| PX-1 | Signed out | Open `https://pitchkit.app/insights?view=pitches` in a private window. | You land on `/signin`. No pitch list, no labels. |
| PX-2 | Signed in | Fresh dev start, then `/insights?view=pitches` at 1440×900. | "No pitch links yet." No label anywhere. |
| PX-3 | Signed in | **New pitch**: Brand `QA no date`, no Valid until, **Create and copy link**. | The new card shows the brand, then one grey pill "Kit rates" (or "Quote $…"). No "Expired". |
| PX-4 | Signed in | **New pitch**: Brand `QA today`, Valid until = today. | No "Expired". The link works through 11:59:59 UTC tomorrow. |
| PX-5 | Signed in, past-date pitch | Make `QA expired` (three days ago, see above). | A "Couldn't copy the link" toast locally is expected (plain http). Straight after create, with no reload: a grey "Expired" pill after the brand and before "Kit rates". Same tone as "Archived", with no red or warning colour. Reload: it is still there, in the first paint with no flash. |
| PX-6 | Signed in, past-date pitch | On `QA expired`, press **Preview**. | A new tab shows "This link has expired" (PE-1). Nothing about the brand, note or price. The row still says "Not opened yet". |
| PX-7 | Signed in, past-date pitch | `QA expired` → **Edit**. | **Valid until** shows the past date. There is no new message about the date. |
| PX-8 | Signed in, past-date pitch | Set Valid until to a future date → **Save**. Wait for the "Pitch saved" toast to go (or check the row) before the next save. Then **Edit**, clear the date → **Save**. | Toast "Pitch saved". "Expired" goes away at once, with no reload. **Preview** shows the pitch page. |
| PX-9 | Signed in | Wait for the last "Pitch saved" toast to go (or check the row). **Edit** → Valid until three days ago → **Save**. | "Expired" comes back at once. |
| PX-10 | Signed in, past-date pitch | Wait for the "Pitch saved" toast to go (or check the row). **Archive** → **Archive** on `QA expired`. Then **Restore**. | Archived: only "Archived" shows, never both. Restore: "Archived" goes and "Expired" is back. |
| PX-11 | Signed in, past-date pitch | Phone 390×844 (touch): repeat PX-2 and PX-5. The create button reads **Create link** here (**Create and copy link** at 480px and wider). | The brand, "Expired" and the price pill sit on one line, or wrap under the brand. No sideways scroll. The buttons are unchanged. |
| PX-12 | Signed in, past-date pitch | Keyboard: Tab through the `QA expired` card. Safari + VoiceOver: move by headings (VO+Cmd+H) to the brand. | From the brand, Tab goes to the pitch link first, then Preview, Copy link, Edit, Archive. "Expired" takes no focus. VoiceOver reads "QA expired, heading level 3, Expired". The word carries the meaning, not the colour. |
| PX-13 | Signed in, past-date pitch | Error: DevTools → Network → Offline. **Edit** `QA expired`, change the date, **Save**. | Toast "Couldn't save the pitch". The label does not change. |
| PX-14 | Randy | On his own account at `https://pitchkit.app/insights?view=pitches`, look at any real pitch whose Valid until date has passed. | It shows "Expired", or "Archived" if archived, and its public link shows "This link has expired". Live pitches are unchanged. |
| PX-15 | **Unit** | Boundary: valid until Jan 31 shows no label through 11:59:59 UTC Feb 1, and "Expired" from 12:00:00 UTC. | Skip. |
| PX-16 | **Unit** + local browser run | A tab left open across 12:00 UTC flips the row with no reload. The clock is the server's render time plus the time passed in the tab, re-checked when the tab comes back. | Skip. |
| PX-17 | **Unit** | No date, a date that is not a real day, and archived + past its date. | Skip. |
| PX-18 | Signed in (local build) | **New pitch** with an 80-character brand with no spaces (e.g. `QAexpiredlongbrandname` repeated to 80 characters), Valid until three days ago; and a normal brand. Check at 390×844 and 1440×900. | The long brand wraps inside the card, broken mid-word, with nothing clipped and no sideways scroll; "Expired" and the price pill sit after it. The normal brand stays on one line as before. |

## AS. Account (`/insights?view=account`; avatar menu → Account; `/settings` redirects here)

**Demo**; Dev `/settings?preview=settings` still shows the old dialog.

| ID | Steps | Expected |
|---|---|---|
| AS-1 | Open it every way. | "Account" page: Email (email accounts), Instagram (@handle, connected date, **Reconnect**, **Disconnect Instagram…**), Plan (Free, no buy button), Kit address (Copy link), Signed in on this device (Sign out), then Danger zone last. The tab pill shows no tab selected. |
| AS-2 | `/settings#danger-zone`. | Scrolls to the Danger zone. |
| AS-3 | `/settings?error=oauth_account_connected&handle=x` and `?error=oauth_cancelled`. | Redirects to Account. The refusal Notice is focused (`role=alert`); the cancelled note is announced politely (`role=status`), not focused. Both show once: the query is dropped, so after a reload neither shows (and focus is on the page, as on any fresh load). |
| AS-4 | Phone. | Rows stack; buttons 44px; X-1 holds. |

## DA. Delete account

Confirm only on a throwaway account; on the demo session it acts on the seed.

| ID | Steps | Expected |
|---|---|---|
| DA-1 | Danger zone → **Delete account…**. **Demo** | AlertDialog "Delete your Pitchkit account?", focus on Cancel; copy never says "disconnect"; Delete disabled until `@handle` is typed (leading @ optional, any case). |
| DA-2 | Cancel. **Demo** | Nothing changes; focus returns. |
| DA-3 | Confirm. **Randy-only** (throwaway) | `/signin?deleted=1` + "Your account was deleted."; `/k/<handle>` 404s; parked kits gone; same email starts from zero. |
| DA-4 | `/delete` signed out. | Meta-review page with instructions; no delete without a session. |
| DA-5 | `/delete?preview=email` (email account, no Instagram). **Dev** | Confirm word is the email (or `DELETE` when there isn't one); copy `EMAIL_ACCOUNT_DELETE_CONFIRM`. |
| DA-6 | `/data-deletion/status?code=bogus`. | Plain not-found state, no error page. |

## PE. Expired pitch link (`/k/<handle>/<slug>`, archived or past its date)

**Demo** with `PITCHKIT_DEV_MEMORY_PITCHES=1` (local data only; never archive or edit a pitch on a preview, it shares production's database): create a pitch, copy its link, Archive it (or Edit it to a valid-until day before today in UTC), then open the link in a private window (signed out). "Past its date": a pitch valid until Jan 31 works until **12:00 UTC on Feb 1**, when Jan 31 has ended in every time zone, then shows this page (`pitchPastValidUntil` in `lib/pitches.ts`). From that moment the view beacon stores nothing for it, opens and heartbeats alike, so the page and the counter never disagree. The 410 status comes from the Worker (`worker.ts`): check it on `npm run preview` or a Workers preview; `next dev` answers 200 with the same page. Unit: `lib/pitch-link-expired.test.ts`.

| ID | Steps | Expected |
|---|---|---|
| PE-1 | Open the archived link, and a link past its valid-until day. | Same page for both. Paper ground; "Pitchkit" brand row (not a link); letter avatar; H1 "This link has expired" (the only heading); "This pitch from {Name} is no longer available. Their kit is still live, with this week’s numbers."; **See {Name}’s kit** → `/k/<handle>` in the same tab; `pitchkit.app/k/<handle>` as plain text; footer "Make your own kit" (signed out only) · Privacy · Support, links 44px tall, at the bottom of the viewport. Desktop centred; phone left-aligned with a full-width button. Nothing animates. |
| PE-2 | Status and metadata. | Status 410 (Worker); `<meta name="robots">` noindex. `<title>` and `og:title` "This link has expired · Pitchkit"; `og:image` the static `/og.png`, not the kit card. The brand's name, the note, the quote and the rates appear nowhere in the HTML or metadata. |
| PE-3 | Name over 24 characters, or with a word over 11 characters (no spaces or hyphens); a name ending in s. **Unit** | Button "See their kit", body keeps the full name and wraps; "See Chris’s kit". The button is never more than two lines at 320; no sideways scroll. |
| PE-4 | Keyboard. | Tab: Skip to content, then the button, then the footer links. |
| PE-5 | Not counted. | No beacon request (`/api/v/…`) from the page; the pitch's views stay the same in the Pitches tab. **Unit** for the beacon endpoint (archived → nothing stored). |
| PE-6 | Restore the pitch (or Edit its valid-until to today or later, or clear it), reload the link. | The pitch page again (status 200, beacon back). **Unit** |
| PE-7 | Archived or past-its-date pitch whose kit is offline (Disconnect Instagram) or deleted. **Unit** | Today's "Not found" 404, unchanged; nothing says a pitch existed. |
| PE-8 | A slug that never existed. **Unit** | Unchanged: 404 "Not found". |
| PE-9 | Valid-until boundary. **Unit** | Valid until Jan 31: the pitch page, still counted, through 11:59:59 UTC on Feb 1; this page and no counting (no open, no heartbeat dwell) from 12:00:00 UTC Feb 1. No valid-until: never expires. |

## KP. Public kit (`/k/<handle>`)

Live `/k/demo` (seed), plus `?sample=kit|pitch&theme=paper|studio|report` on builds without live Instagram secrets.

| ID | Steps | Expected |
|---|---|---|
| KP-1 | `/k/demo` signed out. | Identity (avatar, name, @handle, intro), headline, Stats that are sourced, posts (likes/comments only), past brands and contact when set, "How these numbers were checked". No edit chrome. Brand marks are letter avatars or curated logos that match the brand named (the demo's "Sample Home Co.", "Sample Studio" and "Sample Market" are the letter avatars "SH", "SS" and "SM", never another company's logo). Every brand on the demo, the sample kit (`?sample=kit` / `?sample=pitch`) and the sample art is plainly made up or checked against real businesses; none reuses a real company's name. |
| KP-2 | Footer. | "Make your own kit" link to `/signin` for signed-out visitors only. |
| KP-3 | `/k/does-not-exist`, `/k/DEMO`, `/k/demo%20`, `/k/demo/<bad-slug>`. | 404 status; "Not found" / "This kit doesn’t exist or was deleted." / **Back to Pitchkit**. |
| KP-4 | Post images. | All load; carousel shows its first frame, video its poster. |
| KP-5 | Past brands overflow. | Marquee only on overflow, pauses on hover/focus, wraps under reduced motion. |
| KP-6 | `/k/demo?sample=pitch`. | Kit plus the brand's note, valid-until, quote/rates. |
| KP-7 | Link-preview metadata and share card. | `<title>` and `og:title` "{name} (@handle)", description "Instagram media kit on Pitchkit.", `og:url`. `og:image` is an absolute https `/k/{handle}/og.png` with width 1200, height 630 and alt; `twitter:card` is `summary_large_image`. The card (open it directly) is in the kit's theme with name, @handle and the kit's own Followers, Typical reach and Engagement rate; long names and handles end in an ellipsis and never overflow. Pitch pages use the same card. An offline or missing kit's `og.png` is 404; other pages use the static `/og.png`. |

## LG. Legal pages and Meta deletion (`/privacy`, `/terms`, `/delete`, `/data-deletion`)

Run on https://pitchkit.app at 1440×900 and 390×844, Chromium and WebKit. Rows with no mark run **signed out**. **Signed in** = any Pitchkit session (a QA account, or **Demo** on Dev). **Randy-only** = Randy's real account or a live Instagram tester. **Unit** = covered by `lib/page-contracts.test.ts` ("legal pages"), `lib/connect-dialog.test.ts`, `lib/alert-dialog-role.test.ts` or `lib/creator-erase.test.ts` ("Meta data deletion callback"). Never POST to `/api/meta/data-deletion` on production by hand.

| ID | Steps | Expected |
|---|---|---|
| LG-1 | Open `https://pitchkit.app/privacy`. | Status 200. One card "Privacy", "Last updated {date}"; Who we are names "WhatMatters LLC, a company in the United States". Then headed sections in this order: Who we are · What we tell you before you connect Instagram · What we collect · Why we use it · Who sees it · How long we keep it · Deleting your data · Security · Changes. Footer: Privacy · Terms · Support. **Unit** (sections) |
| LG-2 | Read "What we tell you before you connect Instagram". | Exactly the Connect dialog's disclosure (`DISCLOSURE_V2`, starts "We use your email to sign you in…"). **Unit** |
| LG-3 | Search the page for "never Insights". | Not there. "Who sees it" says the public kit and pitch links show a summary (reach, engagement rate, audience) and "Your full Insights dashboard is private to you." **Unit** |
| LG-4 | "Deleting your data". | Says removing Pitchkit in Instagram settings stops our access and **takes the kit offline** (same as Disconnect Instagram), data kept; erasing needs Delete account or a deletion request. Never says removing the app deletes data. **Unit** |
| LG-5 | Click each link on `/privacy`: the support address, pitchkit.app/delete, data deletion, terms. | Mail app opens for the address; the three pages load (200). |
| LG-6 | Open `https://pitchkit.app/terms`. | Status 200. Card "Terms", "Last updated {date}", sections: Who runs Pitchkit ("WhatMatters LLC, a company in the United States") · Your account · Your content · What you may not do · Instagram · Price · Ending · No guarantees · Governing law (State of Texas, United States; courts located in Texas) · Changes · Contact. **Unit** (entity and governing law) Links to `/privacy` and `/delete` work. |
| LG-7 | Footers: `/privacy`, `/delete`, `/data-deletion`, `/k/demo`, the landing page `/`, `/signin`. | Each has a **Terms** link to `/terms` (landing: under "Pitchkit"; sign-in: beside Privacy and Support). **Unit** |
| LG-8 | Signed in: `/insights`, scroll to the footer. **Signed in** | Privacy · Terms · Support · Delete your data. |
| LG-9 | Open `https://pitchkit.app/delete` signed out. | "Sign in to Pitchkit, then come back… You can also open Account from your avatar menu and choose Delete account under Danger zone." Erase list includes sign-in email, rates, contact email, pitch links and their opens. Instagram line says removing Pitchkit "stops our access and takes your kit offline, but keeps what we stored". No delete control. **Unit** |
| LG-10 | `/delete` signed in with a kit. **Signed in** (or **Demo**) | Same copy plus the delete control asking for `@handle`. Don't confirm unless on a throwaway (DA-3). |
| LG-11 | `/delete` as an email account with no Instagram. **Dev** (`?preview=email`) | No Instagram sentence. |
| LG-12 | Open `https://pitchkit.app/data-deletion`. | Two ways: Account → Delete account (link to pitchkit.app/delete), or a deletion request from Instagram. Full erase list incl. sign-in email, pitch links and their opens. A separate line: removing Pitchkit from Instagram apps on its own stops access and takes the kit offline but doesn't erase. **Unit** |
| LG-13 | At 390: each of the four pages. | No sideways scroll; headings wrap; bullet lists indent and wrap; footer links 44px tall and wrap onto a second line if needed. |
| LG-14 | Keyboard on each page. | Tab: every in-text link in reading order, then the footer links; visible focus on each. |
| LG-15 | Support address on every page: `/privacy` (Who we are, Deleting your data, Security), `/terms` (Contact), `/data-deletion`, and the Support link in each footer. | All show or open `support@pitchkit.app`; no other address anywhere on the four pages. **Unit** (`SUPPORT_EMAIL` is the only source) |
| LG-16 | Meta deletion callback `POST /api/meta/data-deletion`: a request naming the professional-account ID, the **app-scoped** ID, an unknown ID; bad signature; signed with `IG_APP_SECRET` only, or `META_APP_SECRET` when both are set; neither set. **Unit** (`lib/creator-erase.test.ts`, `lib/meta-ig-ids.test.ts`) | Either ID erases and answers `{ url, confirmation_code }`, `graph:igapp:*` aliases go too; unknown → `no_data`; bad signature → 400, nothing deleted; either secret verifies, any other key → 400; neither → 503. |
| LG-17 | Meta deauthorize callback `POST /api/meta/deauthorize`: either ID; unknown ID; bad signature; no secret; called twice. **Unit** (`lib/meta-ig-ids.test.ts`) | Matched creator: tokens null, `disconnected_at` set, `/k/<handle>` 404, data kept, 200 `{status:"disconnected"}`; unknown → 200 `{status:"no_data"}`; bad signature → 400, still connected; no secret → 503; second call 200, no change. |
| LG-18 | Column missing (db/023 is applied on production since 2026-12-18; this guards a fresh or restored database). **Unit** | Connect and refresh still write SQL (no KV fallback); both callbacks still match through the KV alias; the cron makes no `/me` call. |
| LG-19 | **Live** (db/023 applied, deauthorize deployed 2026-12-18). Do LG-21 first. Connect a throwaway tester Instagram (or open Insights with Refresh on an existing one), then remove Pitchkit in Instagram → Settings → Website permissions → Apps and websites. **Randy-only** (live Instagram) | Insights: Refresh can't read Instagram; `/k/<tester>` 404s; Account shows Instagram disconnected; data still there. Workers log `pitchkit.meta_deauthorize` `{"outcome":"disconnected"}` (no IDs). |
| LG-20 | **Live.** Same tester: send the deletion request for Pitchkit from Instagram; open the status link Meta shows. **Randy-only** | Status page: "We erased your Pitchkit data…"; signing in again starts with an empty kit. If it says "We had no Pitchkit data", note which ID Meta sent (Workers log has none; check the tester connected or refreshed after the deploy) and stop the submission. |
| LG-21 | **Live; do first.** Meta dashboard. **Randy-only** | Instagram > API setup with Instagram login > Business login settings: Deauthorize callback URL `https://pitchkit.app/api/meta/deauthorize`; Data deletion request URL `https://pitchkit.app/api/meta/data-deletion`. |
| LG-22 | Signed out: `curl -i https://pitchkit.app/api/meta/data-deletion` and `…/api/meta/deauthorize` (GET only; never POST to production by hand). | 405 Method Not Allowed (both routes export POST only); nothing changes. |

## A11Y. Keyboard and screen reader basics

Once per release on sign-in, Connect dialog, Insights, Pitchkit, Account settings and the public kit.

| ID | Steps | Expected |
|---|---|---|
| A11Y-1 | Keyboard only through each flow. | Completable without a mouse; visible focus everywhere; dialogs trap focus and return it on close. |
| A11Y-2 | VoiceOver (Safari) on each flow. | Buttons and inputs named; status messages (sending, errors, toasts, refusal Notices) announced once. |
| A11Y-3 | Touch targets *(phone)*. | Every control at least 44×44px. |

## Regression list

Bugs found by hand before this checklist existed. Each must stay fixed.

| Date | Bug | Row |
|---|---|---|
| 2026-12-11 | Carousel Back stuck inside the scaling Connect dialog | CI-2, CI-3 |
| 2026-12-11 | Sideways scrollbar in the Connect dialog | CI-5, X-1 |
| 2026-12-11 | Switch to a different Instagram refused by leftover data | IG-12 |
| 2026-12-11 | Enter on the email step didn't send what the field showed | SI-6, SI-8, SI-9 |
| 2026-12-12 | Code reported going to the earlier (pending) address after typing a new one | SI-15 |
| 2026-12-18 | Safari: Tab from State left City under the Edit profile dialog's bottom edge (390×844) | WM-8 |

The contact-email offer (PK-2 to PK-4) shipped as a feature in #101; its rows guard it.
