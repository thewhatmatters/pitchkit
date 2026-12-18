import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import {
  detectBot,
  deviceFromUa,
  handleBeacon,
  parseBeaconBody,
  recordBeacon,
  visitorHash,
} from "./pitch-beacon";
import { summarizePitches } from "./pitch-views";
import { kvSaltSource, SALT_TTL_SECONDS } from "./pitch-salt";
import { setHiddenKitNamespaceForTests } from "./hidden-kit-kv";
import { markOwnerBrowser } from "./pitch-owner-mark";
import { createMemoryPitchStore, INSERT_VIEW_SQL, TOUCH_VISIT_SQL, type MemoryPitchStore, type Pitch } from "./pitches";
import { SESSION_COOKIE } from "./session";

const SALT = "test-only-daily-salt";
const fixedSalt = async () => SALT;
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const T0 = new Date("2026-12-08T14:02:00.000Z");

function at(base: Date, ms: number): Date {
  return new Date(base.getTime() + ms);
}

function beacon(
  body: object,
  opts: { ua?: string; ip?: string; cookie?: string; origin?: string; country?: string; bare?: boolean } = {},
): Request {
  if (opts.bare) {
    return new Request("https://pitchkit.app/api/v/glossier-7fk2qm9xt4hab", {
      method: "POST",
      headers: { "user-agent": opts.ua ?? CHROME_MAC, "cf-connecting-ip": opts.ip ?? "203.0.113.7" },
      body: JSON.stringify(body),
    });
  }
  const headers = new Headers({
    "user-agent": opts.ua ?? CHROME_MAC,
    "cf-connecting-ip": opts.ip ?? "203.0.113.7",
    "cf-ipcountry": opts.country ?? "US",
    "content-type": "text/plain",
    origin: opts.origin ?? "https://pitchkit.app",
    "sec-fetch-site": opts.origin && opts.origin !== "https://pitchkit.app" ? "cross-site" : "same-origin",
  });
  if (opts.cookie) headers.set("cookie", opts.cookie);
  return new Request("https://pitchkit.app/api/v/glossier-7fk2qm9xt4hab", { method: "POST", headers, body: JSON.stringify(body) });
}

const open = { event: "open", visible_ms: 3200, sections: [], referrer: "https://mail.google.com/mail/u/0/" };

