# Pitchkit MVP plan

**Docs:** [README](./README.md) · [plan](./PLAN.md) · [architecture](./ARCHITECTURE.md) · [data](./DATA.md) · [glossary](./GLOSSARY.md) · [AGENTS](./AGENTS.md)

Product lives on **pitchkit.app**. Columns: [DATA.md](./DATA.md). Picture: [ARCHITECTURE.md](./ARCHITECTURE.md). Stats vocabulary: [GLOSSARY.md](./GLOSSARY.md). Kit-space SWOT: [SWOT.md](./SWOT.md). Free promise / lights-on: [LIGHTS-ON.md](./LIGHTS-ON.md). IA: [IA.md](./IA.md).

**Look:** WMDS (`@thewhatmatters/wmds`). Name on the site is Pitchkit.

---

## Stack (locked)

| Piece | Choice |
|---|---|
| App | Next.js App Router + TypeScript + Tailwind v4 |
| UI | **WMDS** (`@thewhatmatters/wmds`) — pattern-first. Import components and `@thewhatmatters/wmds/styles.css`. Layout (`grid`, `gap`, `max-w`) stays in the app. No shadcn. No ad-hoc `rounded-full bg-*` buttons. |
| Icons | Lucide via WMDS props |
| Motion | `motion` peer when a WMDS component needs it |
| Install | `"@thewhatmatters/wmds": "0.6.3"` from the npm registry (prebuilt; imported under its own name since 2026-12-18, no npm alias; 0.6.3 = 0.6.2 plus the Chart reference series (dashed previous-period line, `dateKey`, `missingLabel`); 0.6.2 = 0.6.1 plus two Combobox fixes: Enter while loading keeps the typed text, 44 × 44px clear tap area). 0.6.1 = 0.6.0 plus WMDS #169. 0.6.0 = the previous pin `7515025b0beb9537d0a0f91b1d5dac6f732234e0` plus WMDS #167 (Combobox server search, clear control, row descriptions). Previous pin: (WMDS main after #166 merged: Skeleton reduced-motion hydration, no More flash on a big resize; with #151–#162: Sheet.Outside, CodeInput without JS, CodeInput, ResendButton, Carousel controls, ConnectionList, Dialog.Outside, Button status announcer, Toaster region, AlertDialog sheet-on-mobile + buttonSize). How to consume: WMDS `CONSUMING.md`, Examples/PitchKit → Pattern — creator Insights (`examples-pitchkit--creator-insights`), Pattern — creator Insights (loading) (`examples-pitchkit--creator-insights-loading`), State — insufficient reach data (`examples-pitchkit--insufficient-reach-data`), State — insufficient audience data (`examples-pitchkit--insufficient-audience-data`), State — insufficient reach and audience data (`examples-pitchkit--insufficient-reach-and-audience-data`), State — Graph data unavailable (`examples-pitchkit--graph-data-unavailable`), Pattern — shareable PitchKit (`examples-pitchkit--shareable-pitch-kit`), State — shareable insufficient reach (`examples-pitchkit--shareable-insufficient-reach`), Pattern — account settings (owner) (`examples-pitchkit--account-settings-owner`), Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`), Pattern — creator identity (public) (`examples-pitchkit--creator-identity-public`), Pattern — creator identity (owner settings) (`examples-pitchkit--creator-identity-owner-settings`), State — creator identity loading / missing photo / missing name (`examples-pitchkit--creator-identity-loading`, `…-missing-photo`, `…-missing-name`), and Components/Data display/Chart → Pattern — Cartesian no-data gaps (`components-data-display-chart--cartesian-no-data-gaps`) Show code. After login: copy that shell — `<main className="grid-page min-h-screen bg-body [--grid-column-gap:8px] [--grid-max:1140px] [padding-bottom:44px]">`, header `band pb-4` with three-column brand + default hug `SegmentedControl` + `Avatar`, body `band pt-6 sm:pt-8` / inner `band min-w-0 gap-y-6 sm:gap-y-8`. PitchKit segment is Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`; Coming soon retired; **Your Pitchkit** header; theme picker chrome off; no hard `/insights` ↔ `/k/…` nav, no `KitEdit`). Owner selected-post **MoreMenu** lives in `Card.Header` `end` on the PitchKit tab — WMDS `end` is always trailing (`ml-auto`) even when `start` is omitted. Insights Recent proof is read-only. Public `/k/[handle]` nameplate copies creator identity (public). Unsigned `/k/` visitors see a Make your own kit link to `/signin` (`showCreateBand`); signed-in Pitchkit users and the kit owner do not. Account settings copies Pattern — account settings (owner) — Avatar `md` opens a structured Dropdown (Account settings Dialog, Share kit, Sign out). Dialog keeps Connected Instagram → Reconnect → Danger zone (Delete account). No `layout="stretch"`, no `w-full` on the control, no AppFrame `min-h-dvh py-6` replacement surface on Insights, the public kit, or Settings. Legal pages keep `AppFrame` (the landing is the sample-kit `SignInLayout`) `OWNER_GRID_CLASS` with Tailwind `[--grid-max:1140px] [--grid-column-gap:8px] [--grid-gutter:8px]` — not React `style`. `npm test` fail-closes Pattern shell + owner gap tokens, identity nameplate / Settings card, `hidden_from_kit_at == null` **"N shown"** / rank partition, and Hide-from-kit `AlertDialog` dialog semantics. `GridOverlay` and `ExampleGridControls` stay Storybook-only — not product chrome. One `<Toaster position="bottom-right" />` at `app/layout.tsx`. Band children are grid items (`col-span-*`). Insights four-up: `Stat` `col-span-2 md:col-span-4 lg:col-span-3` — not nested `Stat.Group`. Proof ranking is `Tab.Group`. Hide-from-kit on the PitchKit tab uses `MoreMenu` + `AlertDialog` + `toast.add()` Undo through `hideFromKit` / `restoreToKit`. Product toasts pass **title + description** (Share kit, hide, restore, hide/restore errors) — no title-only product toasts. Owner Recent proof partitions `hidden_from_kit_at` on init and when `posts` change — **"N shown"** and rank use `null` only; hidden rows stay with muted Badge + **Restore to kit**. No AppShell / NavRail / owner rail. Do not invent a Pitchkit Grid atom. |
| Compute | Cloudflare Workers via **OpenNext** (official adapter only). Workers Builds non-prod deploy is `npx wrangler versions upload`; `wrangler.jsonc` `build.command` is `npx opennextjs-cloudflare build` so `.open-next/worker.js` exists before upload. |
| DB | Supabase Postgres via Hyperdrive (`HYPERDRIVE` / `HYPERDRIVE_PREVIEW`). Workers use postgres.js on `env.HYPERDRIVE.connectionString` — not `@supabase/supabase-js` and not a serverless driver. Hyperdrive origin is the **direct** DB URI (port 5432), not the transaction pooler (6543). |
| Files | R2 `pitchkit-media` |
| Auth | Instagram Login + Pitchkit httpOnly cookie |
| Charts | WMDS `Chart` only (`@visx/visx` peer). No Nivo in Pitchkit `package.json`. |


