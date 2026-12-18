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
- Order (Product Designer, 2026-12-18), population within a tier: 1) the shown name starts with the text (an exact name first); 2) either an alternate name starts with it (München → Munich, Bombay → Mumbai, NYC → New York City) or the shown name has it at a later word (Ottobrunn bei München; New York City for "york", ahead of Warner Robins whose alternate is "York"); 3) only an alternate name has it at a later word (Texas + "san": Laredo, via "Villa de San Augustine de Laredo", comes last).
- Countries: `{ countries: [{ code, name, keywords }] }` (keywords: USA, UK, Holland, UAE …). Admin1: `{ admin1: [{ id, name }], field: { label, placeholder } }`; an empty list means hide the field (Singapore).
- Rate: Workers Rate Limiting binding `PLACES_RATE_LIMIT`, 120 a minute per account (`wrangler.jsonc`); no KV counters. A limiter error lets the request through (the session gate still holds).
- Cache: `private, max-age` (cities 1 h, lists 24 h) and the Worker cache keyed by the normalized query; Hyperdrive caches the reads too.
- Before db/021 is applied or loaded: 503 `places_unavailable` (production has the tables and data since 2026-12-18).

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

## Production steps

**Done on production 2026-12-18 (Randy's yes):** steps 1 and 2. db/021 + db/022 applied; GeoNames loaded from the **2026-12-17 dump** (252 countries, 3,871 admin1, 34,273 cities, 197,365 search spellings, 0 retired; about 27 MB). The 2026-12-18 dump was not used: it dropped all 68 Malta regions (`MT.*`) from admin1CodesASCII.txt, so Malta's 7 cities would have loaded with no region. Follow-up: refresh the import (step 2) once GeoNames restores the Malta regions. The direct host is IPv6-only, so these ran through the Supabase session pooler (port 5432, SSL) with the same database user and password; the scripts take any connection string in `DATABASE_URL`. Step 3 (mapping) has had a dry run only.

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

   Exact matches only. Hints after a comma may be a state or province name, a US code (TX), a Canadian or Australian postal code (QC, ON, NSW) or the country. A match that comes only through an alternate name ("LA" → Los Angeles, "Bombay" → Mumbai, "Atlantis" → Atlantis, South Africa) is listed as "matched by other name" and written only with `--include-other-names`. "Austin, Texas" / "Austin, TX" → Austin, Texas; "London" alone is ambiguous (England, Ontario) and stays for a manual fix or the creator's own pick. The free text is never changed or dropped. The report prints the city text per row (creator data): keep it off shared channels.

Refresh later: repeat step 2 with a newer dump. Cities that left the dump are retired, never deleted.

## Editor (Edit profile → Location)

`components/kit/location-fields.tsx` in `EditProfileDialog` (`components/kit/kit-dialogs.tsx`), in place of the City input: a `fieldset` "Location", help line, then Country, State / Province / Region (hidden when the country has none), City, each the WMDS `Combobox` (0.6.0).

- **Country:** the list from `/api/places/countries` (loaded once per page); a name or other name equal to the typed text first ("uk" → United Kingdom before Ukraine, "america" → United States before American Samoa; `rankCountryOptions`), then WMDS's default filter with `keywords` (USA, UK, Holland, UAE …), `clearable` ("Clear country"), `valueLabel` for the saved pick, `disabledReason` while the list loads.
- **State / Province / Region:** that country's list (once per country); label and placeholder follow the country; `disabledReason` "Choose a country first"; `clearable` ("Clear state" / "Clear province" / "Clear region"); hidden when the country has none (Singapore) or one (Monaco, Martinique, Guadeloupe, French Guiana, Réunion). The single admin1 is not saved on its own (the kit line would read "Monaco, Monaco"); a picked city brings its own (`lib/location-value.ts`).
- **City:** WMDS **Pattern — city search** (`filter={false}`): typed text → `GET /api/places/cities` (200 ms debounce, 2+ letters, `minQueryLength={2}` keeps the list closed below that, inside the chosen country and state); `loading` from the keystroke ("Searching…" past 300 ms); `errorText` "Couldn’t search cities. Try again."; `emptyText` "No city in Texas matches “Bartonvile”" + `emptyDescription` "Check the spelling, or pick the nearest larger city."; rows carry the state as `description` with `descriptionPlacement="end"`; `totalResults` + `moreText` "Showing 50 of 67. Keep typing to narrow it down."; polite count `resultsText` "50 cities, 67 in all"; `clearable` "Clear city"; `valueLabel` for the saved city; `disabledReason` "Choose a country first".
- Picking a city with State empty fills State. Changing Country clears State and City; changing State clears City. Leaving City with text that was not picked always puts back the last pick (`pickExactMatchOnBlur={false}`, WMDS 0.6.1: "york" + Tab picks nothing; only Enter or a click picks). Country and State keep the WMDS default (Product Designer): leaving with text that equals exactly one name picks it ("canada" + Tab → Canada).
- List placement is WMDS's (0.6.1): below the field, or above it when there is no room below (the last field of the dialog, a phone keyboard), never past the visible viewport. The app adds no scroll room of its own (the 0.6.0 spacer and `raiseField` were removed after `artifacts/location/placement.mjs` showed the list fully visible at 390×844, 390×508 — standing in for a phone with the keyboard up — 1440×760 and 1440×1000 in Chromium and WebKit with them switched off).

Save: with the dialog's Save, only when the location changed. The patch sends ids (`details.place`), the route resolves them against the place tables (`lib/places-resolve.ts`, read-only) and stores ids + names + kit line; picking or clearing also clears the old free-text `city`, so clearing all three hides the line. An unchanged location never touches the `place_*` columns. Before db/022: saves without a place still work, a save with a place fails (`UPDATE_KIT_PLACE_SQL` is its own statement), reads return no place (`to_jsonb(kp) ->> 'place_*'`).


Kit line: `kitLocationLine` — the picked place's label (a part that repeats the one before shows once, case and accents ignored: "Monaco", "Singapore", not "Monaco, Monaco"; also for labels saved before this rule, without changing the stored row; the help line follows), else the old free text ("You had “Austin, TX”. Pick it from the lists to keep it." shows in the editor until a pick).

Screenshots: `artifacts/location/<state>-<engine>-<width>.png` (Chromium and WebKit, 1440 and 390, local Postgres, demo session), plus `app-insights-*` and `app-alertdialog-*` after the WMDS 0.6.0 bump.

### Before the migrations (as previews were until 2026-12-18)

The preview shares production's database, which has no place tables yet. What a tester sees:

- Edit profile opens; Location shows its legend and help; **Country** shows the error "Couldn’t load the list. Close and open Edit profile to try again." (the routes answer 503 `places_unavailable`); State and City stay disabled with "Choose a country first". The "You had “…”" line is not shown above a list that cannot load; only the load error.
- Saving any other field (About you, Topics, Contact email, Reply note) works and the toast says "Profile saved"; the kit keeps showing the old free-text city.
- No request writes the place tables or the `place_*` columns (the columns don't exist; an unchanged location never sends `place`).

### Local QA with the data loaded

1. A local Postgres 14+ (this branch was checked with `embedded-postgres` 18 in a scratch folder: `initdb -D <dir> -U postgres --auth=trust`). Start it with room for `next dev`'s connections: `lib/postgres.ts` opens a client per request and never closes it (Hyperdrive pools them in production), so a plain local Postgres runs out of connections ("sorry, too many clients already") after a few minutes of clicking. QA's flags: `pg_ctl -D <dir> -o "-p 54330 -c max_connections=600 -c idle_session_timeout=60000" start` (`idle_session_timeout` is in ms and lets Postgres drop the idle clients).
2. `DATABASE_URL=postgres://postgres@127.0.0.1:54330/postgres npm run db:apply`
3. Download GeoNames (step 2 under Production steps, into `/tmp/geonames`), then `DATABASE_URL=… npx tsx scripts/places-import.mts --dir /tmp/geonames --apply` (local host, no `--confirm-remote`).
4. `HYPERDRIVE_LOCAL_CONNECTION_STRING=postgres://postgres@127.0.0.1:54330/postgres npm run dev`; sign in with **Continue with Instagram** (demo), `/insights?view=edit` → **Profile**.
5. To see "Searching…": start dev with `PITCHKIT_DEV_PLACES_DELAY_MS=1200` (development only; ignored in any build).
6. Rows: QA.md PK-14; live play-by-play: QA.md LC.

PGlite (`@electric-sql/pglite`) runs the unit tests; its socket server is not enough for `next dev` (it stops answering after a few hundred short-lived connections), so use a real Postgres for the browser.

### WMDS gaps closed by 0.6.1 (pinned 2026-12-18)

| Gap on 0.6.0 | 0.6.1 | Checked |
|---|---|---|
| Stale Enter pick: "spring", ↓, "x" → Enter picked "Spring" from the old results | A keystroke in a server search leaves no row active until new results arrive | `conditions.mjs` (3): no `aria-activedescendant`, Enter picks nothing |
| No `aria-busy` on the listbox | The listbox carries `aria-busy="true"` while `loading` | `conditions.mjs` (4) |
| Leaving City with an exact name picked it ("york" + Tab → York, Pennsylvania) | `pickExactMatchOnBlur={false}` on City | `room.mjs` (A) |
| List opened downward only | Opens upward when there is no room below | `placement.mjs`, `room.mjs` (B); the app's scroll room was removed |
| Two filled rows (keyboard row + pointer row) | One active row in every menu; hover moves it | `menus.mjs`: account MoreMenu and Past brands Logo Select, keyboard and hover |

### WMDS 0.6.2 (pinned 2026-12-18, as `@thewhatmatters/wmds`, no npm alias)

| Gap on 0.6.1 | 0.6.2 | Checked (`artifacts/wmds-062/combobox.mjs`, Chromium and WebKit) |
|---|---|---|
| City: Enter while the search loaded emptied the field ("york" → "") | Enter while `loading` picks nothing and keeps the text | "york" kept; Enter after the results picks York, Pennsylvania |
| Clear tap area 40 / 48px by size and over the end of the text | 44 × 44 on touch at every size, stops where the text ends | hit area 44 × 44 by `elementFromPoint`; a tap on the text keeps the value |

Not WMDS: in WebKit, Tab from State left City 11px under the dialog body's bottom edge at 390×844 (WebKit doesn't scroll a partly visible field in on focus; Chromium does). `LocationFields` now scrolls a focused field to the nearest edge (`artifacts/wmds-062/city-tab.mjs`: 0px in both engines at 1440×900, 1440×760, 1280×720, 390×844, 390×664).

Seen while checking, not from 0.6.1: in WebKit a click does not focus the Select's button, so after opening it with a click the arrow keys go to the page (Safari behaviour). Opened from the keyboard (Tab, Enter) it works.

Accepted as they are (Product Designer, 2026-12-18): 240px list height, 40px desktop rows / 44px on touch, the WMDS active-row fill, the clear button not a tab stop, previous results kept while a search loads.

### Product Designer's conditions (checked in Chromium and WebKit, `artifacts/location/conditions.mjs`)

1. Each clear button is in the accessibility tree with its own name (Clear country / Clear state / Clear city): holds.
2. Deleting all the text and leaving clears the value and the fields below: holds (`lib/location-value.ts`, `lib/location-value.test.ts`, and the browser script).
3. Enter cannot pick from old results after the text changed: holds on WMDS 0.6.1.
4. `aria-busy` while loading: on the input and the listbox (WMDS 0.6.1).

## Not covered yet

- KV-only creators (no `kit_profile` row): their free text moves to SQL on first read and is not in the one-off mapping.
- GeoNames credit shown to people ([ATTRIBUTION.md](./ATTRIBUTION.md)).
- Previews share production: once db/021 + 022 are applied there, a location saved from a Workers preview writes `kit_profile.place_*` like any other profile save from a preview does today.
