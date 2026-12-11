import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createMemoryHistoryStore, setHistoryStoreForTests } from "./history-store";
import {
  buildOwnerHistory,
  EMPTY_OWNER_HISTORY,
  followersChange,
  followersSeries,
  formatMonthRange,
  ownerTokenStatus,
  tokenBanner,
} from "./owner-history";
import { loadOwnerHistory } from "./owner-history-load";
import { closeMonth, type AccountDaily } from "./snapshots";

function daily(day: string, followers: number | null, reach: number | null = 100): AccountDaily {
  return {
    user_id: "u1", day, source: "poll", fetched_at: "2026-12-01T00:00:00.000Z",
    followers, reach, views: null, accounts_engaged: null, total_interactions: null,
    likes: null, comments: null, saves: null, shares: null, profile_links_taps: null,
  };
}

afterEach(() => setHistoryStoreForTests(undefined));

describe("owner History view data", () => {
  it("followers over time: calendar gaps are null, never estimated", () => {
    const series = followersSeries([daily("2026-11-01", 1000), daily("2026-11-04", 1010), daily("2026-11-02", null)]);
    assert.deepEqual(series, [
      { day: "2026-11-01", followers: 1000 },
      { day: "2026-11-02", followers: null },
      { day: "2026-11-03", followers: null },
      { day: "2026-11-04", followers: 1010 },
    ]);
    assert.deepEqual(followersSeries([daily("2026-11-01", null)]), []);
  });

  it("monthly rows: newest first, date range shown, partial months labelled with day counts", () => {
    const rows = [daily("2026-10-15", 900), ...Array.from({ length: 30 }, (_, i) => daily(`2026-11-${String(i + 1).padStart(2, "0")}`, 1000 + i))];
    const now = new Date("2026-12-03T01:00:00Z");
    const october = closeMonth({ userId: "u1", month: "2026-10-01", daily: rows, media: [], historyStartedAt: "2026-10-15T00:00:00Z", now });
    const november = closeMonth({ userId: "u1", month: "2026-11-01", daily: rows, media: [], historyStartedAt: "2026-10-15T00:00:00Z", now });
    const history = buildOwnerHistory({ daily: rows, monthly: [october, november], historyStartedAt: "2026-10-15T00:00:00Z" });
    assert.deepEqual(history.dailyRange, { from: "2026-10-15", to: "2026-11-30" });
    assert.deepEqual(
      history.months.map((m) => [m.month, m.label, m.from, m.to, m.partial, m.daysWithData, m.daysInMonth]),
      [
        ["2026-11-01", "Nov 2026", "2026-11-01", "2026-11-30", false, 30, 30],
        ["2026-10-01", "Oct 2026", "2026-10-01", "2026-10-31", true, 1, 31],
      ],
    );
    assert.equal(history.months[0]?.followersStart, 1000);
    assert.equal(history.months[0]?.followersEnd, 1029);
    assert.equal(history.months[1]?.engagementRate, null, "no posts → no Engagement rate, not 0");
  });

  it("loader: no SQL → empty history; with SQL → stored rows and token status", async () => {
    setHistoryStoreForTests(null);
    assert.deepEqual(await loadOwnerHistory("u1", new Date()), { history: EMPTY_OWNER_HISTORY, storedTokenStatus: null });

    const store = createMemoryHistoryStore([
      {
        id: "u1", ig_user_id: "ig", handle: "h", followers: 1, token_encrypted: "x", token_expires_at: null,
        token_refreshed_at: null, token_status: "dead", last_snapshot_at: null,
        history_started_at: "2026-11-01T00:00:00.000Z", disconnected_at: null,
      },
    ]);
    await store.upsertDaily([daily("2026-12-01", 1200), daily("2026-12-02", 1201)]);
    setHistoryStoreForTests(store);
    const loaded = await loadOwnerHistory("u1", new Date("2026-12-10T00:00:00Z"));
    assert.equal(loaded.storedTokenStatus, "dead");
    assert.equal(loaded.history.followers.length, 2);

    setHistoryStoreForTests({ ...store, monthlyRows: () => Promise.reject(new Error("relation does not exist")) });
    assert.deepEqual((await loadOwnerHistory("u1", new Date())).history, EMPTY_OWNER_HISTORY, "pre-migration → empty");
  });
});

