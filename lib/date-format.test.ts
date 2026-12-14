import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { utcDayOfMonth, utcMonthDay, utcMonthDayTime, utcMonthDayYear, utcWeekday } from "./date-format";
import { weekLabel } from "./week-rows";

describe("date-format: fixed UTC strings, the same on the server and in every browser", () => {
  it("formats from UTC parts", () => {
    assert.equal(utcMonthDay("2026-09-02T12:00:00.000Z"), "Sep 2");
    assert.equal(utcMonthDay("2026-09-02"), "Sep 2");
    assert.equal(utcDayOfMonth("2026-09-02"), "2");
    assert.equal(utcMonthDayYear("2026-12-31T23:59:00Z"), "Dec 31, 2026");
    assert.equal(utcMonthDayTime("2026-09-02T12:00:00.000Z"), "Sep 2, 12:00 PM");
    assert.equal(utcMonthDayTime("2026-09-02T00:05:00.000Z"), "Sep 2, 12:05 AM");
    assert.equal(utcMonthDayTime("2026-09-02T23:30:00.000Z"), "Sep 2, 11:30 PM");
    assert.equal(utcWeekday("2026-12-08T10:00:00Z"), "Tuesday");
    assert.equal(utcMonthDay("not a date"), "");
  });
  it("ignores the process time zone (a browser in Auckland or Los Angeles gets the same string)", () => {
    const before = process.env.TZ;
    try {
      for (const tz of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
        process.env.TZ = tz;
        assert.equal(utcMonthDayTime("2026-09-02T23:30:00.000Z"), "Sep 2, 11:30 PM", tz);
        assert.equal(utcMonthDay("2026-09-02T23:30:00.000Z"), "Sep 2", tz);
        assert.equal(weekLabel("2026-08-28", "2026-09-03"), "Aug 28 to Sep 3", tz);
      }
    } finally {
      process.env.TZ = before;
    }
  });
  it("the owner shell renders dates through it, never toLocale* (engines join date and time differently)", () => {
    for (const file of [
      "components/owner-chrome.tsx",
      "components/owner-workspace.tsx",
      "components/shell/account-view.tsx",
      "components/shell/week-table.tsx",
      "lib/week-rows.ts",
      "lib/shell-today.ts",
    ]) {
      assert.doesNotMatch(readFileSync(join(process.cwd(), file), "utf8"), /toLocale(Date|Time)?String\(/, file);
    }
    assert.match(readFileSync(join(process.cwd(), "components/owner-workspace.tsx"), "utf8"), /new Date\(props\.nowIso\)/);
  });
});

describe("date-format: the owner's zone after hydration", () => {
  it("days and weekdays follow the zone; undefined is UTC (the server render)", async () => {
    const { zonedMonthDay, zonedMonthDayTime, zonedWeekday } = await import("./date-format");
    const late = "2026-11-30T23:30:00.000Z";
    const early = "2026-12-01T00:30:00.000Z";
    assert.equal(zonedMonthDay(late, undefined), "Nov 30");
    assert.equal(zonedMonthDay(late, "Pacific/Auckland"), "Dec 1");
    assert.equal(zonedMonthDay(late, "America/Los_Angeles"), "Nov 30");
    assert.equal(zonedMonthDay(early, "America/Los_Angeles"), "Nov 30");
    assert.equal(zonedWeekday(early, undefined), "Tuesday");
    assert.equal(zonedWeekday(early, "America/Los_Angeles"), "Monday");
    assert.equal(zonedWeekday(late, "Pacific/Auckland"), "Tuesday");
    assert.equal(zonedMonthDayTime(late, undefined), "Nov 30, 11:30 PM");
    assert.equal(zonedMonthDayTime(late, "Pacific/Auckland"), "Dec 1, 12:30 PM");
    assert.equal(zonedMonthDayTime(early, "America/Los_Angeles"), "Nov 30, 4:30 PM");
  });
});
