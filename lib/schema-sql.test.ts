import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CREATOR_TABLES } from "./sql-store";

const DB_DIR = join(process.cwd(), "db");

describe("schema SQL one-shot apply", () => {
  it("ships users/media plus empty weekly_counts (detections created then dropped), idempotent", () => {
    const files = readdirSync(DB_DIR).filter((name) => name.endsWith(".sql")).sort();
    assert.deepEqual(files, [
      "001_users.sql",
      "002_media.sql",
      "003_detections.sql",
      "004_weekly_counts.sql",
      "005_media_hidden_from_kit.sql",
      "006_users_email_plan.sql",
      "007_connections.sql",
      "008_kit_profile.sql",
      "009_account_daily.sql",
      "010_account_monthly.sql",
      "011_media_history.sql",
      "012_account_audience.sql",
      "013_connections_from_users.sql",
      "014_drop_detections.sql",
      "015_pitches.sql",
      "016_pitch_views.sql",
      "017_kit_theme.sql",
      "018_rate_cards.sql",
      "019_pitch_quote.sql",
      "020_users_parked_by.sql",
      "021_places.sql",
      "022_kit_profile_place.sql",
      "023_users_ig_app_scoped_id.sql",
    ]);

    const texts = Object.fromEntries(
      files.map((name) => [name, readFileSync(join(DB_DIR, name), "utf8")]),
    );

    assert.match(texts["001_users.sql"]!, /CREATE TABLE IF NOT EXISTS users/);
    assert.match(texts["002_media.sql"]!, /CREATE TABLE IF NOT EXISTS media/);
    assert.match(texts["002_media.sql"]!, /hidden_from_kit_at/);
    assert.match(texts["003_detections.sql"]!, /CREATE TABLE IF NOT EXISTS detections/);
    assert.match(texts["014_drop_detections.sql"]!, /DROP TABLE IF EXISTS detections;/);
    assert.match(texts["004_weekly_counts.sql"]!, /CREATE TABLE IF NOT EXISTS weekly_counts/);
    assert.match(texts["005_media_hidden_from_kit.sql"]!, /ADD COLUMN IF NOT EXISTS hidden_from_kit_at/);
    assert.match(texts["017_kit_theme.sql"]!, /SET DEFAULT 'paper'/);
    assert.match(
      texts["020_users_parked_by.sql"]!,
      /ADD COLUMN IF NOT EXISTS parked_by uuid REFERENCES users \(id\) ON DELETE CASCADE/,
    );
    assert.match(texts["023_users_ig_app_scoped_id.sql"]!, /ADD COLUMN IF NOT EXISTS ig_app_scoped_id text UNIQUE;/);
    assert.match(texts["017_kit_theme.sql"]!, /CHECK \(theme IN \('paper', 'studio', 'report'\)\)/);
    for (const table of ["place_countries", "place_admin1", "place_cities", "place_city_names"]) {
      assert.match(texts["021_places.sql"]!, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`));
    }
    assert.match(texts["021_places.sql"]!, /search_name text COLLATE "C" NOT NULL/);
    assert.doesNotMatch(texts["021_places.sql"]!, /\buser_id\b/, "place tables are reference data, not creator data");
    for (const column of ["place_country_code", "place_admin1_id", "place_city_geoname_id", "place_label"]) {
      assert.match(texts["022_kit_profile_place.sql"]!, new RegExp(`ALTER TABLE kit_profile ADD COLUMN IF NOT EXISTS ${column}\\b`));
    }
    assert.doesNotMatch(texts["022_kit_profile_place.sql"]!, /DROP COLUMN/, "the free-text city stays");

    for (const [name, text] of Object.entries(texts)) {
      // No seed rows. 013 copies existing users into connections (INSERT … SELECT).
      if (name === "013_connections_from_users.sql") {
        assert.match(text, /INSERT INTO connections[\s\S]*SELECT[\s\S]*FROM users u/);
        assert.match(text, /ON CONFLICT DO NOTHING/);
        assert.doesNotMatch(text, /VALUES/);
        continue;
      }
      assert.doesNotMatch(text, /INSERT INTO/i);
    }
  });

  it("binds wrangler Hyperdrive to the pitchkit config id", () => {
    const wrangler = readFileSync(join(process.cwd(), "wrangler.jsonc"), "utf8");
    assert.match(wrangler, /\/\/ Supabase Postgres via Hyperdrive/);
    assert.match(wrangler, /port 5432/);
    assert.match(wrangler, /^\s+"hyperdrive":/m);
    assert.doesNotMatch(wrangler, /\/\/\s+"hyperdrive":/);
    assert.match(wrangler, /"binding": "HYPERDRIVE"/);
    assert.match(wrangler, /"binding": "HYPERDRIVE_PREVIEW"/);
    assert.match(wrangler, /bf225442516d44f599e083b72df886cd/);
    assert.doesNotMatch(wrangler, /<todo-hyperdrive-id>/);
  });

  it("M1: every table keyed by user_id cascades from users and is in CREATOR_TABLES (erase)", () => {
    const all = readdirSync(DB_DIR)
      .filter((name) => name.endsWith(".sql"))
      .map((name) => readFileSync(join(DB_DIR, name), "utf8"))
      .join("\n");
    const tables = [...all.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)];
    const creatorTables = tables
      .filter(([, , body]) => /\buser_id uuid\b/.test(body!))
      .map(([, name, body]) => {
        assert.match(
          body!,
          /user_id uuid[^,]*REFERENCES users \(id\) ON DELETE CASCADE/,
          `${name} must cascade from users.id`,
        );
        return name!;
      })
      .sort();
    assert.deepEqual(creatorTables, [...CREATOR_TABLES].sort());
  });

  it("M1: users gains email, plan, token_status, snapshot clocks; media gains views", () => {
    const users = readFileSync(join(DB_DIR, "006_users_email_plan.sql"), "utf8");
    for (const column of [
      "email",
      "auth_user_id",
      "contact_email",
      "plan",
      "stripe_customer_id",
      "token_status",
      "last_snapshot_at",
      "history_started_at",
    ]) {
      assert.match(users, new RegExp(`ADD COLUMN IF NOT EXISTS ${column}\\b`));
    }
    assert.match(users, /ig_user_id DROP NOT NULL/);
    const media = readFileSync(join(DB_DIR, "011_media_history.sql"), "utf8");
    assert.match(media, /ADD COLUMN IF NOT EXISTS views integer/);
    assert.match(media, /ADD COLUMN IF NOT EXISTS insights_final_at timestamptz/);
    const monthly = readFileSync(join(DB_DIR, "010_account_monthly.sql"), "utf8");
    assert.match(monthly, /partial boolean/);
    assert.match(monthly, /PRIMARY KEY \(user_id, month\)/);
    const daily = readFileSync(join(DB_DIR, "009_account_daily.sql"), "utf8");
    assert.match(daily, /PRIMARY KEY \(user_id, day\)/);
  });

  it("pitches: unique slug, archived_at; pitch_views cascade from pitches and never store a raw IP", () => {
    const pitches = readFileSync(join(DB_DIR, "015_pitches.sql"), "utf8");
    for (const column of ["brand_name", "slug", "note", "valid_until", "created_at", "archived_at"]) {
      assert.match(pitches, new RegExp(`\\n  ${column} `));
    }
    assert.match(pitches, /slug text NOT NULL UNIQUE/);
    const views = readFileSync(join(DB_DIR, "016_pitch_views.sql"), "utf8");
    assert.match(views, /pitch_id uuid NOT NULL REFERENCES pitches \(id\) ON DELETE CASCADE/);
    for (const column of [
      "started_at", "last_seen_at", "dwell_ms", "sections", "country", "device",
      "referrer_host", "visitor_hash", "counted", "filtered_reason",
    ]) {
      assert.match(views, new RegExp(`\\n  ${column} `));
    }
    assert.doesNotMatch(views.replace(/--.*$/gm, ""), /\bip\b|ip_address/i);
    assert.ok(CREATOR_TABLES.indexOf("pitch_views") < CREATOR_TABLES.indexOf("pitches"), "views deleted before pitches");
  });
});