**Not used:** D1, Vercel, shadcn, Browser Run, Queues, Workers AI.

**Storybook** lives in the WMDS repo. Copy patterns from there; do not add Storybook to Pitchkit.

---

## Identity and URLs (locked)

**Kit URL:** `pitchkit.app/k/[handle]` — not `pitchkit.app/[handle]`. Root stays landing, Insights, privacy, delete. `/k/` never collides with those.

**Handle** is frozen at first successful connect **by default** (Instagram username; keep `.` and `_`, do not hyphenate periods; `-2` if taken). If they rename on Instagram, **our URL does not change** unless they opt in on reconnect. Default = keep the existing URL. **No redirect** from the old path. Unknown or disconnected handle → **404**.

**Optional kit URL update (WHA-313):** on reconnect, if Instagram returns a username different from `users.handle`, offer **Update kit URL to @{new}** with a clear warning that old `/k/…` links will 404 / stop working. Collision if taken: `-2` suffix. Stub Connect does not surface this yet — no live OAuth UI.

**Public from first successful connect.** No publish switch. Ingest builds the kit; `/k/[handle]` is live as soon as the `users` row exists.

**Session:** Instagram proves who they are. Pitchkit still sets an **httpOnly cookie** for Insights, disconnect, and refresh. The cookie is a random opaque token (server-side record `session:<sha256(token)>` in KV, 30-day TTL) — our login, not the Instagram username or token. Continue GET/POST `/auth/instagram` starts Instagram Business Login when `IG_APP_ID` + `IG_APP_SECRET` are set (redirect URI default `https://pitchkit.app/auth/instagram`, exact dashboard match including trailing slash). Secrets missing → stub session for seed handle `demo`. When live secrets exist, `resolveSession` does **not** treat leftover seed `demo` as signed-in (`/signin` shows Continue with Instagram; `/insights` goes home). Public `/k/demo` stays. If `resolveSession` succeeds (stub seed, SQL user, or Graph KV snapshot), `GET /` and `GET /signin` redirect to `/insights` — do not show Continue with Instagram to an already-authenticated owner. Signed-out visitors still get disclosure / Professional / personal-fail / persist-fail / distinct OAuth fail alerts (`oauth_state`, `oauth_exchange`, `oauth_me`, `oauth_poll`). Failed live OAuth finish clears `pitchkit_session` (so a leftover `demo` cannot strand reconnect). `writeGraphSnapshot` tries SQL when available, then KV `graph:` — never refuse KV solely because Hyperdrive is bound; thrown SQL errors return false and still take the KV path. After a successful persist, mint a server-side session for the in-memory snapshot handle and redirect `/insights` — do not re-read via `resolveSession` (a KV miss would recreate the Connect loop). That 303 sends a **single** `Set-Cookie` for the session (OpenNext/Workers can fold a paired oauth-state clear and leave leftover `demo`). Live finish never assigns that cookie/handle as `demo` when `/me` returns a real username — a Graph snapshot stuck on handle `demo` (stub/seed contamination) escapes via unique-handle rules and is rewritten under the new handle. Stub/seed without secrets still uses `demo`. If both writes fail, do not set the session cookie — redirect `/signin?error=persist`. If Insights poll fails after `/me` (non-personal), persist a minimal snapshot (user from `/me`, empty media / reach / audience) and still log in. **Sign out** (`/auth/sign-out`) clears `pitchkit_session` + `pitchkit_hidden` only; the public kit stays up. **Delete account** (`POST /auth/disconnect`, `confirm=delete`) clears those cookies, erases the creator's SQL rows and KV keys (including every session), and 404s `/k/[handle]`. **Disconnect Instagram** (`POST /auth/instagram/disconnect`) keeps the account and history: token deleted (SQL `users` + `connections`, KV snapshot), polling stops, `/k/[handle]` 404s, session kept, handle reserved; reconnecting the same Instagram user id resumes. **Switch Instagram:** after a disconnect an email account may connect a different Instagram — it starts from zero at its own handle; the old kit is parked (kept, not shown, not polled, token stays deleted) and comes back if that Instagram is reconnected later. One kit at a time (a different Instagram while one is connected is refused: `oauth_account_connected`, landing on Account settings with an error Notice), no switcher or multi-kit UI (later paid tier), another account's Instagram stays refused (`oauth_account_taken`; the Connect dialog replaces its carousel with an error Notice naming the refused `@handle`, says to switch accounts in Instagram first or email support, button **Connect a different Instagram**, focus on the Notice; nothing about the other account), Delete account erases every parked kit (DATA.md). No Meta revoke (Instagram Login documents none). `/insights` without the cookie goes `/signin`. `/k/[handle]` does not need it. Personal Graph account → `/signin?error=personal`.

