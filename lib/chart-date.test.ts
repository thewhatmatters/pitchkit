import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { chartDateTickBudget, chartDayDate, chartTickDates } from "./chart-date";

/**
 * QA #116: in America/Chicago the last point of a series ending Dec 13 read "Dec 12, 2026" (WMDS
 * formats a UTC midnight in the browser's zone). Each zone runs in its own process (TZ is read once).
 */
const PROBE = `
const { reachSeriesToChartPoints } = await import("./lib/reach-series.ts");
const { chartDateFromUtc } = await import("./lib/chart-date.ts");
const points = reachSeriesToChartPoints([
  { day: "2026-12-07", reach: 1 }, { day: "2026-12-08", reach: 2 }, { day: "2026-12-12", reach: 2 }, { day: "2026-12-13", reach: 3063 },
  // DST switch days (US: Mar 8 and Nov 1, 2026): no day is shifted or repeated.
]);
const dst = [
  ...reachSeriesToChartPoints([{ day: "2026-03-07", reach: 1 }, { day: "2026-03-10", reach: 1 }]),
  ...reachSeriesToChartPoints([{ day: "2026-10-31", reach: 1 }, { day: "2026-11-02", reach: 1 }]),
];
const tooltip = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const tick = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const kit = chartDateFromUtc(new Date(Date.UTC(2026, 11, 1)));
console.log(JSON.stringify({
  last: tooltip.format(points.at(-1).date),
  ticks: points.map((p) => tick.format(p.date)),
  dst: dst.map((p) => tick.format(p.date)),
  kitMonth: new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(kit),
}));
`;

describe("chart dates read as the series day in every browser zone (QA #116)", () => {
  for (const tz of ["America/Chicago", "America/Los_Angeles", "UTC", "Asia/Tokyo", "Pacific/Kiritimati"]) {
    it(`TZ=${tz}: the last point is Dec 13, ticks and DST days are their own days`, () => {
      const run = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", PROBE], {
        cwd: process.cwd(),
        env: { ...process.env, TZ: tz },
        encoding: "utf8",
      });
      assert.equal(run.status, 0, run.stderr);
      const out = JSON.parse(run.stdout.trim().split("\n").at(-1)!);
      assert.equal(out.last, "Dec 13, 2026");
      assert.deepEqual(out.ticks, ["Dec 7", "Dec 8", "Dec 9", "Dec 10", "Dec 11", "Dec 12", "Dec 13"]);
      assert.deepEqual(out.dst, ["Mar 7", "Mar 8", "Mar 9", "Mar 10", "Oct 31", "Nov 1", "Nov 2"]);
      assert.equal(out.kitMonth, "Dec 1", "public kit Follower history: the 1st, not the 30th");
    });
  }

  it("a day key becomes that day's local midnight", () => {
    const d = chartDayDate("2026-12-13");
    assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2026, 11, 13, 0]);
  });

  it("ticks fit the width and always keep the last day (no 'Dec 7Dec 8' at 390)", () => {
    const days = Array.from({ length: 7 }, (_, i) => chartDayDate(`2026-12-${String(7 + i).padStart(2, "0")}`));
    assert.equal(chartDateTickBudget(0), 0);
    const narrow = chartTickDates(days, chartDateTickBudget(326));
    assert.ok(narrow.length <= 4);
    assert.equal(narrow.at(-1), days.at(-1));
    assert.deepEqual(chartTickDates(days, chartDateTickBudget(1000)), days);
  });
});