describe("token status banner", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  it("uses stored status, else derives from expiry with the cron rule", () => {
    assert.equal(ownerTokenStatus({ stored: "dead", tokenExpiresAt: null, now }), "dead");
    assert.equal(ownerTokenStatus({ stored: null, tokenExpiresAt: "2026-12-09T00:00:00Z", now }), "dead");
    assert.equal(ownerTokenStatus({ stored: null, tokenExpiresAt: "2026-12-20T00:00:00Z", now }), "expiring");
    assert.equal(ownerTokenStatus({ stored: null, tokenExpiresAt: "2027-02-01T00:00:00Z", now }), "ok");
    assert.equal(ownerTokenStatus({ stored: null, tokenExpiresAt: null, now }), "ok", "seed/demo: no banner");
  });
  it("ok → no banner; expiring and dead → Reconnect copy", () => {
    assert.equal(tokenBanner("ok"), null);
    assert.equal(tokenBanner("expiring")?.status, "expiring");
    assert.match(tokenBanner("dead")!.body, /Days without data stay empty/);
  });
  it("owner chrome wires the banner and a History segment; Reconnect posts /auth/instagram", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    const banner = read("components/token-status-banner.tsx");
    assert.match(banner, /action="\/auth\/instagram" method="post"/);
    assert.match(banner, /RECONNECT_INSTAGRAM_ACTION/);
    assert.match(read("components/owner-nav.tsx"), /SegmentedControl\.Item value="history">History/);
    const workspace = read("components/owner-workspace.tsx");
    assert.match(workspace, /<TokenStatusBanner banner=\{tokenBanner\} \/>/);
    assert.match(workspace, /<OwnerHistoryView history=\{history\} \/>/);
    const view = read("components/owner-history.tsx");
    assert.match(view, /Partial/);
    assert.match(view, /formatDayRange/);
    assert.doesNotMatch(view, /Math\.random|EXAMPLE/);
  });

  it("dead banner title does not repeat the button label", () => {
    assert.notEqual(tokenBanner("dead")!.title, "Reconnect Instagram");
  });
});

describe("History view polish (seen in the browser)", () => {
  it("compact month range and a followers change built only from stored values", () => {
    assert.equal(formatMonthRange("2026-11-01", "2026-11-30"), "Nov 1–30, 2026");
    assert.deepEqual(
      followersChange([
        { day: "a", followers: null },
        { day: "b", followers: 100 },
        { day: "c", followers: null },
        { day: "d", followers: 130 },
      ]),
      { first: 100, last: 130, delta: 30 },
    );
    assert.equal(followersChange([{ day: "a", followers: 5 }]), null);
  });

  it("sample history is demo/preview only and shows a partial month with a gap", async () => {
    const { sampleOwnerHistory } = await import("./seed-history");
    const sample = sampleOwnerHistory(new Date("2026-12-10T12:00:00Z"));
    assert.ok(sample.followers.some((p) => p.followers == null), "gap kept");
    assert.ok(sample.months.length >= 2 && sample.months.every((m) => m.partial || m.daysWithData === m.daysInMonth));
    const page = readFileSync(join(process.cwd(), "app/insights/page.tsx"), "utf8");
    assert.match(page, /const previewOnly = !hasLiveAuthSecrets/);
    assert.match(page, /previewOnly && historyParam === "sample"/);
    assert.match(page, /previewOnly && \(token === "expiring" \|\| token === "dead"\)/);
  });

  it("phones get stacked month blocks, desktop the table", () => {
    const view = readFileSync(join(process.cwd(), "components/owner-history.tsx"), "utf8");
    assert.match(view, /md:hidden/);
    assert.match(view, /hidden overflow-x-auto p-3 md:block/);
  });
});
