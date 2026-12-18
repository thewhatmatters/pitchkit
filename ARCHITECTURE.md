# Pitchkit architecture

**Docs:** [README](./README.md) · [plan](./PLAN.md) · [architecture](./ARCHITECTURE.md) · [data](./DATA.md) · [glossary](./GLOSSARY.md) · [AGENTS](./AGENTS.md)

Living picture of v1. Product: [PLAN.md](./PLAN.md). Columns: [DATA.md](./DATA.md).

The Phase 0 diagram is **mostly right**: Next.js on Cloudflare Workers, Instagram Login + Graph, Supabase Postgres through Hyperdrive, photos in R2, public kit at `/k/[handle]`, never put image bytes in SQL.

Two fixes so we do not build the wrong thing:

1. **`pitchkit.app` is one Worker**, not a second app. `/`, `/insights`, `/privacy`, `/delete`, `/data-deletion`, `/data-deletion/status`, `/api/meta/data-deletion`, and `/k/[handle]` are routes on that Worker. The kit URL does not talk to Postgres by itself.
2. **The public kit needs photos.** Postgres has rows and R2 keys. The browser loads images from **public R2** (or a Worker URL in front of R2). A diagram that only arrows the kit at Postgres is incomplete. The kit **does not** call Instagram.

Custom domain: both URLs, same kit — `pitchkit.app/k/[handle]` stays free; `their.domain` `/` is the same public page, no redirect. Insights stays on pitchkit.app. Product lock: [LIGHTS-ON.md](./LIGHTS-ON.md). Diagram: [WHA-302](https://linear.app/whatmatters/issue/WHA-302). Do not duplicate Backend’s diagram here. Cloudflare for SaaS is **already ON** the `pitchkit.app` zone (zero custom hostnames, fallback origin empty). Painting hostnames is still later. Apex extra — skip at the $9 rec; subdomain CNAME first.

---

## Picture

```mermaid
flowchart TB
  C[Creator]
  B[Brand]
  W[Next.js on Cloudflare Workers]
  IG[Instagram Login + Graph]
  PG[(Supabase Postgres via Hyperdrive)]
  R2[(R2 — public kit images)]

  C -->|cookie after OAuth| W
  B -->|GET /k/handle| W
  W <-->|OAuth and poll — owner paths only| IG
  W -->|users and media rows| PG
  W -->|image bytes| R2
  W -->|read rows| PG
  W -->|public image URLs| R2
```

```text
Creator → Workers (OpenNext)
            → Instagram Login + Graph   (connect, refresh, Insights poll)
            → Supabase via Hyperdrive    = rows
            → R2                         = photos (public read)
         → /insights                     (owner, cookie; Pattern — creator Insights shell + Graph layout)
         → /k/[handle]                   (anyone; Postgres + R2; no Graph)
         → /kit-preview                  (owner, cookie; the Kit page's phone / desktop frame: the owner's
                                          own /k/ page through the same loader + component; noindex,
                                          private no-store, frame-ancestors 'self'; 404 otherwise; 1024+
                                          it scrolls in its own [data-kit-scroller] with WMDS scroll-fade-y)

Brand  → /k/[handle] → same Worker → rows + public photos
Link unfurl → /k/[handle]/og.png → same Worker → next/og share card (resvg wasm, ~0.8 MB gzip of the bundle)
```

**Postgres = index cards. R2 = photos. Never store image bytes in SQL.**

---

## Stack (locked)

Same table as [PLAN.md](./PLAN.md#stack-locked). Short version:

- **UI:** `@thewhatmatters/wmds` pattern-first + `styles.css`. App owns layout Tailwind only. No shadcn. No Storybook here (copy from WMDS Storybook).
- **Charts:** stack table still says CSS; Randy overwrote that with Nivo in WMDS. Chart ships in WMDS first. Do not implement Nivo here.
- **App:** Next.js App Router, TypeScript, Tailwind v4, official OpenNext on Workers. `npm run build` dedupes Turbopack's identical server chunks after `next build` (`scripts/dedupe-server-chunks.mjs`) so the Worker fits the free plan's 3 MB gzip (2,365 KiB at the time; `artifacts/worker-size/README.md`).
- **Icons:** Lucide through WMDS props. **Motion:** `motion` peer when WMDS needs it.
- **Install WMDS:** `"@thewhatmatters/wmds": "0.6.3"` from the npm registry (the published package under its own name, exact pin; 0.6.3 adds the Chart reference series used by Compare to previous period; 0.6.0–0.6.1 were an npm alias, before 0.6.0 a GitHub SHA pin). CI cannot use `../wmds`. Local `../wmds` still works; `prepare` builds `dist/`. `@visx/visx` is the Chart peer. Cookie-gated Insights copies Pattern — creator Insights Show code (`examples-pitchkit--creator-insights`: `CREATOR_INSIGHTS_PAGE_CLASS` + hug `SegmentedControl` in a three-column PitchKit / control / Avatar header; PitchKit segment is Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`; Coming soon retired; **Your Pitchkit** header; selected-post MoreMenu in `Card.Header` `end`, which stays trailing via `ml-auto`)). Public `/k/[handle]` copies Pattern — shareable PitchKit (`examples-pitchkit--shareable-pitch-kit`) plus State — shareable insufficient reach (`examples-pitchkit--shareable-insufficient-reach`) plus Pattern — creator identity (public) (`examples-pitchkit--creator-identity-public`) for the nameplate; unsigned visitors see a Make your own kit link to `/signin` (`showCreateBand`). Owner PitchKit tab mounts that same shareable composition under **Your Pitchkit** (theme picker chrome off; stored `theme` default light). Account settings copies Pattern — account settings (owner) (`examples-pitchkit--account-settings-owner`); header Avatar `md` opens a structured Dropdown. Legal pages keep `AppFrame`; the landing is the sample-kit `SignInLayout` (`components/sign-in-layout.tsx`) `OWNER_GRID_CLASS` with Tailwind `[--grid-max:1140px] [--grid-column-gap:8px] [--grid-gutter:8px]`. `GridOverlay` is Storybook-only. One root `Toaster`. Product toasts pass title + description. Insights body consumes Examples/PitchKit creator Insights (`PageHeader`, `Stat` + Engagement rate info `Tooltip`, `Chart.Cartesian`, `Chart.RankedBars`, `Tab.Group`). Hide/restore `MoreMenu` + `AlertDialog` + `toast` live on the PitchKit tab. `npm test` fail-closes Pattern shell + owner gap tokens, identity nameplate / Settings card, owner proof `hidden_from_kit_at == null` partition, and Hide-from-kit `AlertDialog` dialog role. Owner shell C (2026-12-13): `/insights` composes WMDS `AppShell` with a content `rail` (kit rail) and `railStrip` (`StickyHeader` kit strip); tabs from `lib/shell-tabs.ts`; Insights range + week table from `lib/week-rows.ts` (account_daily + media); Account / Edit kit are shell views; `/settings` redirects to Account. No NavRail. Do not invent a Pitchkit Grid atom.
- **Charts:** WMDS `Chart` (visx peer). One 30-day account-reach area on `/insights` from `owner.reach_series` only. Insights + unusable series → State — insufficient reach data empty band (keep the Card; muted **Badge** “No data” → **No reach data yet**, title↔subtext `gap-2`). Partial calendar holes in a plottable window use Chart.Cartesian `noData` hatch (`null` / omitted days; `0` is plotted) — wire the Show-code `noData` label through `ComponentProps` so OpenNext typecheck does not depend on cached `ChartCartesianProps` including that key; do not invent hatch UI. Graph-unavailable → omit the optional region. First connect / `?grid=pulling` is Pattern — creator Insights (loading). Retrieving after chrome is up is Header + `Chart.Loading`. Daily reach plus a constant Typical reach reference from the existing `typicalReach` median + `Chart.Legend` (Pattern ReachCard). No Stat `trend` deltas. Audience uses `Chart.RankedBars`; empty mixes keep the Audience Card with State — insufficient audience data (muted **Badge** “No data” → `No audience data yet`, title↔subtext `gap-2`). Both empties can show at once. Never EXAMPLE percents. Never zero-fill. Live public kits receive `reach_series` + audience for the compact shareable Reach Card and top 3 countries; `/k/demo` still omits the series (insufficient empty well). No Nivo in Pitchkit `package.json`.
- **Seed:** In-repo rows match [DATA.md](./DATA.md). `TOKEN_KEY` not required (seed tokens are null). Disconnect is a real delete (`eraseCreatorData`): SQL rows when Hyperdrive owns the user plus every KV key for the creator. No R2 objects are written yet. Public `/k/demo` has no Insights (`reach_series` omitted) and stays the shared seed (no snapshot → persist is a no-op). Owner Insights seed includes example `reach_series` when no token (not a SQL table). Never operator `IG_USER_TOKEN` for seed `demo`. Live OAuth token replaces that with a Graph poll.

---

## What each box does

| Piece | Role |
|---|---|
| Workers / OpenNext | All HTML and APIs. Sets the httpOnly session cookie (`pitchkit_session` = random opaque token; server-side record at KV `session:<sha256(token)>`, never the handle or an Instagram token). Encrypts tokens with `TOKEN_KEY` before SQL (or KV snapshot until Hyperdrive). Postgres client is `postgres` (postgres.js) on `env.HYPERDRIVE.connectionString` — fresh client per request, parameterized `$1` queries, no ORM (`lib/postgres.ts`). OpenNext typecheck asserts those rows through `unknown` (`asQueryRows`) because postgres.js `Row & Iterable<Row>` does not overlap a caller `T extends SqlQueryRow`. `/auth/instagram` is Instagram Business Login when app secrets exist; otherwise stub `pitchkit_session` for seed `demo`. When live secrets exist, leftover seed `demo` is not a signed-in owner (`resolveSession` null). Failed OAuth finish clears that cookie. `writeGraphSnapshot` tries SQL then KV `graph:` (never refuse KV solely because Hyperdrive is bound; thrown SQL returns false and still takes KV); false does not set the cookie (`/signin?error=persist`). After a true write, set `pitchkit_session` to the in-memory handle on a single `Set-Cookie` — do not re-read via `resolveSession`. Live finish never assigns that handle as `demo` when `/me` username is not `demo` (escape a snapshot stuck on `demo`). Distinct landing errors: `oauth_state` / `oauth_exchange` / `oauth_me` / `personal` / `oauth_poll` / `persist`. Cancelled on Instagram's permission page (`error=access_denied` / `error_reason=user_denied`) is not an error: `oauth_cancelled` (`lib/oauth-cancel.ts`, logged `pitchkit.connect_cancelled` at info) → `/signin?error=oauth_cancelled` (Connect dialog, either variant: neutral info Notice `CONNECT_CANCELLED_NOTE` in the carousel slot, `role=status`, focus stays on Connect, wins over the disconnected Notice, `error` dropped from the URL), or `/settings?error=oauth_cancelled` for a connected kit owner (Reconnect; `RECONNECT_CANCELLED_NOTE` “Reconnect cancelled. Your Instagram is still connected.” at the top of Account settings, words follow the real connected state); sessions are kept. Poll-fail after `/me` persists a minimal snapshot and still logs in. Landing shows the quiet demo-session line only on the stub path. A resolvable session on `GET /` and `GET /signin` redirect to `/insights`. `/auth/sign-out` clears the session and `pitchkit_hidden` (kit stays public). `/auth/disconnect` does that plus a real data delete (`lib/creator-erase.ts`): SQL `users` + `media` rows when Hyperdrive owns the user, and every KV key for the creator (`graph:id:`, `graph:handle:`, `graph:ig:`, `graph:payload:`, `hidden:`, all `session:` records via `session-index:<userId>`). That covers profile, tokens, posts + metrics, Insights (`reach_series`), audience breakdowns, intro, past brands, theme, and hidden-post settings. Idempotent; reconnecting starts from an empty kit; `/k/[handle]` then 404s. `POST /api/meta/data-deletion` verifies Meta's `signed_request` (HMAC-SHA256 with `IG_APP_SECRET` or, when set, `META_APP_SECRET`; neither → 503; creator matched on `ig_user_id` or `ig_app_scoped_id`), runs the same erase, and returns `{ url, confirmation_code }` for `/data-deletion/status?code=`. `POST /api/meta/deauthorize` (same check) runs `persistOwnerDisconnect` for the matched creator: tokens deleted, kit offline, data kept. Hide/restore: `POST /api/media/hide` and `POST /api/media/restore` (`{ mediaId }` → `{ mediaId, hiddenFromKitAt }`). Seed SoT is KV `HIDDEN_KIT` until Hyperdrive; Graph snapshots reuse that binding under `graph:` keys when Hyperdrive is absent. When the binding is present, SQL is preferred SoT for `users` / `media` / `hidden_from_kit_at` (`reach_series` + audience stay `graph:payload:` extras); a failed SQL upsert still writes the KV `graph:` snapshot so OAuth can persist. httpOnly `pitchkit_hidden` is the owner reload mirror so anon `/k/[handle]` sees hides across isolates. FE calls the routes only (no localStorage). Owner Insights partitions `hidden_from_kit_at` so reload **"N shown"** excludes hidden rows; Hidden + Restore chrome stay. Workers Builds non-prod is `npx wrangler versions upload`; `wrangler.jsonc` `build.command` is `npx opennextjs-cloudflare build` so `.open-next/worker.js` exists. |
| Instagram | Login and Graph **only while the creator is connecting or we are polling**. Host `graph.instagram.com`. Pin `GRAPH_API_VERSION` (v25.0). No webhooks in v1. Stub connect does not call Graph. Poll: `GET /me`, one `/media` page, per-media `/insights` (`reach,views,saved,shares`), user `reach` `time_series`, `follower_demographics`. |
| Hyperdrive → Supabase | Live SoT when bound: `users`, `media`, the M1 history tables, `pitches` + `pitch_views` (pitch links: `/k/[handle]/[slug]`, owner `GET/POST /api/pitches` + `POST /api/pitches/archive`, beacon `POST /api/v/[slug]`, owner **Pitches** tab; all off — 404 / 503 / 204 untracked / tab hidden — without Hyperdrive), empty `weekly_counts` (`detections` dropped in `db/014`). Host is **Supabase Postgres**. Bindings: `HYPERDRIVE` / `HYPERDRIVE_PREVIEW` (bound in `wrangler.jsonc`; both use Hyperdrive config `pitchkit`, id `bf225442516d44f599e083b72df886cd`; same id for preview MVP). Origin URI is the Supabase **direct** connection (port 5432), not the transaction pooler (6543). Workers use postgres.js on `env.HYPERDRIVE.connectionString` — not `@supabase/supabase-js`. Detection is explicit (`lib/hyperdrive.ts`) — missing / empty `connectionString` keeps the KV + seed path. Until a request has a non-empty binding `connectionString`, `/k/demo` and `/insights` read `lib/seed.ts` — same types as live. Schema SQL: `db/*.sql` via `npm run db:apply`. |
| Places (GeoNames) | Reference tables `place_*` in the same Supabase database (db/021), loaded from a laptop by `scripts/places-import.mts` (cities15000, CC BY 4.0). Read-only `GET /api/places/countries|admin1|cities` for the location fields: owner session, Workers Rate Limiting binding `PLACES_RATE_LIMIT`, Worker cache. No place data in the Worker bundle, no paid API. [docs/PLACES.md](./docs/PLACES.md). |
| R2 `pitchkit-media` | Bytes. Public read for kit objects. Keys on `avatar_r2_key` / `r2_key`. Prefix `{user_id}/`. |
| `/k/[handle]` | Last stored snapshot. Handle frozen at first connect by default. Optional WHA-313 URL update on reconnect if the Instagram username differs (default = keep; old path 404s, no redirect). If the token is dead, this page still works. |
| Cloudflare | randy@whatmatters.so |
| Support | support@pitchkit.app (`SUPPORT_EMAIL`) |

---

## What is not in this picture (on purpose)

D1, Vercel, shadcn, queues, Browser Run, Workers AI, Storybook in Pitchkit, a second database, TikTok, PDF, signed URLs for kit images, live Graph on the public kit.

---

## Delete

Disconnect Instagram → Worker stamps `disconnected_at` and drops the token (SQL `users` + `connections`, KV snapshot); cron and on-load poll skip, the kit 404s, history stays, same-account reconnect resumes. Delete account (or Meta's data deletion callback) → Worker deletes the creator's Supabase rows and every KV key for them immediately, revokes all sessions, and the public kit 404s. No R2 copies exist yet; purge `{user_id}/` when they do. Anonymous `weekly_counts` may remain.
