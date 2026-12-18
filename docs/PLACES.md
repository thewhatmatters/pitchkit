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

PGlite is Postgres compiled to WebAssembly, so these are upper bounds; Supabase plus Hyperdrive adds a network round trip (cached reads skip it). The Worker bundle grows by ~6 KiB gzip (routes and search code only; no place data in the bundle).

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

`components/kit/location-fields.tsx` in `EditProfileDialog` (`components/kit/kit-dialogs.tsx`), in place of the City input: a `fieldset` "Location", help line, then Country, State / Province / Region (hidden when the country has none), City, each the pinned WMDS `Combobox`. City uses the spec's per-query workaround: typed text → `GET /api/places/cities` (200 ms debounce, 2+ letters, inside the chosen country and state), rows → `options`, `filter` passes them through; the state shows on the right (`end`). Picking a city with State empty fills State. Changing Country clears State and City; changing State clears City. Leaving the field with text that was not picked puts back the last pick (Combobox behaviour). Escape clears.

Save: with the dialog's Save, only when the location changed. The patch sends ids (`details.place`), the route resolves them against the place tables (`lib/places-resolve.ts`, read-only) and stores ids + names + kit line; picking or clearing also clears the old free-text `city`, so clearing all three hides the line. An unchanged location never touches the `place_*` columns. Before db/022: saves without a place still work, a save with a place fails (`UPDATE_KIT_PLACE_SQL` is its own statement), reads return no place (`to_jsonb(kp) ->> 'place_*'`).

Kit line: `kitLocationLine` — the picked place's label, else the old free text ("You had “Austin, TX”. Pick it from the lists to keep it." shows in the editor until a pick).

Screenshots (local database, demo session): `artifacts/location/`.

### Waiting on WMDS (left out, not patched here)

| Spec | Pinned Combobox today |
|---|---|
| Visible clear button (X, 44 on phones; "Clear country / state / city") | None; Escape clears |
| Footer "Showing 5 of 41. Keep typing to narrow it down." from the server total | Footer only counts local options past `maxResults` |
| No list under 2 letters | The list opens on typing; shows "Type 2 letters to search." instead |
| No-match message on two lines | One `emptyText` string; both sentences on one line |
| Polite count "5 cities, 41 in all" | Announces its own local count |
| `aria-describedby` to "Choose a country first" on a disabled field | Combobox owns `aria-describedby`; the words are in the placeholder only |
| Right-hand state in muted body text | `end` slot renders in the Dropdown's mono caption style |
| At most 5 rows visible, then scroll (desktop) | Menu height is the Dropdown's own |

### Also open

- Phones: focusing a field asks the dialog body to scroll it to the top, but the body has too little content below Location to scroll that far, so the field stays where it is (seen at 390×844). Needs a layout call (extra bottom space on phones, or WMDS).
- "Searching…" (over 300 ms) and "Couldn’t search cities. Try again." are wired; the failed state was seen locally, the slow state was not (the local database answers in under 300 ms).

## Not covered yet

- KV-only creators (no `kit_profile` row): their free text moves to SQL on first read and is not in the one-off mapping.
- GeoNames credit shown to people ([ATTRIBUTION.md](./ATTRIBUTION.md)).
- Previews share production: once db/021 + 022 are applied there, a location saved from a Workers preview writes `kit_profile.place_*` like any other profile save from a preview does today.