describe("bot filter and device", () => {
  it("flags link previews, email scanners, crawlers, headless, HTTP clients, empty UA", () => {
    for (const ua of [
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "WhatsApp/2.23.20.0",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
      "Twitterbot/1.0",
      "TelegramBot (like TwitterBot)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36",
      "curl/8.4.0",
      "python-requests/2.31.0",
      "Mozilla/4.0 (compatible; ms-office; MSOffice 16)",
      "Proofpoint URL Defense",
      "Mimecast Safe Links",
      "",
    ]) {
      assert.ok(detectBot(ua), `bot: ${ua}`);
    }
    assert.equal(detectBot(CHROME_MAC), null);
    assert.equal(detectBot(IPHONE), null);
    assert.equal(detectBot("Mozilla/5.0 (Linux; Android 9; CUBOT X19) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"), null);
    assert.equal(detectBot("Slackbot 1.0"), "bot:slack");
  });

  it("device type", () => {
    assert.equal(deviceFromUa(CHROME_MAC), "desktop");
    assert.equal(deviceFromUa(IPHONE), "mobile");
    assert.equal(deviceFromUa("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), "tablet");
  });
});

describe("visitor hash", () => {
  it("salt: random, stored 48h in KV, stable within the day, never minted for another day, none without KV", async () => {
    const data = new Map<string, { value: string; ttl?: number }>();
    setHiddenKitNamespaceForTests({
      async get(key) { return data.get(key)?.value ?? null; },
      async put(key, value, options) { data.set(key, { value, ttl: options?.expirationTtl }); },
    });
    try {
      const today = kvSaltSource("route", () => T0);
      const a = await today("2026-12-08");
      assert.match(a!, /^[0-9a-f]{64}$/);
      assert.equal(await today("2026-12-08"), a);
      assert.equal(data.get("pitch-salt:2026-12-08")?.ttl, SALT_TTL_SECONDS);
      assert.equal(await today("2026-12-07"), null, "a past day's salt is never recreated");
      const tomorrow = kvSaltSource("route", () => at(T0, 86_400_000));
      assert.notEqual(await tomorrow("2026-12-09"), a);
      assert.equal(await today("2026-12-08"), a);
      setHiddenKitNamespaceForTests(null);
      assert.equal(await today("2026-12-08"), null);
    } finally {
      setHiddenKitNamespaceForTests(undefined);
    }
  });

  it("hash changes with the salt and with the pitch; never contains the IP", async () => {
    const a = await visitorHash("203.0.113.7", CHROME_MAC, "p1", "s1");
    assert.equal(a, await visitorHash("203.0.113.7", CHROME_MAC, "p1", "s1"));
    assert.notEqual(a, await visitorHash("203.0.113.7", CHROME_MAC, "p2", "s1"));
    assert.notEqual(a, await visitorHash("203.0.113.7", CHROME_MAC, "p1", "s2"));
    assert.match(a, /^[0-9a-f]{64}$/);
  });

  it("body: known sections only; referrer host, not our own host", () => {
    const parsed = parseBeaconBody(
      JSON.stringify({ event: "heartbeat", visible_ms: 15000, sections: ["Audience", "Audience", "<script>"], referrer: "https://pitchkit.app/x" }),
      "pitchkit.app",
    );
    assert.deepEqual(parsed, { event: "heartbeat", visible_ms: 15000, sections: ["Audience"], referrer_host: null });
    assert.equal(parseBeaconBody("{", "pitchkit.app"), null);
    assert.equal(parseBeaconBody(JSON.stringify({ event: "x" }), "pitchkit.app"), null);
  });
});

describe("POST /api/v/[slug]", () => {
  let store: MemoryPitchStore;
  let pitch: Pitch;
  const allow = async () => true;
  const deps = () => ({ store, salt: fixedSalt, rate: allow });

  beforeEach(async () => {
    store = createMemoryPitchStore();
    pitch = (await store.insertPitch("u1", { brand_name: "Glossier", note: null, valid_until: null }, "glossier-7fk2qm9xt4hab", T0.toISOString()))!;
  });

  it("counts an open after 3s, merges heartbeats within 30 minutes, adds dwell + sections", async () => {
    assert.equal(await recordBeacon(beacon(open), pitch.slug, T0, deps()), "counted");
    assert.equal(
      await recordBeacon(beacon({ event: "heartbeat", visible_ms: 15000, sections: ["Audience"] }), pitch.slug, at(T0, 15_000), deps()),
      "merged",
    );
    assert.equal(
      await recordBeacon(beacon({ event: "leave", visible_ms: 4000, sections: ["Rates"] }), pitch.slug, at(T0, 19_000), deps()),
      "merged",
    );
    const rows = [...store.views.values()];
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.dwell_ms, 3200 + 15000 + 4000);
    assert.deepEqual([...rows[0]!.sections].sort(), ["Audience", "Rates"]);
    assert.equal(rows[0]!.country, "US");
    assert.equal(rows[0]!.device, "desktop");
    assert.equal(rows[0]!.referrer_host, "mail.google.com");
    assert.equal(rows[0]!.counted, true);
    assert.doesNotMatch(JSON.stringify(rows), /203\.0\.113\.7/, "no raw IP stored");
  });

  it("same visitor after 30 minutes idle is a new visit; a different visitor is a new visit", async () => {
    await recordBeacon(beacon(open), pitch.slug, T0, deps());
    assert.equal(await recordBeacon(beacon(open), pitch.slug, at(T0, 31 * 60_000), deps()), "counted");
    assert.equal(await recordBeacon(beacon(open, { ip: "198.51.100.9", ua: IPHONE }), pitch.slug, at(T0, 32 * 60_000), deps()), "counted");
    assert.equal([...store.views.values()].filter((v) => v.counted).length, 3);
  });

  it("visitor_hash is nulled on visits past the merge window", async () => {
    await recordBeacon(beacon(open), pitch.slug, T0, deps());
    await recordBeacon(beacon(open, { ip: "198.51.100.9" }), pitch.slug, at(T0, 31 * 60_000), deps());
    const rows = [...store.views.values()].sort((a, b) => a.started_at.localeCompare(b.started_at));
    assert.equal(rows[0]!.visitor_hash, null);
    assert.match(rows[1]!.visitor_hash!, /^[0-9a-f]{64}$/);
  });

  it("a visit that crosses UTC midnight counts once (yesterday's salt still merges)", async () => {
    const salts: Record<string, string> = { "2026-12-08": "salt-a", "2026-12-09": "salt-b" };
    const salt = async (day: string) => salts[day] ?? null;
    const late = new Date("2026-12-08T23:58:00.000Z");
    const d = { store, salt, rate: allow };
    assert.equal(await recordBeacon(beacon(open), pitch.slug, late, d), "counted");
    assert.equal(await recordBeacon(beacon({ event: "heartbeat", visible_ms: 15000 }), pitch.slug, at(late, 3 * 60_000), d), "merged");
    assert.equal(await recordBeacon(beacon({ event: "leave", visible_ms: 5000 }), pitch.slug, at(late, 4 * 60_000), d), "merged");
    assert.equal(store.views.size, 1);
    assert.equal([...store.views.values()][0]!.dwell_ms, 3200 + 15000 + 5000);
  });

  it("past its valid-until (12:00 UTC the day after): open untracked; a visit open across it stops adding dwell; before it, tracked", async () => {
    const dated = (await store.insertPitch("u1", { brand_name: "Glossier", note: null, valid_until: "2026-12-08" }, "glossier-dated2qm9xt4h", T0.toISOString()))!;
    const salts: Record<string, string> = { "2026-12-08": "salt-a", "2026-12-09": "salt-b" };
    const d = { store, salt: async (day: string) => salts[day] ?? null, rate: allow };
    // The last valid day and the morning after (UTC) are still tracked, up to 11:59:59.999 UTC.
    assert.equal(await recordBeacon(beacon(open, { ip: "198.51.100.8" }), dated.slug, new Date("2026-12-08T20:00:00.000Z"), d), "counted");
    const late = new Date("2026-12-09T11:50:00.000Z");
    assert.equal(await recordBeacon(beacon(open), dated.slug, late, d), "counted");
    assert.equal(await recordBeacon(beacon({ event: "heartbeat", visible_ms: 15000 }), dated.slug, new Date("2026-12-09T11:59:59.999Z"), d), "merged");
    // From 12:00:00 UTC the day after: heartbeats and leave add nothing.
    const boundary = new Date("2026-12-09T12:00:00.000Z");
    assert.equal(await recordBeacon(beacon({ event: "heartbeat", visible_ms: 15000 }), dated.slug, boundary, d), "untracked");
    assert.equal(await recordBeacon(beacon({ event: "leave", visible_ms: 5000 }), dated.slug, at(boundary, 60_000), d), "untracked");
    const rows = [...store.views.values()].filter((v) => v.pitch_id === dated.id);
    assert.equal(rows.length, 2);
    assert.equal(rows.find((r) => r.started_at === late.toISOString())!.dwell_ms, 3200 + 15000, "no dwell after the boundary");
    // A page loaded under 3 s before the boundary that sends its open after it: not counted, nothing stored.
    assert.equal(await recordBeacon(beacon(open, { ip: "198.51.100.9" }), dated.slug, at(boundary, 2_000), d), "untracked");
    // A direct open on a later day: untracked, nothing stored.
    assert.equal(await recordBeacon(beacon(open, { ip: "198.51.100.10" }), dated.slug, new Date("2026-12-20T12:00:00.000Z"), d), "untracked");
    assert.equal([...store.views.values()].filter((v) => v.pitch_id === dated.id).length, 2);
  });

  it("heartbeat or leave with no live visit is dropped, never a new open", async () => {
    assert.equal(await recordBeacon(beacon({ event: "heartbeat", visible_ms: 15000 }), pitch.slug, T0, deps()), "no_visit");
    assert.equal(await recordBeacon(beacon({ event: "leave", visible_ms: 15000 }), pitch.slug, T0, deps()), "no_visit");
    assert.equal(store.views.size, 0);
  });

  it("concurrent opens from one visitor make one visit", async () => {
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => recordBeacon(beacon(open), pitch.slug, T0, deps())));
    assert.equal(store.views.size, 1);
    assert.equal(outcomes.filter((o) => o === "counted").length, 1);
    assert.equal(outcomes.filter((o) => o === "merged").length, 4);
  });

  it("SQL: opens upsert on the live-visit unique index; heartbeats add dwell atomically", () => {
    const migration = readFileSync(join(process.cwd(), "db/016_pitch_views.sql"), "utf8");
    assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS pitch_views_live_visit_uidx\s+ON pitch_views \(pitch_id, visitor_hash\) WHERE visitor_hash IS NOT NULL;/);
    assert.match(INSERT_VIEW_SQL, /ON CONFLICT \(pitch_id, visitor_hash\) WHERE visitor_hash IS NOT NULL DO UPDATE/);
    assert.match(TOUCH_VISIT_SQL, /dwell_ms = dwell_ms \+ \$3/);
  });

  it("under 3s visible is not a visit", async () => {
    assert.equal(await recordBeacon(beacon({ ...open, visible_ms: 1500 }), pitch.slug, T0, deps()), "too_soon");
    assert.equal(store.views.size, 0);
  });

  it("bots are stored with filtered_reason and counted = false", async () => {
    assert.equal(await recordBeacon(beacon(open, { ua: "Slackbot 1.0 (+https://api.slack.com/robots)" }), pitch.slug, T0, deps()), "filtered");
    const [row] = [...store.views.values()];
    assert.equal(row!.counted, false);
    assert.equal(row!.filtered_reason, "bot:slack");
    const [summary] = summarizePitches("maya.eats", [pitch], [...store.views.values()], T0);
    assert.equal(summary!.opens, 0, "never shown as a view");
  });

  it("owner session cookie: nothing stored", async () => {
    assert.equal(await recordBeacon(beacon(open, { cookie: `${SESSION_COOKIE}=abc` }), pitch.slug, T0, deps()), "owner");
    assert.equal(store.views.size, 0);
  });

  it("opens from an IP where the creator was signed in today are not stored", async () => {
    const data = new Map<string, string>();
    setHiddenKitNamespaceForTests({
      async get(key) { return data.get(key) ?? null; },
      async put(key, value) { data.set(key, value); },
    });
    try {
      await markOwnerBrowser("u1", "203.0.113.7", "route", T0);
      assert.ok([...data.keys()].some((k) => k.startsWith("pitch-owner:u1:")));
      assert.ok(![...data.keys()].some((k) => k.includes("203.0.113.7")), "no bare IP in KV");
      assert.equal(await recordBeacon(beacon(open, { ua: IPHONE }), pitch.slug, at(T0, 60_000), { store, rate: allow }), "owner");
      assert.equal(store.views.size, 0);
      assert.equal(await recordBeacon(beacon(open, { ip: "198.51.100.9" }), pitch.slug, at(T0, 60_000), { store, rate: allow }), "counted");
    } finally {
      setHiddenKitNamespaceForTests(undefined);
    }
  });

  it("archived, unknown, no SQL, no TOKEN_KEY, cross-site: untracked", async () => {
    assert.equal(await recordBeacon(beacon(open), "glossier-zzzzzzzzzzzzz", T0, deps()), "untracked");
    assert.equal(await recordBeacon(beacon(open), pitch.slug, T0, { store: null, salt: fixedSalt, rate: allow }), "untracked");
    assert.equal(await recordBeacon(beacon(open), pitch.slug, T0, { store, salt: async () => null, rate: allow }), "untracked");
    assert.equal(await recordBeacon(beacon(open, { origin: "https://evil.example" }), pitch.slug, T0, deps()), "cross_site");
    await store.archivePitch("u1", pitch.id, T0.toISOString());
    assert.equal(await recordBeacon(beacon(open), pitch.slug, T0, deps()), "untracked");
    assert.equal(store.views.size, 0);
  });

  it("abuse: no Origin/Sec-Fetch-Site/Referer is rejected; Referer of our origin is enough", async () => {
    assert.equal(await recordBeacon(beacon(open, { bare: true }), pitch.slug, T0, deps()), "cross_site");
    const withReferer = new Request("https://pitchkit.app/api/v/glossier-7fk2qm9xt4hab", {
      method: "POST",
      headers: { "user-agent": CHROME_MAC, referer: "https://pitchkit.app/k/m/glossier-7fk2qm9xt4hab" },
      body: JSON.stringify(open),
    });
    assert.equal(await recordBeacon(withReferer, pitch.slug, T0, deps()), "counted");
  });

  it("abuse: rotating user agents from one IP add at most 10 new visits per pitch per day", async () => {
    const counts = new Map<string, number>();
    const rate = async (rule: { name: string; limit: number }, subject: string) => {
      const key = `${rule.name}:${subject}`;
      const n = counts.get(key) ?? 0;
      if (n >= rule.limit) return false;
      counts.set(key, n + 1);
      return true;
    };
    const outcomes = [];
    for (let i = 0; i < 25; i++) {
      outcomes.push(await recordBeacon(beacon(open, { ua: `${CHROME_MAC} x${i}` }), pitch.slug, T0, { store, salt: fixedSalt, rate }));
    }
    assert.equal(outcomes.filter((o) => o === "counted").length, 10);
    assert.equal(outcomes.filter((o) => o === "rate_limited").length, 15);
    assert.equal(store.views.size, 10);
  });

  it("abuse: a refused rate token stores nothing; rows per pitch per day are capped", async () => {
    assert.equal(await recordBeacon(beacon(open), pitch.slug, T0, { store, salt: fixedSalt, rate: async () => false }), "rate_limited");
    assert.equal(store.views.size, 0);
    for (let i = 0; i < 300; i++) {
      await store.insertView({
        pitch_id: pitch.id, user_id: "u1", started_at: T0.toISOString(), last_seen_at: T0.toISOString(), dwell_ms: 0,
        sections: [], country: null, device: null, referrer_host: null, visitor_hash: `h${i}`, counted: false, filtered_reason: "bot:x",
      });
    }
    assert.equal(await recordBeacon(beacon(open, { ip: "198.51.100.1" }), pitch.slug, at(T0, 60_000), deps()), "capped");
  });

  it("the route answers 204 with no cookie and no body", async () => {
    const res = await handleBeacon(beacon(open), pitch.slug);
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(await res.text(), "");
  });
});

describe("beacon client contract", () => {
  const client = readFileSync(join(process.cwd(), "components/pitch-beacon.tsx"), "utf8");
  it("3s visible, 15s heartbeat, sections at 50% for 1s, sendBeacon on leave; no storage or cookies", () => {
    assert.match(client, /OPEN_AFTER_MS = 3000/);
    assert.match(client, /HEARTBEAT_MS = 15000/);
    assert.match(client, /SECTION_DWELL_MS = 1000/);
    assert.match(client, /intersectionRatio >= 0\.5/);
    assert.match(client, /navigator\.sendBeacon/);
    assert.doesNotMatch(client, /localStorage|sessionStorage|document\.cookie/);
  });
});
