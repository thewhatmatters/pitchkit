import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextPitchExpiry, pitchExpiresAt, pitchListStatus, pitchPastValidUntil, pitchRowActions } from "./pitch-expiry";
import { readFileSync } from "node:fs";
import { pitchPastValidUntil as fromPitches } from "./pitches";

const live = (valid_until: string | null) => ({ archived_at: null, valid_until });
const at = (iso: string) => new Date(iso);

describe("pitchListStatus: the owner's Expired label (docs/QA.md PT-8)", () => {
  it("is the same function the pitch page and beacon use", () => {
    assert.equal(fromPitches, pitchPastValidUntil);
  });

  it("no valid-until: never a label", () => {
    assert.equal(pitchListStatus(live(null), at("2099-01-01T00:00:00Z")), null);
  });

  it("last valid day: no label all day", () => {
    assert.equal(pitchListStatus(live("2027-01-31"), at("2027-01-31T00:00:00Z")), null);
    assert.equal(pitchListStatus(live("2027-01-31"), at("2027-01-31T23:59:59.999Z")), null);
  });

  it("11:59:59 UTC the day after: no label", () => {
    assert.equal(pitchListStatus(live("2027-01-31"), at("2027-02-01T11:59:59Z")), null);
    assert.equal(pitchListStatus(live("2027-01-31"), at("2027-02-01T11:59:59.999Z")), null);
  });

  it("12:00 UTC the day after: Expired", () => {
    assert.equal(pitchListStatus(live("2027-01-31"), at("2027-02-01T12:00:00Z")), "expired");
    assert.equal(pitchListStatus(live("2027-01-31"), at("2027-03-01T00:00:00Z")), "expired");
  });

  it("archived and past its date: Archived only (one label)", () => {
    const pitch = { archived_at: "2027-01-15T09:00:00Z", valid_until: "2027-01-31" };
    assert.equal(pitchListStatus(pitch, at("2027-02-02T00:00:00Z")), "archived");
    assert.equal(pitchListStatus(pitch, at("2027-01-20T00:00:00Z")), "archived");
  });

  it("not a real day: never a label", () => {
    assert.equal(pitchListStatus(live("not-a-day"), at("2099-01-01T00:00:00Z")), null);
  });
});

describe("nextPitchExpiry: when an open tab flips a row", () => {
  it("is the earliest future expiry of a live pitch", () => {
    const now = Date.parse("2027-01-20T00:00:00Z");
    const rows = [
      live("2027-02-10"),
      live("2027-01-31"),
      live("2027-01-01"), // already expired
      live(null),
      { archived_at: "2027-01-10T00:00:00Z", valid_until: "2027-01-21" }, // archived: never flips
    ];
    assert.equal(nextPitchExpiry(rows, now), pitchExpiresAt("2027-01-31"));
    assert.equal(nextPitchExpiry(rows, now), Date.parse("2027-02-01T12:00:00Z"));
  });

  it("is null when nothing is left to expire", () => {
    assert.equal(nextPitchExpiry([live(null), live("2020-01-01")], Date.parse("2027-01-01T00:00:00Z")), null);
  });
});

describe("pitchRowActions: an Expired row leads with Edit (docs/QA.md PX)", () => {
  it("Expired: Edit filled and first, Copy link quiet", () => {
    assert.deepEqual(pitchRowActions("expired"), { order: ["edit", "copy"], edit: "primary", copy: "ghost" });
  });
  it("live and archived rows keep Copy link (secondary) then Edit (ghost)", () => {
    for (const status of [null, "archived"] as const) {
      assert.deepEqual(pitchRowActions(status), { order: ["copy", "edit"], edit: "ghost", copy: "secondary" });
    }
  });
  it("the Pitches tab renders the row's buttons from it", () => {
    const src = readFileSync("components/owner-pitches.tsx", "utf8");
    assert.match(src, /pitchRowActions\(pitchListStatus\(pitch, now\)\)\.order\.map/);
    assert.match(src, /role=\{roles\.copy\}/);
    assert.match(src, /role=\{roles\.edit\}/);
  });
});