**QA test login (Randy 2026-12-18):** exactly one address, Workers secrets `QA_LOGIN_EMAIL` + `QA_LOGIN_CODE` (never in git, docs or logs), signs in through the normal email routes with a fixed 6-digit code and no email (`lib/qa-login.ts`). Off when either is unset/empty or the code is not 6 digits or weak (one repeated digit, a straight run like 123456/654321). Exact match after `normalizeEmail`; constant-time code check; same send/verify rate limits and pending-cookie + same-origin checks as every address; same reply as any address. It reaches an ordinary email account (no Instagram, stable `auth_user_id` derived from the address, no Supabase user). Play-by-play: `docs/QA.md` → QL.

**Change email (Randy 2026-12-18):** Account → Email → **Change email**, owner session + same-origin POST only. Mechanism: Supabase's email-change OTP (the only mail path is Supabase Auth; no new provider). The Worker mints a short-lived Supabase token for the account's own Auth user (admin `generate_link` magiclink + `verify`, no email sent; needs `SUPABASE_SERVICE_ROLE_KEY`), calls `PUT /auth/v1/user {email}` (pending on the same Auth user; no Auth user for the new address until confirmed, and none if never confirmed), then logs that token out. `POST /auth/email/change/verify` checks the code with `verify type=email_change` (same Auth id), then `UPDATE users SET email`. Order: Supabase first, then SQL (tried twice); if SQL misses, the new address still signs in to the same account (match on `auth_user_id`) and sign-in rewrites `users.email`; the old address is refused until then. Pending: KV `email-change:<accountId>` `{ newEmail, sessionKey, authUserId, attempts, expiresAt }`, 10 min; read only by the session that asked; a new request replaces it; 5 wrong codes clear it. Limits: 5 sends/h per account, per address (shared with sign-in) and 20/h per IP; 8 tries/15 min per account and per address, 40 per IP. Taken (another `users` row, another Supabase Auth user, the QA address) → "That email already has a Pitchkit account." before the code step (Supabase refuses the request for an address another Auth user holds; counted first). Same address → said; invalid → field error. QA account refused. After: this session stays, all other sessions of the account end; the old address is an unknown address again (new empty account). Dashboard: "Change Email Address" template shows `{{ .Token }}` (no link), Secure email change off. Notice to the old address: Supabase's own security notification if enabled; none from Pitchkit. Play-by-play: `docs/QA.md` → CE.

Owner home: `/insights`. Pattern header (hug SegmentedControl) toggles Insights vs Pattern — owner PitchKit (Coming soon retired; **Your Pitchkit**). Brands only get `/k/[handle]` (shareable Pattern freeze; no owner nav). Edit on the owner tab is hide/restore posts + intro/brands.

Seed: `/k/demo`.

---

## What we offer (v1)

| Who | What |
|---|---|
| Creator | Continue with Instagram (Professional). Land on Insights. Share the kit URL. Reconnect, sign out, delete account. Phone works. |
| Brand | Open the kit. No account. |

No extra onboarding. No PDF in v1. No TikTok in v1. No bio, website, rates, “contact for collab,” or geo on the **public kit**. `/insights` is the owner Graph layout (WMDS Pattern — creator Insights Show code shell + `PageHeader`, four-up Stat, `Chart.Cartesian` + `Chart.RankedBars`, read-only Recent proof). Primary nav is the Pattern three-column header (PitchKit label + hug `SegmentedControl` Insights / PitchKit + `md` Avatar) — no AppShell and no duplicate tabs on the page. Avatar opens the account Dropdown. Delete lives in Account settings, not the footer. Centered Privacy + Support footer. Mixes as `Chart.RankedBars`, not a map. Hide/restore posts through `hideFromKit(mediaId)` → `POST /api/media/hide` and `restoreToKit(mediaId)` → `POST /api/media/restore` (WHA-312). Success `{ mediaId, hiddenFromKitAt }`. Schema `media.hidden_from_kit_at`. Public kit filters before `selectSixPosts`; owner Insights keeps the row. FE partitions `hidden_from_kit_at` so Insights reload **"N shown"** excludes hidden (Restore chrome stays). Seed SoT is KV `HIDDEN_KIT` (`hidden:<userId>`) until Hyperdrive; when Hyperdrive is bound, SQL `media.hidden_from_kit_at` is SoT. httpOnly `pitchkit_hidden` is the owner reload mirror. No localStorage. No new Postgres columns for identity typed holes.

