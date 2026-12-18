import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { placesWriteAllowed } from "./places-db-guard";

describe("place scripts write guard", () => {
  it("writes to a local database only, unless the exact remote host is confirmed", () => {
    assert.deepEqual(placesWriteAllowed("postgres://u:p@127.0.0.1:5432/db", undefined), { ok: true, host: "127.0.0.1" });
    assert.deepEqual(placesWriteAllowed("postgres://u:p@localhost/db", undefined), { ok: true, host: "localhost" });
    const remote = "postgresql://u:p@db.abc.supabase.co:5432/postgres";
    assert.deepEqual(placesWriteAllowed(remote, undefined), { ok: false, host: "db.abc.supabase.co" });
    assert.deepEqual(placesWriteAllowed(remote, "db.other.supabase.co"), { ok: false, host: "db.abc.supabase.co" });
    assert.deepEqual(placesWriteAllowed(remote, "db.abc.supabase.co"), { ok: true, host: "db.abc.supabase.co" });
    assert.equal(placesWriteAllowed("not a url", "x").ok, false);
  });
});
