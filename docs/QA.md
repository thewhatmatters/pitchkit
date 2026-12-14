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
| **Demo** | Dev, signed in as the seed `demo` session (setup below). Covers display of Insights, History, Your Pitchkit, Pitches, Account settings and the Disconnect/Delete dialogs. |
| **Inbox** | Needs a real email inbox QA can read. Not available today (Randy declined a test user on live, 2026-12-12). |
| **Randy-only** | Needs a real Instagram Professional login (and on live, email sign-in with Supabase + Hyperdrive). Randy runs it. |
| **Unit** | Production-data shaped; covered by the named unit test, not by hand. |

### Dev setup

1. `npm ci`, then `PITCHKIT_DEV_CONNECT_PREVIEW=1 PITCHKIT_DEV_MEMORY_PITCHES=1 npm run dev`, and open `http://localhost:3000` (other hosts must be added to `allowedDevOrigins` in `next.config.ts`, or pages don't hydrate).
2. `PITCHKIT_DEV_CONNECT_PREVIEW=1` turns on every `?preview=`; without it `/signin` on `next dev` is the Instagram-only page (no email form):
   - `/signin?preview=signin[&step=code&state=sending|verifying|wrong|expired|resend|limit][&error=…]`. The preview field starts filled with `noor@example.com`. An email containing `limit` is refused after its first send (until dev restarts); one containing `fail` never sends. Code `000000` is wrong, `111111` expired, any other code goes to `/signin?preview=connect`.
   - `/signin?preview=connect[&returning=1][&disconnected=1][&error=…&handle=…]`
   - `/settings?preview=settings[&error=oauth_account_connected&handle=…]`
   - `/delete?preview=email`
3. **Demo session:** on `/signin` (no `?preview`) press **Continue with Instagram**; with no Instagram secrets it signs you in as `demo`. Then `/insights?view=pitchkit&contact=offer|offer-long`, `?view=pitchkit&sample=kit`, `?view=history&history=sample`, `?token=expiring|dead`, `?grid=pulling|retrieving`, `?menu=open`, `?view=pitches` (needs the pitches flag).
4. `/k/demo?sample=kit|pitch&theme=paper|studio|report` needs no session (no live Instagram secrets).

### Rules

- Never sign in with Randy's email or Instagram. Never change live data (no hide/restore, profile, pitches, disconnect or delete on a real kit).
- On live, block every non-GET request in the test browser. The only exception: invalid emails the server refuses (`foo@bar`), which send nothing. A valid email POST to `/auth/email` sends a real email.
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
| X-10 | Footer links. | **Privacy** opens `/privacy`; **Support** is a `mailto:` link. |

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

## CI. Connect Instagram dialog

**Dev** `/signin?preview=connect`. Live needs **Inbox**.

| ID | Steps | Expected |
|---|---|---|
| CI-1 | Open it. | Dialog (phone: bottom sheet) "Build your live media kit", subtitle "Connect Instagram once and Pitchkit keeps your numbers, audience and best posts up to date."; carousel "What you get" (the sample creator on slide 1 is the letter avatar "NH", never a photo of a person); Platforms: Instagram row with the Professional note and **Connect** (name "Connect Instagram"), focused on open; then the disclosure "We use your email to sign you in and to send you account and kit alerts. We only use your public posts…"; then "Signed in as {email}" + **Sign out**. Outside the panel a pill with Privacy · Support · Delete your data. |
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
| IG-3 | Account settings → **Disconnect Instagram…**. **Demo** | AlertDialog "Disconnect Instagram?", focus on **Keep connected**; tells you to remove Pitchkit in Instagram's settings; "Want to erase everything instead? Use Delete account". |
| IG-4 | **Keep connected**. **Demo** | Closes, focus back on the trigger, nothing changes. |
| IG-5 | **Disconnect Instagram**. **Randy-only** | "Disconnecting…", then the Connect screen returning variant with the "Instagram disconnected" Notice once; `/k/<handle>` 404s; still signed in. |
| IG-5b | **Disconnect Instagram** on the demo session. **Demo** | Refused: "Couldn’t disconnect. Nothing changed. Try again." inside the confirm, focused. |
| IG-5c | **Delete account** link in the Disconnect confirm. **Demo** | Closes it and opens the Delete confirm in Account settings. |
| IG-6 | Reconnect the same Instagram. **Randy-only** | Same handle and URL; history, intro, rates, pitches and hidden posts back; kit live again. |
| IG-7 | Reconnect after renaming on Instagram. | **Not built (WHA-313):** no UI offers "Update kit URL to @{new}"; only `update_handle=1` on the OAuth callback. Expected today: the URL stays the old handle. |
| IG-8 | Disconnect, connect a different Instagram. **Randy-only** | New kit from zero at its own handle (`-2` on collision); old `/k/<old>` 404s; no contact email (the offer banner returns). |
| IG-9 | Disconnect the new one, reconnect the first. **Randy-only** | First kit back with history, profile, rates, pitches; second parked (404). |
| IG-10 | Still connected, connect a different Instagram. Dev `/settings?preview=settings&error=oauth_account_connected&handle=x` | `/settings` with a Notice at the top of Account settings, focused, `role=alert`: "@x wasn’t connected", "…Disconnect it below first, then connect @x."; `error`/`handle` drop from the URL; never in the first-connect dialog. |
| IG-11 | Instagram on another Pitchkit account. Dev `/signin?preview=connect&returning=1&error=oauth_account_taken&handle=x` | Notice replaces the carousel, focused, `role=alert`, "@x is already on another Pitchkit account", nothing about the other account; button **Connect a different Instagram**. |
| IG-12 | Switch refused by leftover data (a no-login row holding that Instagram). **Unit** `lib/switch-instagram.test.ts` | Connect succeeds onto the account (claim), never refused or signed in as `demo`. |
| IG-13 | Token banners. **Demo** `?token=expiring|dead` | "Your Instagram connection expires soon" / "Your stats stopped updating" + **Reconnect Instagram**; public kit keeps the last snapshot. |

## IN. Insights (`/insights`)

**Demo** for display; real data is **Randy-only**.

| ID | Steps | Expected |
|---|---|---|
| IN-1 | Open `/insights`. | Header: Pitchkit label, segmented control (Insights · Pitchkit · History, plus Pitches when pitch links are available), Avatar. Switching segments changes the view, not the URL; `?view=` only deep-links on load. |
| IN-2 | Stats. | Four Stats: followers, Engagement rate, reach, saves. Spelled "Engagement rate", never "ER"; its info tooltip shows the formula. Missing reach hides Engagement rate. |
| IN-3 | Reach chart and Audience. | Chart from the series; thin/zero series → "No data" band, never zeros. Empty audience → "No audience data yet". Both can show at once. |
| IN-4 | Recent proof tabs. | Read-only, no kebab; six posts, saves then reach then likes. |
| IN-5 | Loading `?grid=pulling` and `?grid=retrieving`; Refresh. | Skeleton for first connect; header + chart loading for refresh; no layout jump. |
| IN-6 | Avatar menu (`?menu=open`). | Account settings, Share kit, Disconnect Instagram…, Sign out. Enter opens it; Esc closes and returns focus. Arrow keys: check first (hand-built `role=menu`) before filing. |
| IN-7 | Sign out. | No confirm; `/signin`; `/k/<handle>` still public; `/insights` now goes to `/signin`. |
| IN-8 | Share kit (avatar menu or owner bar). | Copies `{current origin}/k/<handle>`; toast "Kit link copied" / "The public kit URL is ready to paste." |

## HI. History

| ID | Steps | Expected |
|---|---|---|
| HI-1 | `?view=history&history=sample`. **Demo** | Follower/reach history from stored days only; partial months marked; no invented trends or deltas. |
| HI-2 | Account under 2 months. **Demo** | Honest empty state, not zeros. |
| HI-3 | Phone. | Charts fit (X-1); axis labels readable. |

## PK. Your Pitchkit (owner kit editor)

**Demo** `?view=pitchkit`.

| ID | Steps | Expected |
|---|---|---|
| PK-1 | Open the Pitchkit segment. | Kit in its theme in edit mode: Edit buttons (profile, rates, brands, contact), "From Instagram" badges, "Only you see this" cards for missing pieces. Owner bar: theme control, Preview, Share kit (phone: Share icon on top, Theme/Preview bottom bar). |
| PK-2 | No contact email, email account: `&contact=offer` and `offer-long`. | "Brands can’t reach you yet" with **Use {sign-in email}** and **Use a different email**. A long email wraps inside the banner (X-1). |
| PK-3 | **Use {email}**. | "Saving…", then toast "Contact email added" / "Brands can now email {email} from your kit."; banner gone; focus on the contact section's Edit. Nothing saved before the press. |
| PK-4 | **Use a different email**. | "Contact" sheet opens with focus on **Close sheet**. Invalid address: "Enter an email like name@example.com."; valid: "Saved" toast. |
| PK-5 | Demo session without `contact=`. | Plain **Add your email** banner (legacy Instagram-only). |
| PK-6 | Edit profile, rates, brands. | Sheet (side on desktop, bottom on phone). Profile and contact sheets: Cancel/Save, "Saved" toast; Esc closes and returns focus. Rates and brands editors save on their own. Rates: suggested range owner-only; Story locked until 14 days of Stories. Brands max 8, result label max 24. |
| PK-7 | Hide a post from the kit, then Undo / Restore. | AlertDialog confirm, toast with Undo; "N shown" updates; the public kit drops/regains it after reload. |
| PK-8 | Theme paper/studio/report. | Kit repaints; public kit matches after reload. |
| PK-9 | Preview. | Visitor view with "Back to editing"; no edit marks. |
| PK-10 | **Profile save persists.** Signed in, **Edit profile**: set **City** (e.g. `Chicago, Illinois`) and one other field (**Topics** `Food, Travel` or **About you**), **Save**. Reload `/insights?view=pitchkit`, then open `/k/<handle>` (demo: `/k/demo`). Then the failure path: block `POST /api/kit/profile` in devtools (request blocking or offline), change City, **Save**. **Demo** on a Workers preview; **Randy-only** on live (the SQL/Hyperdrive path: the 2026-12-14 bug only failed there, Demo on KV always passed). **Unit**: `lib/postgres-params.test.ts`. | "Saving…", "Saved" toast, sheet closes. After reload both values show on the owner kit and the public kit (city in the `@handle · City` line, topics as chips). Failure: toast "Could not save kit profile" with the reason, announced (Toaster live region); the sheet stays open with the typed values; nothing changes after reload. |

## PT. Pitches

**Demo** with `PITCHKIT_DEV_MEMORY_PITCHES=1`, `?view=pitches`.

| ID | Steps | Expected |
|---|---|---|
| PT-1 | New pitch: brand, note, valid-until, optional quote. | On create: card with Preview, Copy link, Edit, Archive; brand shown trimmed; link copied; toast "Pitch link copied". |
| PT-1a | Brand is required (Randy 2026-12-13). Keyboard only: with Brand empty, Tab to **Create and copy link** and press Enter; then type only spaces and press Enter; then type a name. | **Create and copy link** stays enabled. Empty or spaces only: nothing is created, "Add the brand’s name" appears under Brand (`aria-invalid`, described by the message, announced), focus moves to Brand. Typing a name clears the error. `POST /api/pitches` with an empty or spaces-only `brand_name` answers 400 `{ error: "brand_required", message: "Add the brand’s name" }`; over 80 characters stays 400 `brand_too_long`. |
| PT-2 | Preview (`?preview=1`). | Pitch page with a "not counted" bar; no view counted. |
| PT-3 | Edit. Also clear Brand (or spaces only) and press **Save**. | Dialog; the form scrolls inside on phone; slug unchanged after save. Empty or spaces only: **Save** stays enabled, the pitch isn't saved, "Add the brand’s name" under Brand, focus moves to it, the title reads "Edit pitch" until a name is typed; `POST /api/pitches/update` answers the same 400. |
| PT-4 | Archive → "Keep pitch" / "Archive" → Restore. | Toast "Pitch archived". The archived link shows "This link has expired" ([PE](#pe-expired-pitch-link-khandleslug-archived)); Restore shows the pitch again. |
| PT-5 | Quote. | "Quote for {brand}" with the total (creator's number or the sum); no quote → kit rates under "Rates". |

## AS. Account settings (`/settings`, Avatar → Account settings)

**Demo**; Dev `/settings?preview=settings`.

| ID | Steps | Expected |
|---|---|---|
| AS-1 | Open it both ways. | Dialog "Account settings": Connected Instagram card (Connected badge, name, @handle, followers, "Last synced …", **Reconnect**, **Disconnect Instagram…**), then Danger zone last. |
| AS-2 | `/settings#danger-zone`. | Scrolls to the Danger zone. |
| AS-3 | Phone. | Centred dialog fits and scrolls inside; X-1/X-2 hold. |
| AS-4 | Esc. | From the avatar menu: closes, stays on Insights, focus back on the Avatar. From `/settings`: closes and leaves the bare `/settings` page (header, avatar, footer). |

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

## PE. Expired pitch link (`/k/<handle>/<slug>`, archived)

**Demo** with `PITCHKIT_DEV_MEMORY_PITCHES=1`: create a pitch, copy its link, Archive it, then open the link in a private window (signed out). The 410 status comes from the Worker (`worker.ts`): check it on `npm run preview` or a Workers preview; `next dev` answers 200 with the same page. Unit: `lib/pitch-link-expired.test.ts`.

| ID | Steps | Expected |
|---|---|---|
| PE-1 | Open the archived link. | Paper ground; "Pitchkit" brand row (not a link); letter avatar; H1 "This link has expired" (the only heading); "{Name} closed this pitch. Their kit is still live, with this week’s numbers."; **See {Name}’s kit** → `/k/<handle>` in the same tab; `pitchkit.app/k/<handle>` as plain text; footer "Make your own kit" (signed out only) · Privacy · Support, links 44px tall, at the bottom of the viewport. Desktop centred; phone left-aligned with a full-width button. Nothing animates. |
| PE-2 | Status and metadata. | Status 410 (Worker); `<meta name="robots">` noindex. `<title>` and `og:title` "This link has expired · Pitchkit"; `og:image` the static `/og.png`, not the kit card. The brand's name, the note, the quote and the rates appear nowhere in the HTML or metadata. |
| PE-3 | Name over 24 characters, or with a word over 11 characters (no spaces or hyphens); a name ending in s. **Unit** | Button "See their kit", body keeps the full name and wraps; "See Chris’s kit". The button is never more than two lines at 320; no sideways scroll. |
| PE-4 | Keyboard. | Tab: Skip to content, then the button, then the footer links. |
| PE-5 | Not counted. | No beacon request (`/api/v/…`) from the page; the pitch's views stay the same in the Pitches tab. **Unit** for the beacon endpoint (archived → nothing stored). |
| PE-6 | Restore the pitch, reload the link. | The pitch page again (status 200, beacon back). |
| PE-7 | Archived pitch whose kit is offline (Disconnect Instagram) or deleted. **Unit** | Today's "Not found" 404, unchanged; nothing says a pitch existed. |
| PE-8 | A slug that never existed; a pitch past its valid-until date. | Unchanged: 404 "Not found"; a past valid-until still shows the pitch page. |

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

The contact-email offer (PK-2 to PK-4) shipped as a feature in #101; its rows guard it.