---

## Kit math (locked)

**Six posts / Recent proof:** among posts we fetched with `posted_at` in the **last 30 days**, rank **saves, then reach, then likes** (missing Insights sort last). Fill from older fetched posts only if we do not have six in-window. Insights UI label is **Recent proof**, with `Tab.Group` display sort (Reach / Engagement / Saves). Kit math stays the locked rank. Owner PitchKit MoreMenu can hide a post from the kit (`AlertDialog` confirm + toast Undo with title + description). Restore to kit uses the same toast pattern. Insights Recent proof is read-only.

**Engagement rate:** `(likes + comments + saves + shares) / reach` on those six (unlocked 2026-09-18). Account rate is **sum(interactions) ÷ sum(reach)** on posts with Insights `reach` > 0 — not an average of per-post rates. Hide (or show —) when reach is missing, null, or 0. **Do not** fall back to ÷ followers. Same formula on the public kit and Insights. If Insights are missing, hide Engagement rate, reach, and saves, and omit the optional chart (graph-unavailable). Saves/shares are media insights `saved` / `shares` (Instagram Login), not Facebook-only `saved_count` / `shares_count`. Spell **Engagement rate** (never “ER”).

**Chart series:** Insights kit payload exposes one `reach_series` (`{ day, reach }`, `day` = YYYY-MM-DD UTC). Account reach day buckets (stories + ads). When Insights exist but the series is missing, too thin, or all-zero, keep the Reach Card and paint State — insufficient reach data (`No reach data yet` / `Instagram hasn’t sent any daily numbers yet.`; on Insights only when the range has no stored day at all) — centered empty well (muted **Badge** “No data” → title → body, title↔subtext `gap-2` / ~0.5rem, same centered Badge stack), do not hide the band, do not use Skeleton / `Chart.Loading`, and do not invent 30 zeros. Partial calendar holes in a plottable window use Chart.Cartesian `noData` hatch (`null` / omitted days; `0` is plotted) — keep the Show-code `noData` label, wire it type-safely onto `Chart.Cartesian` so deploy typecheck does not require cached `ChartCartesianProps` to declare `noData`, do not invent hatch UI, and do not hatch the full-card empty or loading wells. Graph-unavailable (`!hasInsights`) still **omits** the optional Reach region. `/insights` reads `owner.reach_series` only. Pattern ReachCard: `Chart.Cartesian` at `minHeight` 344 with daily reach plus a constant Typical reach reference from the existing `typicalReach` median (not a second Graph time series), `Chart.Legend`, `animate="none"`. Header: **Reach over 30 days**. First Graph connect / `?grid=pulling` copies Pattern — creator Insights (loading) (Stat `loading` + Skeleton Reach/Audience wells + six proof placeholders). Retrieving after chrome is up / Refresh is Header + `Chart.Loading` (`?grid=retrieving`). No Stat `trend` deltas. Audience uses `Chart.RankedBars` from live `follower_demographics`. Empty mixes (0 rows / &lt;100 followers / omitted) keep the Audience Card with State — insufficient audience data (`No audience data yet` / `Connect Instagram Insights demographics when available.`) — centered empty well (muted **Badge** “No data” → title → body, title↔subtext `gap-2` / ~0.5rem), do not omit the Card, do not use Skeleton / `Chart.Loading` for that empty, and never EXAMPLE percents or `audience ?? SEED_AUDIENCE`. When both Graph series are unusable, keep both Cards (`examples-pitchkit--insufficient-reach-and-audience-data`). Honest `0` only when Graph returned a zero count. Owner demo seed (no token) includes ~30 labeled example reach points; audience stays empty (insufficient well, not EXAMPLE mixes). Public `/k/demo` omits Insights. Live token → Graph poll on Insights load when `fetched_at` / `polled_at` is older than 6 hours, or Refresh.

**Pending days and partial totals (2026-12-15, locked):** `INSTAGRAM_PENDING_DAYS = 2` in `lib/week-rows.ts` (today and the day that just closed, days ending at Graph `end_time`, midnight Pacific). A day there with no numbers is pending ("Gathering data"): not hatched, not "No data", not missing. An older day with no numbers is a gap. One missing day never wipes a total: every range headline, the Daily reach tile and each Week by week row show the sum of the days we have and name what it covers (strings in `lib/copy.ts`, Product Designer's spec). A partial total with a gap never compares; one partial only by pending days compares like with like (its k reported days against the previous period's first k days, both spans named; none if any of those previous days is missing; `COMPARE_REPORTED_DAYS`, on since Product Designer 2026-12-18). **Compare to previous period** (Insights, Reach only): WMDS Switch, on by default, session only; the chart adds the previous period as WMDS's dashed reference series (`previousPeriodSeries`), hidden when there is no previous period, "The previous 30 days only has numbers from <date>." when the history starts inside the previous period (the number follows the range); the Daily reach tile's change line is the same with the switch on or off. Gaps over half the range → no total. Pending days are left unhatched in the chart (`noData.ranges` lists gap runs only). The cron retries a creator every 3h (`POLL_RETRY_HOURS`) while yesterday has no reach and the day before has; the schedule and row keys are unchanged. Range picker: 7 days, 30 days, 90 days, Year are open to everyone with no lock and no Pro label until Pro exists (`rangeOpen` keeps the plan seam).

