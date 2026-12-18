-- places — GeoNames reference data for pick-from-list location (country, admin1, city).
-- Source: GeoNames countryInfo.txt, admin1CodesASCII.txt, cities15000.txt (population
-- 15,000+), CC BY 4.0 (attribution in docs/ATTRIBUTION.md). Loaded and refreshed only by
-- scripts/places-import.mts; the app reads these tables and never writes them.
--
-- Not creator data: no creator key, nothing here is erased with an account.
-- Cities are never deleted on a re-import (a creator's kit_profile may point at one):
-- a city missing from a newer dump gets retired_at and drops out of search.
--
-- search_name is normalizePlaceSearch() (lib/places-normalize.ts): accents stripped,
-- lower case, punctuation folded. COLLATE "C" lets the btree serve `LIKE 'abc%'`
-- prefix search without unaccent / pg_trgm.

CREATE TABLE IF NOT EXISTS place_countries (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  name text NOT NULL,
  search_name text COLLATE "C" NOT NULL,
  geoname_id integer,
  population bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS place_admin1 (
  -- GeoNames key `<country>.<admin1>`, e.g. US.TX, GB.ENG, FR.11.
  id text PRIMARY KEY CHECK (id ~ '^[A-Z]{2}\.[A-Za-z0-9]{1,20}$'),
  country_code text NOT NULL REFERENCES place_countries (code),
  name text NOT NULL,
  ascii_name text NOT NULL,
  search_name text COLLATE "C" NOT NULL,
  geoname_id integer,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS place_admin1_country_idx ON place_admin1 (country_code, search_name);

CREATE TABLE IF NOT EXISTS place_cities (
  geoname_id integer PRIMARY KEY,
  name text NOT NULL,
  ascii_name text NOT NULL,
  country_code text NOT NULL REFERENCES place_countries (code),
  -- Null when GeoNames gives no admin1 or one admin1CodesASCII does not list.
  admin1_id text REFERENCES place_admin1 (id),
  feature_code text NOT NULL,
  population integer NOT NULL DEFAULT 0,
  latitude real,
  longitude real,
  timezone text,
  retired_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS place_cities_country_idx ON place_cities (country_code, admin1_id);

-- One row per distinct searchable spelling of a city: its name, ASCII name and Latin
-- alternate names. is_primary marks the name / ASCII name (ranked before alternates).
CREATE TABLE IF NOT EXISTS place_city_names (
  search_name text COLLATE "C" NOT NULL,
  geoname_id integer NOT NULL REFERENCES place_cities (geoname_id) ON DELETE CASCADE,
  is_primary boolean NOT NULL,
  PRIMARY KEY (search_name, geoname_id)
);

CREATE INDEX IF NOT EXISTS place_city_names_geoname_idx ON place_city_names (geoname_id);
