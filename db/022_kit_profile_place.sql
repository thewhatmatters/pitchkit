-- kit_profile place — the creator's location as structured place data (db/021), picked
-- from lists instead of typed. Country and admin1 can be set without a city (a town under
-- 15,000 people is not in cities15000); a city implies its own country and admin1, and the
-- app writes all three together.
--
-- place_label is the kit line the creator saw when they picked ("Austin, Texas" for US / CA /
-- AU, "Lyon, France" elsewhere, the country alone when only a country is chosen); lib/places-label.ts.
--
-- kit_profile.city (free text) stays until every row is mapped
-- (scripts/places-map-cities.mts) and the picker ships; it is not dropped here.
--
-- Safe to apply before the code that writes it: nullable, no default, no reader yet.
-- Needs db/021 first (foreign keys). The app never deletes place rows, so the FKs
-- never block a profile save.

ALTER TABLE kit_profile ADD COLUMN IF NOT EXISTS place_country_code text REFERENCES place_countries (code);
ALTER TABLE kit_profile ADD COLUMN IF NOT EXISTS place_admin1_id text REFERENCES place_admin1 (id);
ALTER TABLE kit_profile ADD COLUMN IF NOT EXISTS place_city_geoname_id integer REFERENCES place_cities (geoname_id);
ALTER TABLE kit_profile ADD COLUMN IF NOT EXISTS place_label text CHECK (place_label IS NULL OR length(place_label) <= 160);
