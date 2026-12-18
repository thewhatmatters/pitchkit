# Places: location as pick-from-list data

**Docs:** [README](../README.md) · [AGENTS](../AGENTS.md) · [DATA](../DATA.md) · [Attribution](./ATTRIBUTION.md) · [QA](./QA.md)

Creators pick country, state / province / region and city from lists (design spec 2026-12-17, location fields) instead of typing a city. This page is the data side: tables, search, the import, the one-off mapping of old free-text cities, and the production steps that wait on Randy's yes.

## Pieces

| Piece | Where |
|---|---|
| Tables | `db/021_places.sql` (`place_countries`, `place_admin1`, `place_cities`, `place_city_names`), `db/022_kit_profile_place.sql` (`kit_profile.place_*`). Columns: [DATA.md](../DATA.md#places-location-pick-from-list-db021022) |
| Search spelling | `lib/places-normalize.ts` (`normalizePlaceSearch`: accents out, lower case, punctuation folded; same function at import and at query time) |
| Parsers | `lib/geonames.ts` |
| Search SQL + validation | `lib/places-search.ts` |
| Routes | `GET /api/places/countries`, `GET /api/places/admin1?country=US`, `GET /api/places/cities?country=US&admin1=US.TX&q=aus&limit=10` (`lib/places-route.ts`) |
| Kit line, field words, country keywords | `lib/places-label.ts` |
| Import | `scripts/places-import.mts` |
| Old free-text mapping | `lib/places-map.ts`, `scripts/places-map-cities.mts` |
| Tests | `lib/places-*.test.ts`, `lib/geonames.test.ts` (real Postgres in memory via PGlite, a dev dependency; nothing of it reaches the Worker) |

## Search

- Owner session only (401 otherwise); read-only (no statement writes, tested).
- Cities: `country` required, `admin1` optional and must sit in that country, `q` at least 2 letters after normalizing (60 max), `limit` 1–50 (default 10). Answer: `{ cities: [{ geoname_id, name, country_code, country_name, admin1_id, admin1_name, population, latitude, longitude }], total }`.
- Matches the start of any word of a city's name or its Latin alternate names, ignoring accents and case ("montreal" → Montréal, "munchen" → Munich, "york" → York, then New York City).
- Order: own name equal to the query, own name starts with it, alternate equal, alternate starts with it, a later word of the own name, of an alternate; then population, largest first.
- Countries: `{ countries: [{ code, name, keywords }] }` (keywords: USA, UK, Holland, UAE …). Admin1: `{ admin1: [{ id, name }], field: { label, placeholder } }`; an empty list means hide the field (Singapore).
- Rate: Workers Rate Limiting binding `PLACES_RATE_LIMIT`, 120 a minute per account (`wrangler.jsonc`); no KV counters. A limiter error lets the request through (the session gate still holds).
- Cache: `private, max-age` (cities 1 h, lists 24 h) and the Worker cache keyed by the normalized query; Hyperdrive caches the reads too.
- Before db/021 is applied or loaded: 503 `places_unavailable` (nothing calls these routes until the location UI ships).

## Numbers (local, 2026-12-17 dump)

| | cities15000 (chosen) | cities1000 |
|---|---|---|
| Cities | 34,273 | 172,369 |
| Search spellings | 197,365 | 598,324 |
| Countries / admin1 | 252 / 3,871 | 252 / 3,871 |
| Database size (tables + indexes) | ~27 MB | ~81 MB |
| Import (local) | ~2.3 s | ~7.6 s |
| Search, whole country (PGlite) | ~16 ms | ~46 ms |
| Search, inside a state (PGlite) | ~1.5 ms | ~3 ms |

Real Postgres 18 locally (`embedded-postgres`, cities15000): ~7 ms for a whole country ("spring" in US), ~0.6 ms inside a state; the country and admin1 lists under 1 ms. Supabase plus Hyperdrive adds a network round trip (cached reads skip it). The Worker bundle grows by ~8 KiB gzip (routes, search and editor code; no place data in the bundle).

## Production steps (need Randy's yes; none has run)

Workers previews share production's database and KV: never run any of this from a preview, and the routes never write. Each script refuses a non-local host unless `--confirm-remote=<that host>` is passed.

`DIRECT_URI` = the Supabase **direct** connection string (port 5432), from the Supabase dashboard. Run from a laptop.

1. **Tables and columns** (additive: new tables, nullable columns; safe before or after the deploy):

   ```sh
   DATABASE_URL="$DIRECT_URI" npm run db:apply -- 021_places.sql 022_kit_profile_place.sql
   ```

2. **Load GeoNames** (dry run first; expect the counts below, give or take the day's dump):

   ```sh
   mkdir -p /tmp/geonames && cd /tmp/geonames
   curl -sSfO https://download.geonames.org/export/dump/countryInfo.txt
   curl -sSfO https://download.geonames.org/export/dump/admin1CodesASCII.txt
   curl -sSfO https://download.geonames.org/export/dump/cities15000.zip && unzip -o cities15000.zip
   cd -
   DATABASE_URL="$DIRECT_URI" npx tsx scripts/places-import.mts --dir /tmp/geonames
   DATABASE_URL="$DIRECT_URI" npx tsx scripts/places-import.mts --dir /tmp/geonames --apply --confirm-remote=<host from the refusal line>
   ```

   Expected: 252 countries, 3,871 admin1, 34,273 cities (22 skipped), 197,365 search spellings; ~27 MB. A re-run changes 0 rows and retires 0 cities.

3. **Map old free-text cities** (dry run, Randy reads the report, then apply):

   ```sh
   DATABASE_URL="$DIRECT_URI" npx tsx scripts/places-map-cities.mts --report /tmp/places-map.json
   DATABASE_URL="$DIRECT_URI" npx tsx scripts/places-map-cities.mts --apply --confirm-remote=<host>
   ```

   Exact matches only: "Austin, Texas" / "Austin, TX" → Austin, Texas; "London" alone is ambiguous (England, Ontario) and stays for a manual fix or the creator's own pick. The free text is never changed or dropped. The report prints the city text per row (creator data): keep it off shared channels.

Refresh later: repeat step 2 with a newer dump. Cities that left the dump are retired, never deleted.

## Editor (Edit profile → Location)

`components/kit/location-fields.tsx` in `EditProfileDialog` (`components/kit/kit-dialogs.tsx`), in place of the City input: a `fieldset` "Location", help line, then Country, State / Province / Region (hidden when the country has none), City, each the WMDS `Combobox` (0.6.0).

- **Country:** the list from `/api/places/countries` (loaded once per page), WMDS default filter plus `keywords` (USA, UK, Holland, UAE …), `clearable` ("Clear country"), `valueLabel` for the saved pick, `disabledReason` while the list loads.
- **State / Province / Region:** that country's list (once per country); label and placeholder follow the country; `disabledReason` "Choose a country first"; `clearable` ("Clear state" / "Clear province" / "Clear region"); hidden when the country has none (Singapore).
- **City:** WMDS **Pattern — city search** (`filter={false}`): typed text → `GET /api/places/cities` (200 ms debounce, 2+ letters, `minQueryLength={2}` keeps the list closed below that, inside the chosen country and state); `loading` from the keystroke ("Searching…" past 300 ms); `errorText` "Couldn’t search cities. Try again."; `emptyText` "No city in Texas matches “Bartonvile”" + `emptyDescription` "Check the spelling, or pick the nearest larger city."; rows carry the state as `description` with `descriptionPlacement="end"`; `totalResults` + `moreText` "Showing 50 of 67. Keep typing to narrow it down."; polite count `resultsText` "50 cities, 67 in all"; `clearable` "Clear city"; `valueLabel` for the saved city; `disabledReason` "Choose a country first".
- Picking a city with State empty fills State. Changing Country clears State and City; changing State clears City. Leaving a field with text that was not picked puts back the last pick; an ambiguous typed name is no longer picked on its own (WMDS 0.6.0).

Save: with the dialog's Save, only when the location changed. The patch sends ids (`details.place`), the route resolves them against the place tables (`lib/places-resolve.ts`, read-only) and stores ids + names + kit line; picking or clearing also clears the old free-text `city`, so clearing all three hides the line. An unchanged location never touches the `place_*` columns. Before db/022: saves without a place still work, a save with a place fails (`UPDATE_KIT_PLACE_SQL` is its own statement), reads return no place (`to_jsonb(kp) ->> 'place_*'`).

Kit line: `kitLocationLine` — the picked place's label, else the old free text ("You had “Austin, TX”. Pick it from the lists to keep it." shows in the editor until a pick).

Screenshots: `artifacts/location/<state>-<engine>-<width>.png` (Chromium and WebKit, 1440 and 390, local Postgres, demo session), plus `app-insights-*` and `app-alertdialog-*` after the WMDS 0.6.0 bump.

### Before the migrations (Workers preview today)

The preview shares production's database, which has no place tables yet. What a tester sees:

- Edit profile opens; Location shows its legend and help; **Country** shows the error "Couldn’t load the list. Close and open Edit profile to try again." (the routes answer 503 `places_unavailable`); State and City stay disabled with "Choose a country first". A creator with an old free-text city also sees "You had “…”. Pick it from the lists to keep it."
- Saving any other field (About you, Topics, Contact email, Reply note) works and the toast says "Profile saved"; the kit keeps showing the old free-text city.
- No request writes the place tables or the `place_*` columns (the columns don't exist; an unchanged location never sends `place`).

### Local QA with the data loaded

1. A local Postgres: any Postgres 14+ on your machine, or `npx embedded-postgres`-style binaries (this branch was checked with `embedded-postgres` 18 in a scratch folder: `initdb -D <dir> -U postgres --auth=trust`, `pg_ctl -D <dir> -o "-p 54330" start`).
2. `DATABASE_URL=postgres://postgres@127.0.0.1:54330/postgres npm run db:apply`
3. Download GeoNames (step 2 under Production steps, into `/tmp/geonames`), then `DATABASE_URL=… npx tsx scripts/places-import.mts --dir /tmp/geonames --apply` (local host, no `--confirm-remote`).
4. `HYPERDRIVE_LOCAL_CONNECTION_STRING=postgres://postgres@127.0.0.1:54330/postgres npm run dev`; sign in with **Continue with Instagram** (demo), `/insights?view=edit` → **Profile**.
5. To see "Searching…": start dev with `PITCHKIT_DEV_PLACES_DELAY_MS=1200` (development only; ignored in any build).
6. Rows: QA.md PK-12.

PGlite (`@electric-sql/pglite`) runs the unit tests; its socket server is not enough for `next dev` (it stops answering after a few hundred short-lived connections), so use a real Postgres for the browser.

### Waiting on WMDS (sent to WMDS 2026-12-18; merge held until a patch release is pinned)

| Gap | What happens on 0.6.0 | Wanted |
|---|---|---|
| Stale Enter pick | Type "spring", results show, type "x": while the new search loads, row 0 of the old results stays active (`aria-activedescendant`) and Enter picks it ("Spring") | With `filter={false}` + `loading`, a text change clears the active row until `options` change; Enter does nothing while loading with no active row |
| `aria-busy` | Nothing carries `aria-busy` while `loading` | `aria-busy="true"` on the listbox (and the loading/empty container) while `loading` |
| List opens downward only | Near the bottom of the dialog the list has little room (off-screen in WebKit at 390 before the app fix) | Open upward when there is more room above |

App-side, not a Combobox patch: a location field focused in the lower 45% of the screen scrolls itself as high in the dialog body as it will go (`raiseField`), so the list has room on desktop and on phones (`05-city-results-*`, `11-phone-city-list-*`).

Accepted as they are (Product Designer, 2026-12-18): 240px list height, 40px desktop rows / 44px on touch, the WMDS active-row fill, the clear button not a tab stop, previous results kept while a search loads.

### Product Designer's conditions (checked in Chromium and WebKit, `artifacts/location/conditions.mjs`)

1. Each clear button is in the accessibility tree with its own name (Clear country / Clear state / Clear city): holds.
2. Deleting all the text and leaving clears the value and the fields below: holds (`lib/location-value.ts`, `lib/location-value.test.ts`, and the browser script).
3. Enter cannot pick from old results after the text changed: WMDS gap (above).
4. `aria-busy` while loading: WMDS gap (above).

## Not covered yet

- KV-only creators (no `kit_profile` row): their free text moves to SQL on first read and is not in the one-off mapping.
- GeoNames credit shown to people ([ATTRIBUTION.md](./ATTRIBUTION.md)).
- Previews share production: once db/021 + 022 are applied there, a location saved from a Workers preview writes `kit_profile.place_*` like any other profile save from a preview does today.