**Carousel:** first child frame (cover) into R2. **Video:** poster only on the kit, never the file.

**Own objects (Randy unlocked country, age, gender 2026-09-02):** not Stats. Meanings: [GLOSSARY.md](./GLOSSARY.md). `follower_demographics` breakdowns `country` / `city` / `age` / `gender` are live (v25/v26 Insights, Instagram Login). ≥100 followers or the metric is omitted — keep the owner Audience Card with the insufficient-data well (see below); don’t paint invented zeros. Top 45 only. Graph returns integer counts in `total_value.breakdowns.results.value`, not percents. Our math: % of located sample = `value / sum(results)`. **Never** % of `followers_count`. Backend persists those counts as objects when Insights lands; no extra Graph columns.

- **Country mix** — own object. Insights only. Hide until connected / omitted / empty. Top 45. Ranked % of located sample. **Not a map.**
- **City mix** — finer country job. Same Graph path / math. Audience city ≠ hometown.
- **Age mix** + **gender mix** — still v1 own objects (Randy; not skipped). Same Graph family and math. Age = API brackets as bars. Gender = what Meta returns.
- **Bio** — IG User `biography` (Public). Hide if empty. Not a typed Later blurb.
- **Website** — IG User `website` (Public). Hide if empty.

No IG User location field. No industry. Impressions stay off.

**Later skip:** Rates / From $100 / Contact Me. Stories as a kit section. Profile views + bio-link clicks in the overview. Average likes as a Stat. Stats as a prose paragraph. Look: gallery, custom colors (kit theme light/dark/soft is unlocked). Impressions (deprecated). Industry unless sourced (Later form, not Graph). Creator location unless sourced from IG (none today). Shares: media insights `shares` (not media object `shares_count`, Facebook Login only) — fifth Stat only if the row has room.

**Later vs us (note, not a lock flip):** Later public kit period is last 90 days; we locked a 30-day reach chart. Later IG kit Engagement rate is `(likes + comments + saves + shares) ÷ (reel reach + post reach)` — ours is the same family as of 2026-09-18: `(likes + comments + saves + shares) ÷ reach`, sum÷sum. Later labels “Average” but docs say median (outliers removed) for post/story stats; our typical reach is already median. Later also lists profile views, avg impressions, stories, reels as separate sections — we skip those. If no posts in 90 days, Later omits (not zeros); same honesty: empty > zeros.

---

## Meta review (screenshots + copy)

**Scopes (Instagram Login):** public media + Insights only — `instagram_business_basic` and `instagram_business_manage_insights`. Nothing else.

**Before the button** (`disclosure_version` = 1):

> We use your Instagram profile, public posts and Insights only to build your media kit. We don’t read DMs, who you follow, or unfollowers. Deleting your account erases your kit and the copies we stored.

Short: *Public posts and Insights only. No DMs. No following list. Deleting your account erases everything we stored.*

**Privacy:** `https://pitchkit.app/privacy`  
**Delete-all:** owner Account settings Dialog (**Delete account**, title “Delete your Pitchkit account?”) in the Danger zone (confirm **Delete account** / **Cancel**, focus on Cancel; route `/auth/disconnect`): `lib/creator-erase.ts` deletes Postgres `users` + `media` and every KV key for the creator (`graph:*`, `hidden:`, all sessions) immediately. Meta's data deletion callback (`POST /api/meta/data-deletion`, `IG_APP_SECRET` or, when set, `META_APP_SECRET`; neither → 503; matched on `ig_user_id` or `ig_app_scoped_id`) runs the same erase; Meta's deauthorize callback (`POST /api/meta/deauthorize`, same check) runs Disconnect Instagram (tokens deleted, kit offline, data kept); status at `/data-deletion/status?code=`. `/delete` and `/data-deletion` stay Meta review; they are not the primary owner path.

**Professional only.** Business **or** Creator. Personal accounts cannot power Insights. If Graph says personal / login fails for that reason, land `/signin?error=personal` and show:

> Pitchkit works with Instagram Professional accounts (Business or Creator). In Instagram, switch to Professional, then try again.

**Stub vs live OAuth:** same `users` / `media` schema. Stub fills the same columns. Secrets missing → stub + seed `demo`. Testers with `IG_APP_ID` / `IG_APP_SECRET` use Instagram Business Login. A legacy cookie holding a bare username (`pitchkit_session=demo`) has no server-side record and is not a session — `resolveSession` returns null so they hit Continue with Instagram. Successful live finish overwrites that cookie with the persisted handle on a single `Set-Cookie`. Persist tries SQL then KV `graph:` after Graph; false (and `/signin?error=persist`) only if both writes fail. Optional operator `IG_USER_TOKEN` polls Graph for live users without an encrypted token. Never resolve or use it for seed `DEMO_HANDLE` / the demo user — owner demo stays the in-repo seed (handle stays `demo`) on the stub path only. Public `/k/demo` stays seed. Do not fork the data model.

