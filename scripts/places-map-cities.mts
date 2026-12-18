#!/usr/bin/env -S npx tsx
/**
 * One-off: map the old free-text kit_profile.city onto place data (db/022), exact matches only
 * (lib/places-map.ts). Dry run is the default: prints matched / ambiguous / unmatched and writes
 * nothing. --apply writes the matched rows (keeps the free text) in one transaction. Rows that
 * matched only through an alternate name ("LA" → Los Angeles) are a separate group, written only
 * with --include-other-names.
 *
 * Needs db/021 + db/022 applied and GeoNames loaded (scripts/places-import.mts).
 * KV-only creators (no kit_profile row yet) are not covered: their snapshot moves to SQL on first
 * read and keeps its free text; the editor then asks them to pick.
 *
 * Usage:
 *   DATABASE_URL=… npx tsx scripts/places-map-cities.mts [--report out.json]
 *   DATABASE_URL=… npx tsx scripts/places-map-cities.mts --apply                    # local database
 *   … --apply --include-other-names                                                  # also write "matched by other name"
 *   … --apply --confirm-remote=<host>                                               # production: Randy's yes first
 */

import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { placesWriteAllowed } from "../lib/places-db-guard.ts";
import {
  APPLY_PLACE_SQL,
  mapFreeTextCity,
  sqlMapLookups,
  UNMAPPED_CITIES_SQL,
  type MapCountry,
  type MapOutcome,
} from "../lib/places-map.ts";
import { createPostgresExecutor } from "../lib/postgres.ts";

const { values: args } = parseArgs({
  options: {
    apply: { type: "boolean", default: false },
    "include-other-names": { type: "boolean", default: false },
    "confirm-remote": { type: "string" },
    report: { type: "string" },
  },
});

const connectionString = (process.env.DATABASE_URL || process.env.HYPERDRIVE_LOCAL_CONNECTION_STRING || "").trim();
if (!connectionString) {
  console.error("Set DATABASE_URL.");
  process.exit(1);
}
const guard = placesWriteAllowed(connectionString, args["confirm-remote"]);
if (args.apply && !guard.ok) {
  console.error(
    `Refusing to write to ${guard.host}: not a local database. Production needs Randy's yes; then re-run with --confirm-remote=${guard.host}.`,
  );
  process.exit(1);
}

const sql = createPostgresExecutor(connectionString);
const countries = (await sql.query("SELECT code, name FROM place_countries")) as MapCountry[];
if (countries.length === 0) {
  console.error("place_countries is empty: run scripts/places-import.mts first.");
  process.exit(1);
}
const lookups = sqlMapLookups(sql, countries);
const rows = await sql.query<{ user_id: string; city: string }>(UNMAPPED_CITIES_SQL);

const results: { user_id: string; city: string; outcome: MapOutcome }[] = [];
for (const row of rows) results.push({ ...row, outcome: await mapFreeTextCity(row.city, lookups) });

const count = (kind: MapOutcome["kind"]) => results.filter((r) => r.outcome.kind === kind).length;
console.log(`${guard.host}: ${rows.length} kit profiles with a free-text city and no place.`);
console.table({
  matched: count("matched"),
  "matched by other name": count("matched_other_name"),
  ambiguous: count("ambiguous"),
  unmatched: count("unmatched"),
});
console.table(
  results.map(({ user_id, city, outcome }) => ({
    user: user_id.slice(0, 8),
    city,
    outcome: outcome.kind,
    detail:
      outcome.kind === "matched_other_name"
        ? `${outcome.place.label} (${outcome.place.city_geoname_id}) by other name of ${outcome.name}`
        : outcome.kind === "matched"
        ? `${outcome.place.label} (${outcome.place.city_geoname_id ?? outcome.place.country_code})${outcome.hinted ? "" : " — name only, check it"}`
        : outcome.kind === "ambiguous"
          ? outcome.candidates
              .slice(0, 4)
              .map((c) => `${c.name}, ${c.admin1_name ?? "-"}, ${c.country_code}`)
              .join(" | ") + (outcome.candidates.length > 4 ? ` +${outcome.candidates.length - 4}` : "")
          : outcome.reason,
  })),
);
if (args.report) {
  await writeFile(args.report, JSON.stringify(results, null, 2));
  console.log(`report: ${args.report}`);
}

if (!args.apply) {
  console.log("dry run: nothing written. Add --apply to write the matched rows.");
  process.exit(0);
}

const writable = (kind: MapOutcome["kind"]) => kind === "matched" || (kind === "matched_other_name" && args["include-other-names"]);
const matched = results.filter((r) => writable(r.outcome.kind));
if (count("matched_other_name") > 0 && !args["include-other-names"]) {
  console.log(`${count("matched_other_name")} "matched by other name" rows skipped (add --include-other-names to write them).`);
}
const written = await sql.transaction!(async (tx) => {
  let n = 0;
  for (const r of matched) {
    if (r.outcome.kind !== "matched" && r.outcome.kind !== "matched_other_name") continue;
    const p = r.outcome.place;
    const updated = await tx.query(`${APPLY_PLACE_SQL} RETURNING user_id`, [
      r.user_id,
      r.city,
      p.country_code,
      p.admin1_id,
      p.city_geoname_id,
      p.label,
    ]);
    n += updated.length;
  }
  return n;
});
console.log(`applied: ${written} of ${matched.length} matched rows written (a row edited since the read is skipped).`);
process.exit(0);
