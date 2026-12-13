import { shellTabs } from "./shell-tabs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { loadOwnerPitches } from "./pitch-page";
import { formatLastOpened, summarizePitches } from "./pitch-views";
import { createMemoryPitchStore, setPitchStoreForTests, type Pitch, type PitchViewRow } from "./pitches";

const NOW = new Date("2026-12-10T20:00:00.000Z"); // Thursday
const pitch: Pitch = {
  id: "p1",
  user_id: "u1",
  brand_name: "Glossier",
  slug: "glossier-7fk2qm9xt4hab",
  note: null,
  valid_until: null,
  created_at: "2026-12-01T00:00:00.000Z",
  archived_at: null,
  quote: null,
};

function view(partial: Partial<PitchViewRow>): PitchViewRow {
  return {
    id: crypto.randomUUID(),
    pitch_id: "p1",
    user_id: "u1",
    started_at: "2026-12-08T14:02:00.000Z",
    last_seen_at: "2026-12-08T14:03:00.000Z",
    dwell_ms: 60_000,
    sections: [],
    country: "US",
    device: "desktop",
    referrer_host: null,
    visitor_hash: "h",
    counted: true,
    filtered_reason: null,
    ...partial,
  };
}

describe("owner pitch rows", () => {
  afterEach(() => setPitchStoreForTests(undefined));

  it("Opened 3 times · last Tue 14:02 · US · desktop · looked at Rates and Audience", () => {
    const [row] = summarizePitches(
      "maya.eats",
      [pitch],
      [
        view({ started_at: "2026-12-06T09:00:00.000Z", sections: ["Audience"], device: "mobile", country: "CA" }),
        view({ started_at: "2026-12-07T09:00:00.000Z" }),
        view({ started_at: "2026-12-08T14:02:00.000Z", sections: ["Rates"] }),
        view({ started_at: "2026-12-09T09:00:00.000Z", counted: false, filtered_reason: "bot:slack", sections: ["Posts"] }),
        view({ pitch_id: "other", started_at: "2026-12-09T10:00:00.000Z" }),
      ],
      NOW,
    );
    assert.equal(row!.line, "Opened 3 times · last Tue 14:02 · US · desktop · looked at Rates and Audience");
    assert.equal(row!.opens, 3);
    assert.equal(row!.path, "/k/maya.eats/glossier-7fk2qm9xt4hab");
    assert.equal(row!.visits.length, 3, "tap a row → each counted visit");
    assert.ok(!("visitor_hash" in row!.visits[0]!), "visitor hash never leaves the server");
  });

  it("singular, no sections, older than a week, never opened", () => {
    assert.equal(summarizePitches("m", [pitch], [view({ started_at: "2026-11-20T08:00:00.000Z", country: null })], NOW)[0]!.line, "Opened once · last Nov 20 · desktop");
    assert.equal(summarizePitches("m", [pitch], [], NOW)[0]!.line, "Not opened yet");
    assert.equal(formatLastOpened("2026-12-08T14:02:00.000Z", NOW, "America/Chicago"), "Tue 08:02");
  });

  it("loadOwnerPitches: null without SQL (Pitches tab hidden), rows with it", async () => {
    setPitchStoreForTests(null);
    assert.equal(await loadOwnerPitches("u1", "m", NOW), null);
    const store = createMemoryPitchStore();
    await store.insertPitch("u1", { brand_name: "A", note: null, valid_until: null }, "a-abcdefghijkm", NOW.toISOString());
    setPitchStoreForTests(store);
    assert.equal((await loadOwnerPitches("u1", "m", NOW))?.length, 1);
  });

  it("the Pitches tab only renders when pitch rows are loaded", () => {
    assert.deepEqual(shellTabs({ pitches: false }).map((t) => t.id), ["today", "insights"]);
    assert.deepEqual(shellTabs({ pitches: true }).map((t) => t.id), ["today", "insights", "pitches"]);
    const workspace = readFileSync(join(process.cwd(), "components/owner-workspace.tsx"), "utf8");
    assert.match(workspace, /shellTabs\(\{ pitches: pitches != null \}\)/);
  });
});