Screencast to capture: disclosure on connect → Instagram permissions → Insights inventory → copy link → public `/k/[handle]`.

---

## Storage and delete (locked)

**R2:** kit images are **publicly readable** (these posts are already public). Not expiring signed URLs — those break the kit and messages. SQL stores keys only.

**Disconnect / delete-all:** synchronous on the request. Delete `users`, `media`, and every KV key for the creator; `r2://…/{user_id}/` joins when R2 copies exist (none today). Kit URL 404s. `weekly_counts` stay only if they cannot identify a person.

**`consent_index`:** bool, **default off**. Opt-in to anonymized rollups, not the connect-screen disclosure.

A rollup **may** contain: a time bucket, a metric name, a hashed or global cohort, an integer. **Must not** contain `user_id`, `ig_user_id`, handle, name, tokens, captions, or permalinks.

**`TOKEN_KEY`:** Workers secret. Encrypt tokens at rest. Rotate by re-encrypting. **Never in git.**

---

## Graph and tokens (locked)

**API version:** pin in config (`GRAPH_API_VERSION`, start at `v25.0`). Bump on purpose; do not float “latest.”

**New posts:** **poll**, not webhooks. On Insights load, if `fetched_at` older than 6 hours (or they tap Refresh), pull one media page + Insights.

**Instagram deleted a post:** on that poll, drop our `media` row and its R2 object.

**Token revoked or refresh fails:** public kit **stays** on last Postgres/R2. Owner sees **Reconnect Instagram** in Account settings. Cookie still needed to reconnect. Reconnect may offer WHA-313 if the Instagram username differs from `users.handle`.

---

## Ops (day one)

| Thing | v1 |
|---|---|
| Supabase | One project. **Region:** choose when we create the database. Point Hyperdrive at the **direct** Postgres URI (port 5432). Do not use the transaction pooler (6543) — Hyperdrive already pools. |
| Hyperdrive | Prod binding `HYPERDRIVE`. Preview binding `HYPERDRIVE_PREVIEW`. Config `pitchkit` (`bf225442516d44f599e083b72df886cd`) — same id for preview MVP. Bound in `wrangler.jsonc` (live Supabase has `db/001`–`016`). **Emergency:** comment the bindings out for KV-only; KV fallback stays. Apply `db/*.sql` with `npm run db:apply`. OpenNext typecheck: postgres.js `sql.unsafe` rows assert through `unknown` onto `SqlQueryRow` (`asQueryRows` in `lib/postgres.ts`) — do not `as T[]`. |
| R2 | Bucket `pitchkit-media`; public read for kit objects |
| Cloudflare | **randy@whatmatters.so**. Domain `pitchkit.app` on the Worker. |
| Secrets | `IG_APP_ID`, `IG_APP_SECRET`, `TOKEN_KEY`, Hyperdrive. Never commit values |
| Support | **support@pitchkit.app** (`SUPPORT_EMAIL`) on the connect page, the public kit footer, /privacy and /terms; also the security contact. Not a Postgres column. |

No D1. No Vercel. No Browser Run. No shadcn. No Storybook in this repo.

---

## Auth and first-run

```text
Landing (disclosure + Professional note + support)
  → Continue with Instagram (stub or live)
  → upsert users by ig_user_id
  → httpOnly session cookie
  → one page of media + R2
  → kit is public at /k/[handle]
  → redirect /insights
```

---

## Product surface

**Jobs (locked, User Research + Design, 2026-09-02):**

| Who | Job |
|---|---|
| Brand on `/k/[handle]` | Spend or pass in ~30s — is the audience real, how many people actually see a post, is the content worth keeping. |
| Creator on Insights | Same numbers as `/k/[handle]`, labeled — will this kit survive a brand checking the public grid before they share the link. |

