# Pitchkit data

**Docs:** [README](./README.md) · [plan](./PLAN.md) · [architecture](./ARCHITECTURE.md) · [data](./DATA.md) · [glossary](./GLOSSARY.md) · [AGENTS](./AGENTS.md)

Canonical list of Postgres tables and columns. Product rules: [PLAN.md](./PLAN.md). Picture: [ARCHITECTURE.md](./ARCHITECTURE.md).

SQL: `db/001_users.sql`, `db/002_media.sql`, `db/003_detections.sql`, `db/004_weekly_counts.sql`, `db/005_media_hidden_from_kit.sql`, … `db/020_users_parked_by.sql` (Switch Instagram), `db/021_places.sql` + `db/022_kit_profile_place.sql` (location, below). Types: `lib/schema.ts`. Query rows from postgres.js are `SqlQueryRow` (`lib/postgres.ts`); OpenNext typecheck asserts them through `unknown` (`asQueryRows`) — do not `as T[]`. Host is **Supabase Postgres via Hyperdrive**. Client: `postgres` (postgres.js) over `env.HYPERDRIVE.connectionString` when the binding is present (`lib/postgres.ts`, `lib/sql-store.ts`) — not `@supabase/supabase-js` and not a Neon/Supabase serverless driver. Hyperdrive origin is the Supabase **direct** DB URI (port 5432), not the transaction pooler (6543). In-repo seed (same columns, not Graph): `lib/seed.ts`. Handle `demo` is frozen. Live kits freeze `users.handle` at first successful connect **by default**; optional update on reconnect if the Instagram username differs (WHA-313). Until Hyperdrive exists the Worker reads that seed and KV `graph:` snapshots. When `HYPERDRIVE` / `HYPERDRIVE_PREVIEW` is bound (non-empty `connectionString`), SQL is preferred SoT for `users` / `media` / `hidden_from_kit_at`. `writeGraphSnapshot` still falls back to KV `graph:` if that SQL write fails, throws, or the SQL client is missing — do not refuse KV solely because Hyperdrive is bound. `wrangler.jsonc` Hyperdrive bindings are commented (emergency KV-only) until SQL persist is fixed; the `pitchkit` config id stays in the TODO. Apply once: `HYPERDRIVE_LOCAL_CONNECTION_STRING='…' npm run db:apply`. `TOKEN_KEY` is not required for seed rows (tokens stay null). The Pitchkit session is an httpOnly cookie (`pitchkit_session` = random opaque token; KV `HIDDEN_KIT` `session:<sha256(token)>` → `{ handle, userId }`, 30-day TTL; `session-index:<userId>` lists that owner's hashed keys; sign out deletes the one session, Delete account deletes all of them, Disconnect Instagram keeps them — `lib/session-store.ts`); Change email ends every session but the one that confirmed it, and keeps its pending change in KV `email-change:<accountId>` (new address, hashed session key, attempts; 10-minute TTL; no schema change), not a Graph column and not the Instagram token.

Photos live in object storage (R2), **publicly readable** for kit objects (already public posts). Do not use expiring signed URLs for the kit. SQL stores keys, not image bytes.

## M1 tables (V1-PLAN-2026-12 §4, db/006–013)

The December plan ([docs/V1-PLAN-2026-12.md](./docs/V1-PLAN-2026-12.md)) wins where this file disagrees until the docs rewrite. Every table below hangs off `users.id` with `ON DELETE CASCADE` and is deleted explicitly by `eraseCreatorData` (`CREATOR_TABLES` in `lib/sql-store.ts`; `schema-sql.test.ts` fails if a new `user_id` table is missing).

| Table / change | File | Columns |
|---|---|---|
| `users` (changed) | `006_users_email_plan.sql` | + `email` (sign-in, unique lower), `auth_user_id` (Supabase Auth user, unique), `contact_email`, `plan` (`free`/`paid`), `stripe_customer_id`, `token_status` (`ok`/`expiring`/`dead`), `last_snapshot_at`, `history_started_at`, `created_at`. `ig_user_id`, `handle`, `name`, `connected_at` become nullable (an email account exists before Instagram is connected). |
| `connections` | `007_connections.sql` | `id`, `user_id`, `platform` (`instagram`/`tiktok`/`youtube`), `platform_user_id`, `handle`, `token_encrypted`, `token_expires_at`, `token_refreshed_at`, `status`, `connected_at`; unique (`platform`, `platform_user_id`) and (`user_id`, `platform`) |
| `kit_profile` | `008_kit_profile.sql` | `user_id` PK, `intro`, `topics[]`, `city`, `reply_note`, `past_brands jsonb` (max 8), `theme` (`paper` | `studio` | `report`, default `paper`, CHECK from `017_kit_theme.sql`), `updated_at`. Moved from the KV payload; KV-only creators move on first read (`migrateKvSnapshotToSql`). `topics` (max 5 × 24 chars), `city` (60), `reply_note` (80) are written by the owner PitchKit tab together with `users.contact_email` (one profile POST); KV-only creators keep the same four fields as the Graph snapshot's `details`. Hidden posts stay on `media.hidden_from_kit_at`. |
| `rate_cards` | `018_rate_cards.sql` | PK (`user_id`, `deliverable`: `reel`/`feed`/`carousel`/`story`), `price` (creator-set whole USD; the only number brands see), `visible`, `suggested_low` / `suggested_high` / `model_version` / `inputs jsonb` (the owner-only suggestion at save time, `lib/rate-model.ts`), `currency`, `usage_lines jsonb` (`[{ kind: one_month | perpetual, percent }]`), `whitelisting_monthly`, `valid_days` (valid until = `updated_at` + days), `updated_at`. KV-only creators keep the same card as the Graph snapshot's `rate_card`. Story stays locked until 14 days of captured Stories. In `CREATOR_TABLES` (erase). |
| `pitches.quote` | `019_pitch_quote.sql` | jsonb `{ items: [{ name, detail, price }], add_ons: [...], total }` (whole USD) set per brand on the owner Pitches tab; NULL = the pitch page shows the kit's `rate_cards` prices under "Rates". A quote shows as "Quote for {brand}"; total = creator's number or the sum of the deliverables. |
| `users.parked_by` | `020_users_parked_by.sql` | uuid → `users.id` (`ON DELETE CASCADE`), partial index; set only on a parked Instagram kit (Switch Instagram below) |
| `account_daily` | `009_account_daily.sql` | PK (`user_id`, `day`); `followers`, `reach`, `views`, `accounts_engaged`, `total_interactions`, `likes`, `comments`, `saves`, `shares`, `profile_links_taps`, `source` (`backfill`/`poll`), `fetched_at` |
| `account_monthly` | `010_account_monthly.sql` | PK (`user_id`, `month`); `followers_start`, `followers_end`, `reach_total`, `views_total`, `posts`, `median_reach_reel/feed/carousel`, `median_story_views`, `engagement_rate`, `audience jsonb`, `days_with_data`, `partial`, `closed_at` |
| `media` (changed) | `011_media_history.sql` | + `views`, `insights_final_at` |
| `account_audience` | `012_account_audience.sql` | PK (`user_id`, `captured_on`); `audience jsonb`, `fetched_at` — weekly + month-end demographics captures |
| `connections` backfill | `013_connections_from_users.sql` | One-off `INSERT … SELECT FROM users` for pre-M1 creators (idempotent) |
| `pitches` | `015_pitches.sql` | `id`, `user_id`, `brand_name` (required: trimmed, inner spaces collapsed, 1–80 chars; the routes refuse empty or spaces-only with 400 `brand_required` + `message` "Add the brand’s name", DB CHECK `length BETWEEN 1 AND 80`), `slug` (unique; brand slug + 13 random base32 chars, 65 bits; page lookups rate-limited per IP), `note`, `valid_until`, `created_at`, `archived_at` |
| `pitch_views` | `016_pitch_views.sql` | `id`, `pitch_id` (cascade from `pitches`), `user_id` (pitch owner, cascade from `users`), `started_at`, `last_seen_at`, `dwell_ms`, `sections jsonb`, `country`, `device`, `referrer_host`, `visitor_hash` (sha256 of IP + UA + pitch + a random daily salt kept 48h in KV `pitch-salt:<day>`; nulled once past the 30-minute merge window; never a raw IP), `counted`, `filtered_reason` |

Snapshot rules (pure, `lib/snapshots.ts`): backfill 90 days in ≤30-day windows; hourly cron takes ≤50 creators with `last_snapshot_at` older than 20h, refetches the last 3 days; refresh tokens ≥24h old within 20 days of expiry; close a month on/after the 3rd; partial = first month or any missing day; never fill gaps.

**Rule:** only Instagram Login + Insights. If Graph does not send it under public posts + Insights, do not add a column.

---

## Places (location pick-from-list, db/021–022)

Reference data, not creator data: no creator key, never erased with an account, written only by `scripts/places-import.mts` (GeoNames, CC BY 4.0 — [docs/ATTRIBUTION.md](./docs/ATTRIBUTION.md)). The app only reads it (`GET /api/places/*`, `lib/places-route.ts`). Runbook and production commands: [docs/PLACES.md](./docs/PLACES.md).

| Table / change | File | Columns |
|---|---|---|
| `place_countries` | `021_places.sql` | `code` PK (ISO 3166-1 alpha-2), `name`, `search_name`, `geoname_id`, `population`, `updated_at` |
| `place_admin1` | `021_places.sql` | `id` PK (GeoNames `US.TX`, `GB.ENG`, `FR.11`), `country_code` → `place_countries`, `name`, `ascii_name`, `search_name`, `geoname_id`, `updated_at` |
| `place_cities` | `021_places.sql` | `geoname_id` PK, `name`, `ascii_name`, `country_code`, `admin1_id` (null when GeoNames has none), `feature_code`, `population`, `latitude`, `longitude`, `timezone`, `retired_at` (set when a newer dump drops the city; never deleted, a kit may point at it), `updated_at` |
| `place_city_names` | `021_places.sql` | PK (`search_name`, `geoname_id`), `is_primary` — one row per Latin spelling (name, ASCII name, alternate names). `search_name` = `normalizePlaceSearch` (accents stripped, lower case, punctuation folded), `COLLATE "C"` so the btree serves prefix `LIKE` without extensions |
| `kit_profile` (changed) | `022_kit_profile_place.sql` | + `place_country_code`, `place_admin1_id`, `place_city_geoname_id` (FKs to the tables above; all null until the creator picks), `place_label` (the kit line at pick time: "Austin, Texas" for US / CA / AU, "Lyon, France" elsewhere, the country alone; `lib/places-label.ts`). `city` (free text) stays and keeps showing on the kit until a place is picked; one-off exact-match mapping: `scripts/places-map-cities.mts`. |

## `users`

One row per creator.

| Column | Type / notes | Source | Refresh |
|---|---|---|---|
| `id` | our primary key | us | never |
| `ig_user_id` | unique | Instagram Login | never (stable) |
| `handle` | unique Pitchkit slug, frozen at first connect by default | from IG username (keep `.` `_`; `-2` if taken) | first connect; optional reconnect update (WHA-313) |
| `name` | display name | Graph | login / refresh. Identity strip hides the heading when blank — never invent a name or bio |
| `avatar_r2_key` | file key; bytes in R2 | Graph profile photo URL → R2 | if photo URL changed. Identity Avatar falls back when missing |
| `followers` | live count | Graph | login / refresh. Identity strip uses this as context; kit Stat stays on the shareable freeze |
| `media_count` | live count | Graph | login / refresh |
| `token_encrypted` | Instagram access token | OAuth | on new token |
| `refresh_encrypted` | Instagram refresh token | OAuth | on new token |
| `token_expires_at` | | OAuth | on new token |
| `connected_at` | | us | once |
| `disconnected_at` | null while live | us | Disconnect Instagram stamps it (kit 404s, polling stops, history kept); reconnect clears it. Delete account deletes the row |
| `parked_by` | → `users.id`, null on live rows (db/020, `ON DELETE CASCADE`) | us | Switch Instagram: set on the parked kit row of an Instagram the email account disconnected and replaced; the row is deleted when that Instagram is reconnected (its kit moves back). Never shown, never polled |
| `consent_index` | bool, **default false** | us | when they opt into anonymized rollups. **Not** the connect-screen disclosure |
| `ig_account_type` | e.g. Business / Media_Creator | Graph, if returned | login / refresh. Identity Professional chip labels Business or Creator; hide when missing |
| `disclosure_version` | int, currently `1` | us | when connect-screen copy changes |

---

## `media`

One row per post we actually fetched. First kit: **one page**, not the archive.

| Column | Type / notes | Source | Refresh |
|---|---|---|---|
| `id` | our primary key | us | never |
| `user_id` | → `users.id` | us | never |
| `ig_media_id` | unique | Graph | never |
| `permalink` | | Graph | if Graph sends an update |
| `posted_at` | | Graph | never |
| `media_type` | `IMAGE` / `VIDEO` / `CAROUSEL` | Graph | never |
| `product_type` | `FEED` / `REELS` / etc. | Graph, if returned | never |
| `caption` | nullable; public | Graph | optional |
| `r2_key` | canonical image or poster; never bytes in SQL | Graph media URL → R2 | if we re-download |
| `like_count` | public | Graph | login / refresh |
| `comments_count` | public | Graph | login / refresh |
| `reach` | nullable until Insights; Engagement rate denominator (hide ER when missing/0) | media insights `reach` | when Insights fetch succeeds |
| `saves` | nullable until Insights; Instagram Login media insights `saved` (not Facebook `saved_count`) | Insights | when Insights fetch succeeds |
| `shares` | nullable until Insights; Instagram Login media insights `shares` (not Facebook `shares_count`) | Insights | when Insights fetch succeeds |
| `impressions` | or `views` / `plays` — use the name Graph sends; nullable | Insights | when Insights fetch succeeds |
| `fetched_at` | last media pull | us | each media pull |
| `insights_fetched_at` | last Insights pull | us | each Insights pull |
| `hidden_from_kit_at` | timestamptz, null = on the public kit | us (hide / restore) | hide / restore |

---

## `detections` (dropped)

Created empty by `db/003`, dropped by `db/014_drop_detections.sql` (V1-PLAN-2026-12 §2: no computer vision). Nothing reads it.

## `weekly_counts`

Create now. **Leave empty** until rollups exist.

Write only when `users.consent_index` is true.

**Allowed:** time bucket, metric name, hashed or global cohort, integer count.

**Forbidden:** `user_id`, `ig_user_id`, handle, name, tokens, captions, permalinks, or anything that identifies a creator.

Column names TBD when the first rollup exists. Empty table is enough for v1. Do not invent identifying columns. `db/004_weekly_counts.sql` uses a non-identifying `_placeholder` so Postgres can create the table; drop it when real columns land. No rows.

---

## Do not collect

No columns for:

- DMs
- following or follower graphs
- `follows_count`
- unfollowers
- emails
- industry / category
- bio, website, rates, “contact for collab,” geo, email (not SQL columns. Pitchkit-owned `intro` and `past_brands` live on the KV Graph snapshot / kit payload — not Instagram `biography`, not Hyperdrive columns this cut.)
- location beyond the public profile
- Stories (unless we add them to kit consent later)
- other people’s accounts
- scrape-derived panels
- `profile_snapshots` or a second database

---

## Files (not SQL)

| What | Where |
|---|---|
| Profile photo | R2, key on `users.avatar_r2_key` |
| Post image or video poster | R2, key on `media.r2_key` (carousel: first frame; video: poster only) |
| Prefix on disconnect | R2 `{user_id}/` — none written yet (`r2_key` holds Instagram CDN URLs); purge lands with R2 copies |
| Bucket | `pitchkit-media` (planned name) |

---

## Disconnect Instagram (keep the account)

`POST /auth/instagram/disconnect` (same-origin POST only; GET → `/settings`; cross-site → 403; `Accept: application/json` → `{ ok, location }`, else 303) is **not** a delete (`persistOwnerDisconnect` in `lib/graph-store.ts`):

- SQL when Hyperdrive owns the user: `users.disconnected_at = now`, `token_encrypted` / `refresh_encrypted` / `token_expires_at` null; `connections` (instagram) `status = 'disconnected'`, `token_encrypted` / `token_expires_at` / `token_refreshed_at` null.
- KV `graph:id:<userId>` snapshot: stamped the same way whenever it exists (a SQL-owned user can still hold the pre-migration KV copy with a token). `graph:handle:` / `graph:ig:` pointers stay.
- Kept: `media`, `account_daily`, `account_monthly`, `account_audience`, `kit_profile`, `rate_cards`, `pitches`, `pitch_views`, `hidden:`, `graph:payload:`, the email account and every session record.
- Polling stops: the hourly cron batch requires `u.disconnected_at IS NULL`, `c.status <> 'disconnected'` and a token; the Insights-load poll gets no token (`resolveAccessToken` returns null for a disconnected user, operator `IG_USER_TOKEN` included).
- `/k/[handle]` and `/k/[handle]/[slug]` 404 (`assemblePublicKit` returns null). The session stays; it no longer resolves as a kit owner, so an email account lands on the Connect screen (returning variant, `/signin?disconnected=1` shows the success Notice once).
- Handle stays reserved: `listHandles` (`SELECT_HANDLES_SQL`) includes disconnected rows, so the URL is still theirs on reconnect and `users.handle` UNIQUE never collides.
- Reconnect: OAuth finds the row by Instagram user id (`readGraphSnapshotByIgUserId`) → same `users.id`, frozen handle (WHA-313 rules), `disconnected_at` cleared, new token, history resumes and the kit is back.
- A different Instagram account never inherits. Instagram-login path (no email) → new `users` row, handle `-2` if the username matches the reserved one. Email account → Switch Instagram (below).
- No Meta revoke call: Instagram API with Instagram Login documents no permission-revoke endpoint (only `oauth/authorize`, `oauth/access_token`, `access_token`, `refresh_access_token`), so the confirm tells the creator to remove Pitchkit in Instagram › Settings › Website permissions › Apps and websites.
- No migration: every column already exists (db/001, db/007).

## Switch Instagram (keep the account)

After Disconnect Instagram an email account may connect a **different** Instagram account (`resolveConnectTarget` → `switchInstagram` in `lib/graph-store.ts`, then the normal OAuth persist). It is a switch, not a second kit: no switcher, no list of past accounts, no multi-kit UI.

**Who owns what.** Before db/020 every creator table hangs off `users.id`, and one `users` row is both the email account and its one Instagram. The switch splits that row's columns by owner and keeps the current keys:

| Owner | Data |
|---|---|
| Email account (stays on the account row, `users.id` unchanged, sessions stay valid) | `id`, `email`, `auth_user_id`, `plan`, `stripe_customer_id`, `consent_index`, `disclosure_version`, `created_at`; KV `session:` / `session-index:` |
| Instagram account's kit (moves with it) | `users` `ig_user_id`, `handle`, `name`, `avatar_r2_key`, `followers`, `media_count`, tokens, `connected_at`, `disconnected_at`, `ig_account_type`, `contact_email`, `token_status`, `last_snapshot_at`, `history_started_at` (`KIT_COLUMNS` in `lib/sql-store.ts`); every `CREATOR_TABLES` row (`media`, `account_daily`, `account_monthly`, `account_audience`, `kit_profile`, `rate_cards`, `pitches`, `pitch_views`, `connections`); KV `graph:id:`, `graph:handle:`, `graph:ig:`, `graph:payload:`, `hidden:` |

Everything a brand sees on a kit or a pitch link (intro, past brands, theme, topics, city, reply note, contact email, rates, pitches) belongs to that Instagram's kit, so a new Instagram never reads the old one's.

**Contact email offer.** `users.email` (sign-in, account-owned) is never copied into `contact_email` (kit-owned, public) on its own. When the kit has no contact email and the account has a sign-in email, the owner PitchKit banner offers it (`contactEmailOffer` in `lib/kit-profile.ts`); it is written only when the owner presses **Use {email}**, through the normal `POST /api/kit/profile` save (same-origin, session, same email check). Because `contact_email` moves with the Instagram kit, a switch to a new Instagram starts with no contact email and the offer appears again for the new kit; that is intended. Legacy Instagram-only sessions have no sign-in email and keep the plain Add your email banner.

**Park.** Only when the account's current Instagram is disconnected: one SQL transaction inserts a new `users` row with `parked_by = <account id>`, copies `KIT_COLUMNS` to it, clears them on the account row, moves `ig_user_id` + `handle`, and repoints every `CREATOR_TABLES` row (`SqlStore.switchInstagram`). KV keys move the same way (snapshot `user.id` / `parked_by` / media `user_id`, pointers, payload, hidden overlay) and the parked id is added to `graph:parked:<accountId>`. The parked kit keeps its history, keeps its handle reserved (`/k/<old>` stays the missing-kit page; pitch links 404 too), has no token, and is never polled (disconnected + `connections.status = 'disconnected'`). A KV-only parked snapshot is not lazily moved to SQL (the upsert does not write `parked_by`).

**New Instagram.** Lands on the account row with empty history, its own handle (`-2` on collision with any stored handle, parked ones included), its own `connections` row, and an empty kit profile, rates and pitches.

**Restore.** Reconnecting a parked Instagram (after disconnecting the current one) parks the current kit and moves the parked one back onto the account row in the same transaction, then deletes the parked row: frozen handle, history, kit profile, rates, pitches and hidden posts come back and the kit republishes.

**Refused (each reason its own code and copy, `connectRefusalCopy` / `settingsRefusalCopy`; the redirect carries only the refused Instagram's own sanitised `&handle=`).** `oauth_account_connected` (lands on `/settings`): a different Instagram while one is still connected (one kit at a time; `SqlStore.switchInstagram` also refuses inside the transaction). `oauth_account_taken`: an Instagram whose kit is on another email account, or parked by another email account. A failed legacy adopt is `persist`. Old `oauth_account` links keep `OAUTH_ACCOUNT_FAIL`. A pre-M1 Instagram-login row is only adopted by an account with no Instagram of its own; an account whose own Instagram is disconnected **claims** it instead (park ours, move that no-login row's kit onto the account in the same transaction, delete the row — `claimUserId`; `SELECT … WHERE auth_user_id IS NULL AND parked_by IS NULL FOR UPDATE`). This also clears a leftover seed-id row (`DEMO_USER_ID`, handle `demo`) that an early live connect wrote, including one deleted from SQL whose KV `graph:id:` + `graph:ig:` keys remain (the KV fallback finds it). Every refusal logs `pitchkit.connect_refused` with `{ reason, account_id, ig_user_id }` (`still_connected` → `oauth_account_connected`; `parked_by_other_account`, `owned_by_other_account`, `legacy_while_connected`, `parked_needs_email_account` → `oauth_account_taken`; `legacy_session_mismatch` → `oauth_account_connected`; `legacy_adopt_failed` → `persist`; a failed switch logs `switch_failed` before `persist`). Sessions minted for the old handle follow the account to its new kit (`resolveSession`).

**Delete account** erases every kit of the account: `eraseCreatorData` adds each `users.parked_by` row and each `graph:parked:` id to the erase set (parked rows first; the FK cascade is a backstop) and deletes `graph:parked:<accountId>`. Meta's data deletion callback for a parked Instagram erases that parked kit only.

**Migration:** `db/020_users_parked_by.sql` (nullable `parked_by uuid REFERENCES users (id) ON DELETE CASCADE` + partial index). Safe to apply before the code: nothing reads or writes it until then. Code that ships before it still works except the switch itself, which fails closed (`/signin?error=persist`, nothing moved — the transaction rolls back); `listParkedUserIds` answers `[]`.

## Delete account

**Instagram IDs.** `users.ig_user_id` is the professional-account ID (`/me` `user_id`); `users.ig_app_scoped_id` (db/023, nullable, UNIQUE) is the app-scoped ID (`/me` `id`), the ID Meta's callbacks may send. Written at connect and on every Insights-load poll (`mapMeToUser`), and backfilled by the hourly cron for creators who have the column empty (one `/me` call). Its own tolerant UPDATE (`setIgAppScopedId`): before db/023 the statement fails alone and nothing else does. KV twin, always written: `graph:igapp:<appScopedId>` → `ig_user_id` and `graph:igapp-of:<igUserId>` → app-scoped ID (lookups and erase work before db/023 through these). Lookups for Meta callbacks match either ID (`readGraphSnapshotByAnyIgId`). Switch Instagram does not move the column (not a kit column); the KV alias still maps a parked kit's app-scoped ID to its own `ig_user_id`.

`POST /auth/disconnect` (`confirm=delete`; Delete account) is a real data delete (`lib/creator-erase.ts`): SQL `users` + `media` rows when Hyperdrive owns the user, and every KV key for the creator (`graph:id:`, `graph:handle:`, `graph:ig:`, `graph:payload:`, `hidden:`, all `session:` records via `session-index:<userId>`). That covers profile, tokens, posts + metrics, Insights (`reach_series`), audience breakdowns, intro, past brands, theme, and hidden-post settings. Idempotent; reconnecting starts from an empty kit. Both cookies clear and `/k/[handle]` 404s immediately. Meta's data deletion callback `POST /api/meta/data-deletion` runs the same erase for the `signed_request` `user_id` (matched on `ig_user_id` or `ig_app_scoped_id`) after HMAC-SHA256 verification with `IG_APP_SECRET` or, when set, `META_APP_SECRET` (neither → 503), and stores only `deletion:<code>` → `{ status, requested_at }` for `/data-deletion/status?code=`.

`weekly_counts` rows stay only if they cannot identify anyone.

Sign out does not write `disconnected_at`.

---

## Kit payload (not SQL)

`reach_series` is assembled onto the kit payload from the Insights poll (`user insights` `reach` `time_series` — account day buckets, stories + ads). Shape: `{ day: string /* YYYY-MM-DD UTC */, reach: number | null }[]`. Insights missing → omit the field (graph-unavailable). Empty or all-zero with Insights → `[]` and the insufficient-reach empty band. Do not zero-fill 30 days just to paint. Partial calendar holes in a plottable window become `null` for Chart.Cartesian `noData` hatch (`0` is plotted). **Not a SQL table for v1.** Do not invent `weekly_counts` columns for this. Audience mixes from `follower_demographics` are the same payload (no extra Graph columns). Empty / 0 rows (typical under ~100 followers) keep the owner Audience Card with State — insufficient audience data (`No audience data yet`). Never EXAMPLE percents. Never `audience ?? SEED_AUDIENCE` on live Insights. Never omit the Audience band.

Owner demo seed (`loadOwnerKit`) includes ~30 labeled example points and never uses operator `IG_USER_TOKEN` or a Graph snapshot for media (handle stays `demo`). A live OAuth token polls Graph and persists users/media (SQL when Hyperdrive is bound; else KV `graph:` keys). `reach_series` + audience + `reach_follow_type` (`{ follower, non_follower, since, until }`: Insights account reach, `breakdown=follow_type`, last 28 days; the kit sentence's "N% of them don't follow yet") stay payload extras (`graph:payload:` when SQL owns the rows) — not a SQL table. **Intro + past brands + theme** are the same payload family: `intro: string | null` (Pitchkit-owned; soft 160 / hard 280), `past_brands: { id: string; name: string; logo_key?: string | null; result_label?: string | null }[]` (max 8; array order; unknown `logo_key` → letter Avatar; empty `result_label` omitted; strip `result_label` over 24), and `theme: "paper" | "studio" | "report"` (default `paper`; older `light` / `soft` read as paper, `dark` as studio). Hyperdrive stays parked — no SQL columns / no Hyperdrive rebind. `isSnapshot` stays tolerant of older blobs missing those keys. Graph poll / OAuth rewrite preserves them. Public `/k/demo` (`loadPublicKit`) stays seed media and omits `reach_series` (insufficient-reach empty well); seed ships frozen intro/brands and `theme: paper` until a demo snapshot overrides. Live public kits receive `reach_series` + audience from the Graph snapshot so the shareable Pattern can paint compact 30-day reach and top 3 countries. Live empty lists omit those blocks. Frontend: one WMDS Chart on `/insights` from `owner.reach_series` (full-height); public `/k/[handle]` paints the compact Reach Card (empty well when the series cannot be plotted — never omit, never zeros). No period-over-period KPI deltas in the payload — do not invent Stat `trend`s.

## Hide from kit (WHA-312)

Stamped contract. Not a Graph column.

| | |
|---|---|
| Hide | `hideFromKit(mediaId)` → `POST /api/media/hide` body `{ mediaId }` |
| Restore | `restoreToKit(mediaId)` → `POST /api/media/restore` body `{ mediaId }` |
| Success 200 | `{ mediaId, hiddenFromKitAt }` — ISO string when hidden, `null` when visible |
| Failures | `401 unauthenticated`, `400 invalid_body`, `404 not_found`, `403 forbidden`, `500 persist_failed` |
| Idempotent | hide-already-hidden keeps the first timestamp; restore-already-visible returns `null` |
| Schema | `media.hidden_from_kit_at` |
| Public kit | filter `hidden_from_kit_at != null` **before** `selectSixPosts` |
| Owner Insights | keep the row (`hidden_from_kit_at` set). FE partitions: **"N shown"** + rank = `null` only; Recent proof is read-only (no Manage kebab). Hide/restore MoreMenu lives on the PitchKit tab. Hide, restore, and Share kit toasts pass title + description. `npm test` fail-closes this partition. |

**Seed path:** until Hyperdrive, seed SoT is KV `HIDDEN_KIT` (`hidden:<userId>` → JSON `Record<mediaId, ISO>`). httpOnly `pitchkit_hidden` (`{ userId, hidden }`) is the owner reload mirror. Public `/k/[handle]` reads KV for the kit owner, not the visitor cookie. **Hyperdrive path:** write `media.hidden_from_kit_at` on the SQL row. Binding detection is explicit (`lib/hyperdrive.ts`); missing / empty connection strings stay on KV. FE calls the routes only — no localStorage. Do not invent Graph columns.

## Optional kit URL update (WHA-313)

Stamped product lock. Same `users.handle` column — no new Graph field.

| | |
|---|---|
| Default | frozen at first successful connect; IG rename does not move `/k/[handle]` |
| Offer | on reconnect only, if Instagram username ≠ `users.handle`: **Update kit URL to @{new}** |
| Warning | old `/k/…` links will 404 / stop working |
| Keep | default choice; **no redirect** from the old path |
| Collision | `-2` suffix if the new slug is taken |
| Slug | preserve `.` and `_` from the IG username; do not hyphenate periods |
| Stub | no-op until live OAuth; seed `demo` stays frozen |

## Graph hygiene (not extra columns)

On poll: if Instagram no longer returns a post, delete that `media` row and its R2 object. Token revoke does not delete the kit; owner reconnects. Reconnect may offer WHA-313 handle update when the Instagram username differs.

## TikTok

Do not build. No tables in this file until we persist Display API data.
