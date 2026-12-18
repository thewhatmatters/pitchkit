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

## Not covered yet

- The editor fields and the kit line reading `place_label` (waits on the WMDS Combobox release).
- KV-only creators (no `kit_profile` row): their free text moves to SQL on first read and is not in the one-off mapping.
- GeoNames credit shown to people ([ATTRIBUTION.md](./ATTRIBUTION.md)).