| Route | Who | What |
|---|---|---|
| `/` | anyone | Signed-out: pitch, disclosure, Professional note, Continue with Instagram, quiet demo-session line under the button, support. Do not lead with stub-token / “no Instagram token” language. `/signin?error=personal`, `/signin?error=persist`, `/signin?error=oauth_state`, `/signin?error=oauth_exchange`, `/signin?error=oauth_me`, and `/signin?error=oauth_poll` stay on this chrome. Resolvable session (`resolveSession`) redirects to `/insights` — same landing chrome, no second signed-in home. Live secrets + leftover seed `demo` cookie is not resolvable. Signed in by email with no Instagram yet: the owner admin as an inert, `aria-hidden` WMDS `Skeleton` (`OwnerAdminSkeleton`, real owner-bar / kit-grid containers, `h-dvh` no scroll, WMDS light) under a non-dismissable connect step (`ConnectInstagramDialog`, Product Designer's restyle, Wonder "02b Connect Instagram dialog"): WMDS `Dialog` (600px) on desktop, WMDS bottom `Sheet` on phones; no close, Escape/scrim do nothing. Title **Build your live media kit** + subtitle, a 3-slide benefit WMDS `Carousel` (scrubber + "1 of 3", WMDS `controls` Previous / Next `aria-disabled` at the ends, no autoplay), the platform list (WMDS `ConnectionList`: Instagram row, Connect posts `/auth/instagram`, pending **Opening Instagram…**; the error replaces the Professional note and the border turns error), `DISCLOSURE_V2`, then “Signed in as {email}” + Sign out only. Initial focus on Connect. No Delete account in the dialog. No links pill outside the panel (Randy 2026-12-18: on phones it sat over the dimmed page above the sheet); a quiet **Privacy policy** link (`CONNECT_PRIVACY_LINK`, 44px on phones) sits under `DISCLOSURE_V2`, and `/privacy` links Support and `/delete`. No AppFrame / SupportFooter there; a `<noscript>` card keeps the forms and links working without JS. Dev check: `PITCHKIT_DEV_CONNECT_PREVIEW=1 next dev` → `/signin?preview=connect` (`&error=oauth_exchange`; cancelled `&error=oauth_cancelled`; refusal `&error=oauth_account_taken&handle=…`, add `&returning=1` for the after-disconnect variant; still connected: `/settings?preview=settings&error=oauth_account_connected&handle=…`; cancelled Reconnect: `/settings?preview=settings&error=oauth_cancelled`). |
| `/insights` | owner cookie | Graph-only Insights matching WMDS Pattern — creator Insights Show code shell (hug `SegmentedControl` in a three-column PitchKit / control / Avatar header) plus `PageHeader`, four-up `Stat` (`col-span-2 md:col-span-4 lg:col-span-3`), outlined `Chart.Cartesian` + `Chart.RankedBars`, **Recent proof** with `Tab.Group`. Spell **Engagement rate** (never “ER”). Formula lives on the Engagement rate Stat info `Tooltip` (`ENGAGEMENT_FORMULA`), not a PageHeader headline. No invented period-over-period trends. Insufficient `reach_series` (missing / thin / all-zero with Insights) keeps the Reach Card empty band. Graph-unavailable omits the optional Reach region. First-connect loading is the skeleton Pattern; Refresh retrieving is Header + `Chart.Loading`. Empty audience mixes keep the Audience Card insufficient well (`No audience data yet` / `Connect Instagram Insights demographics when available.`) — never EXAMPLE percents. Both empties can show at once when both Graph series are insufficient. Insights **Recent proof** is read-only (no Manage kebab). Hide/restore `MoreMenu` + `AlertDialog` + `toast.add()` Undo lives on the PitchKit tab via `hideFromKit` / `restoreToKit`. Share kit also `toast.add()` with title + description. Owner proof partitions `hidden_from_kit_at` (`"N shown"` + rank = visible only). PitchKit segment is Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`: **Your Pitchkit** / **Edit what brands see on your public kit.** + Share kit + same shareable 4-KPI / full-width reach / compact top-3-countries body + hide/restore; Coming soon retired; theme picker chrome off) plus Pattern — intro (owner) and Pattern — past brands (owner). Stored `theme` (default light) still paints `data-theme`. Intro is Pitchkit-owned (soft 160 / hard 280; empty = **Add an intro**). Past brands are ordered `{ id, name, logo_key?, result_label? }` (max 8; curated `logo_key` or letter Avatar; optional result Chip max 24; add/edit/reorder + add/clear result). Intro, past brands, and theme persist on the KV Graph snapshot — not SQL / not Instagram biography. Insights PageHeader does not show Share kit. Avatar `md` opens a structured account Dropdown. Reconnect Instagram stays in Account settings. Centered Privacy + Support footer. One root `Toaster`. No title-only product toasts. |
| `/k/[handle]` | public | Pattern — shareable PitchKit Show code (`examples-pitchkit--shareable-pitch-kit`) + Pattern — creator identity (public) nameplate + Pattern — intro (public) + Pattern — past brands (public) + support footer. PitchKit wordmark only. Identity strip: Avatar, display name (hide if missing), `@handle`, followers as context, optional Professional chip, then Pitchkit-owned intro when non-empty (omit when empty). Four Graph KPIs: followers, Engagement rate (hide if no reach), typical reach, typical saves. Compact 30-day reach Card (empty well when the series cannot be plotted — `examples-pitchkit--shareable-insufficient-reach`). Top 3 countries only; omit when Graph has no country series. `data-theme` is `light` \| `dark` \| `soft` from the KV snapshot (default `light`). Past brands `{ id, name, logo_key?, result_label? }` (curated mark or letter Avatar; Chip only when `result_label` is set; static row or overflow marquee); omit the section when empty. Unsigned visitors see a Make your own kit link to `/signin` in the footer line (`showCreateBand`); hide for the kit owner and any signed-in Pitchkit user. No owner nav, Edit, MoreMenu, hide, or Coming soon. Share link stays view even with an owner cookie. Hidden posts stay off this card. Share card (QA KP-7): `og:image` / `twitter:image` (`summary_large_image`) = `/k/[handle]/og.png`, a 1200×630 next/og PNG in the kit's theme with name, `@handle` and the kit's own Followers / Typical reach / Engagement rate (each omitted when the kit omits it), Pitchkit mark, fonts embedded from the repo (`lib/og-fonts.ts`), absolute `https://pitchkit.app` URL with width/height/alt; title = the name with emoji stripped (two lines by measured width from the embedded fonts' advance widths: one size smaller if that fits, else an ellipsis by width; a handle title shrinks to 48px, then an ellipsis; the handle line and stat values/labels fit the same way, so nothing is cut by overflow), or the `@handle` when the name is empty or has letters the embedded Latin fonts can't draw (never a network font fetch, never a missing-glyph box); same load as the page, so an offline kit 404s the card; `Cache-Control: public, max-age=3600`; never the Instagram avatar URL. Pitch pages reuse it. Every other page (and the missing kit) gets the static `public/og.png`. Fictional demo/sample brands are letter avatars only (KP-1). Owner PitchKit segment on `/insights` is the same shareable composition under **Your Pitchkit** (hide/restore + intro/brands editors; theme picker chrome off), not this public URL. |
| `/settings` | owner cookie | Pattern — account settings (owner) (`examples-pitchkit--account-settings-owner`): Avatar `md` opens a structured Dropdown; Account settings Dialog titled Account settings. Body: Connected Instagram + Reconnect Instagram + Share kit `/k/[handle]` + Copy + Sign out + Disconnect + Delete account last. Delete confirm is the RE memo (`Delete your Pitchkit account?`). Same as Disconnect (`POST /auth/disconnect`). No footer delete link. No past-brands or contact slots. |
| `/privacy`, `/delete`, `/data-deletion`, `/data-deletion/status` | public | Meta review; status reads `deletion:<code>`. Signed in, `/delete` carries the Danger zone delete itself (type `@handle`; an email-only account with no Instagram types its email, or DELETE without one) posting `/auth/disconnect` `confirm=delete`; dev check `/delete?preview=email`. |

Responsive: Insights four-up Stats sit on the WMDS page subgrid — each `Stat` uses `col-span-2 md:col-span-4 lg:col-span-3`. Do not nest `Stat.Group`. Recent proof cards use `md:col-span-4 lg:col-span-4`. Public kit uses the shareable Pattern selected-post band (`md:col-span-4 lg:col-span-4`, likes/comments only). Insights, `/k/[handle]`, and Settings copy Pattern Show code bands (`band pb-4` + `band pt-6 sm:pt-8`). Landing `AppFrame` still uses Tailwind `[--grid-max:1140px] [--grid-column-gap:8px] [--grid-gutter:8px]`. `GridOverlay` is Storybook-only.

Personal fail and distinct OAuth errors (`oauth_state`, `oauth_exchange`, `oauth_me`, `oauth_poll`, `persist`) → landing with a short alert. OAuth cancel (`error=access_denied` / `error_reason=user_denied`, Meta Business Login "Canceled authorization") → `oauth_cancelled`, not an error: a neutral info Notice **Instagram wasn’t connected. Try again when you’re ready.** (`CONNECT_CANCELLED_NOTE`, `role=status`, focus stays on Connect) in the Connect dialog's carousel slot on both variants (one Notice: it wins over "Instagram disconnected"), or, for a connected owner's Reconnect, **Reconnect cancelled. Your Instagram is still connected.** (`RECONNECT_CANCELLED_NOTE`, same info Notice) at the top of Account settings (the words follow the real connected state); `error` dropped from the URL once shown. Empty grid is OK. No blank Insights: “Pulling your grid…” until R2 catches up.

---

## Sequences

1. OAuth (or stub) → token.  
2. `GET /me` → `users`. Handle frozen at first connect by default. Optional WHA-313 URL update on reconnect if username differs. Followers + `media_count` live.  
3. One page of media → `media` + R2 (carousel first frame, video poster). Insights nullable.  
4. Cookie → `/insights`. `/k/[handle]` already public.

---

## Build order

1. Next.js App Router + Tailwind v4 on OpenNext Workers. Install WMDS from `github:thewhatmatters/wmds#<sha>` (local `../wmds` still fine). Supabase Postgres via Hyperdrive + R2. Env names in README.  
2. Schema from [DATA.md](./DATA.md) including empty `detections` and `weekly_counts`. Seed `demo`. SQL in `db/`. Apply once with `npm run db:apply` when a Supabase direct URI exists. Until Hyperdrive is bound, `/k/demo` and `/insights` read the in-repo seed (`lib/seed.ts`) with the same types and KV `graph:` snapshots. `wrangler.jsonc` Hyperdrive bindings are commented (emergency KV-only). When `HYPERDRIVE` is later re-enabled, SQL is preferred SoT for live Graph users + hide/restore; `writeGraphSnapshot` still falls back to KV `graph:` if that SQL write fails or throws. `TOKEN_KEY` not required for seed.  
3. Insights + public `/k/demo` (responsive, OG tags).  
4. Cookie + stub Instagram → Insights.  
5. Live Instagram for testers.  
6. Privacy + delete pages; disconnect SLA.  
7. Support line on connect + kit.

---

## Write down, do not build

CV / filling `detections`. TikTok. PDF. Brand dashboard. Kit-view analytics for sale. Browser Run. D1. Vercel. shadcn. Storybook in this repo. Empty `detections` and `weekly_counts` tables are enough.

---

## Skip unless they are on the kit

IG `biography`, website, rates, “contact for collab,” geo. Pitchkit-owned **intro** and **past brands** are on the kit (KV Graph payload, not SQL). Easy to add other columns later. No Instagram biography column.
