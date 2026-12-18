/**
 * Archived or past-its-date pitch link → "This link has expired" (Randy, 2026-12-13 and 2026-12-17;
 * Product Designer's spec): each state, the copy rules, 410 through the worker, never counted as an open.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { pitchExpiredBody, pitchExpiredButton, PITCH_EXPIRED_NAME_MAX, PITCH_EXPIRED_WORD_MAX } from "./copy";
import { EMPTY_AUDIENCE, writeGraphSnapshot, type GraphSnapshot } from "./graph-store";
import { setHiddenKitNamespaceForTests, type HiddenKitNamespace } from "./hidden-kit-kv";
import { recordBeacon } from "./pitch-beacon";
import { loadPitchPage, pitchPastValidUntil } from "./pitch-page";
import { createMemoryPitchStore, setPitchStoreForTests, type MemoryPitchStore } from "./pitches";
import { setResponseStatus, withResponseStatus } from "./response-status";
import type { User } from "./schema";
import { DEMO_HANDLE, seedMedia, seedUser } from "./seed";
import { resetSqlStoreForTests, setSqlStoreForTests } from "./sql-store";

const NOW = "2026-12-13T12:00:00.000Z";
const SLUG = "glossier-7fk2qm9xt4hab";
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function memoryKv(): HiddenKitNamespace {
  const data = new Map<string, string>();
  return {
    async get(key) {
      return data.get(key) ?? null;
    },
    async put(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
  };
}

function liveUser(partial: Partial<User> = {}): User {
  return {
    id: "5b1c1b7e-3a0e-4c1e-9d55-1f0c2e7a9b77",
    ig_user_id: "17841400000000077",
    handle: "chris.cooks",
    name: "Chris",
    avatar_r2_key: null,
    followers: 1200,
    media_count: 3,
    token_encrypted: null,
    refresh_encrypted: null,
    token_expires_at: null,
    connected_at: "2026-10-01T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "BUSINESS",
    disclosure_version: 1,
    ...partial,
  };
}

function snapshotOf(user: User): GraphSnapshot {
  return {
    user,
    media: seedMedia.slice(0, 3).map((row, i) => ({ ...row, id: `00000000-0000-4000-8000-00000000077${i}`, user_id: user.id })),
    reach_series: [],
    audience: EMPTY_AUDIENCE,
    polled_at: NOW,
  };
}

describe("expired pitch link copy", () => {
  it("names the creator; over 24 characters or a word over 11 the button says See their kit; names ending in s take ’s", () => {
    assert.equal(
      pitchExpiredBody("Noor Haddad"),
      "This pitch from Noor Haddad is no longer available. Their kit is still live, with this week’s numbers.",
    );
    // Body never says the creator closed it (untrue for a pitch past its date).
    assert.doesNotMatch(pitchExpiredBody("Noor Haddad"), /closed/);
    assert.equal(pitchExpiredButton("Noor Haddad"), "See Noor Haddad’s kit");
    assert.equal(pitchExpiredButton("Chris"), "See Chris’s kit");
    const exactly = "Ab Cdefghij Klmnopq Rstu"; // 24 characters, no word over the word limit
    assert.equal(Array.from(exactly).length, PITCH_EXPIRED_NAME_MAX);
    assert.equal(pitchExpiredButton(exactly), `See ${exactly}’s kit`);
    // A long unbroken word would wrap the 320px button to three lines (QA): See their kit instead.
    assert.equal(pitchExpiredButton("AlexandraMontgomeryFitzg"), "See their kit");
    assert.equal(pitchExpiredButton("W".repeat(PITCH_EXPIRED_WORD_MAX)), `See ${"W".repeat(PITCH_EXPIRED_WORD_MAX)}’s kit`);
    assert.equal(pitchExpiredButton("W".repeat(PITCH_EXPIRED_WORD_MAX + 1)), "See their kit");
    assert.equal(pitchExpiredButton("Ana Montgomery-Fitz"), "See Ana Montgomery-Fitz’s kit"); // hyphens break lines
    assert.equal(pitchExpiredButton("Christopher"), "See Christopher’s kit");
    const long = "Alexandra Montgomery-Fitzgerald";
    assert.ok(long.length > PITCH_EXPIRED_NAME_MAX);
    assert.equal(pitchExpiredButton(long), "See their kit");
    const at24 = `${"A".repeat(10)} ${"B".repeat(10)} ab`;
    assert.equal(Array.from(at24).length, 24);
    assert.equal(pitchExpiredButton(at24), `See ${at24}’s kit`);
    assert.equal(pitchExpiredButton(`${at24}c`), "See their kit"); // 25
    assert.equal(pitchExpiredButton("Zoë Ångström-Øvergaard ü"), "See Zoë Ångström-Øvergaard ü’s kit", "counts characters, not bytes"); // 24
    assert.match(pitchExpiredBody(long), /^This pitch from Alexandra Montgomery-Fitzgerald is no longer available\./);
    // ’s rule: names ending in s (or S) still take ’s, never a bare apostrophe; curly, never straight.
    assert.equal(pitchExpiredButton("James"), "See James’s kit");
    assert.equal(pitchExpiredButton("ROSS"), "See ROSS’s kit");
    assert.equal(pitchExpiredButton("@chris"), "See @chris’s kit"); // no display name → @handle
    assert.doesNotMatch(pitchExpiredButton("James"), /s’ kit|'/);
  });
});

describe("expired pitch link states", () => {
  let store: MemoryPitchStore;

  beforeEach(() => {
    store = createMemoryPitchStore();
    setPitchStoreForTests(store);
    setHiddenKitNamespaceForTests(memoryKv());
    setSqlStoreForTests(null);
  });
  afterEach(() => {
    setPitchStoreForTests(undefined);
    setHiddenKitNamespaceForTests(undefined);
    resetSqlStoreForTests();
  });

  it("archived + kit live → expired (kit, no pitch); unarchived → the pitch page again", async () => {
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: null, valid_until: null }, SLUG, NOW);
    await store.archivePitch(seedUser.id, pitch!.id, NOW);
    const expired = await loadPitchPage(DEMO_HANDLE, SLUG);
    assert.ok(expired);
    assert.equal(expired.pitch, null);
    assert.equal(expired.kit.user.handle, DEMO_HANDLE);

    await store.unarchivePitch(seedUser.id, pitch!.id);
    assert.equal((await loadPitchPage(DEMO_HANDLE, SLUG))?.pitch?.id, pitch!.id);
  });

  it("archived + kit offline (disconnected) or deleted → the missing-kit 404, no hint a pitch existed", async () => {
    const user = liveUser();
    assert.equal(await writeGraphSnapshot(snapshotOf(user)), true);
    const pitch = await store.insertPitch(user.id, { brand_name: "Glossier", note: null, valid_until: null }, SLUG, NOW);
    await store.archivePitch(user.id, pitch!.id, NOW);
    assert.equal((await loadPitchPage(user.handle, SLUG))?.pitch, null, "kit live → expired page");

    assert.equal(await writeGraphSnapshot(snapshotOf(liveUser({ disconnected_at: NOW }))), true);
    assert.equal(await loadPitchPage(user.handle, SLUG), null, "kit offline → 404");
    assert.equal(await loadPitchPage("nobody.here", SLUG), null, "no kit → 404");
  });

  it("past its valid-until day + kit live → expired; a later date (or none) → the pitch page", async () => {
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: null, valid_until: "2026-12-12" }, SLUG, NOW);
    const expired = await loadPitchPage(DEMO_HANDLE, SLUG, new Date(NOW));
    assert.ok(expired);
    assert.equal(expired.pitch, null);
    assert.equal(expired.kit.user.handle, DEMO_HANDLE);

    // The owner moves the date on: the pitch page again.
    await store.updatePitch(seedUser.id, pitch!.id, { brand_name: "Glossier", note: null, valid_until: "2026-12-13" });
    assert.equal((await loadPitchPage(DEMO_HANDLE, SLUG, new Date(NOW)))?.pitch?.id, pitch!.id, "valid all of its last day");
    await store.updatePitch(seedUser.id, pitch!.id, { brand_name: "Glossier", note: null, valid_until: null });
    assert.equal((await loadPitchPage(DEMO_HANDLE, SLUG, new Date(NOW)))?.pitch?.id, pitch!.id, "no date → never expires");
  });

  it("past its date + kit offline or deleted → the missing-kit 404", async () => {
    const user = liveUser();
    assert.equal(await writeGraphSnapshot(snapshotOf(user)), true);
    await store.insertPitch(user.id, { brand_name: "Glossier", note: null, valid_until: "2026-12-01" }, SLUG, NOW);
    assert.equal((await loadPitchPage(user.handle, SLUG, new Date(NOW)))?.pitch, null, "kit live → expired page");
    assert.equal(await writeGraphSnapshot(snapshotOf(liveUser({ disconnected_at: NOW }))), true);
    assert.equal(await loadPitchPage(user.handle, SLUG, new Date(NOW)), null, "kit offline → 404");
  });

  it("slug never existed → 404, unchanged", async () => {
    assert.equal(await loadPitchPage(DEMO_HANDLE, SLUG), null);
  });

  it("never counted as an open: no beacon on the page, and the beacon endpoint stores nothing", async () => {
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: null, valid_until: null }, SLUG, NOW);
    await store.archivePitch(seedUser.id, pitch!.id, NOW);
    const request = new Request(`https://pitchkit.app/api/v/${SLUG}`, {
      method: "POST",
      headers: {
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "cf-connecting-ip": "203.0.113.9",
        origin: "https://pitchkit.app",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({ event: "open", visible_ms: 5000, sections: [] }),
    });
    const outcome = await recordBeacon(request, SLUG, new Date(NOW), {
      store,
      salt: async () => "salt",
      rate: async () => true,
      ownerMarked: async () => false,
    });
    assert.equal(outcome, "untracked");
    assert.equal(store.views.size, 0);
    assert.deepEqual(await store.viewsForUser(seedUser.id), []);

    // The expired branch returns before the beacon can mount.
    const page = read("app/k/[handle]/[slug]/page.tsx");
    const expiredBranch = page.slice(page.indexOf("if (!pitch) {"), page.indexOf("const followerHistory"));
    assert.match(expiredBranch, /<PitchLinkExpired /);
    assert.doesNotMatch(expiredBranch, /PitchBeacon/);
    assert.doesNotMatch(read("components/pitch-link-expired.tsx"), /PitchBeacon|use client|sendBeacon|fetch\(/);
  });
});

describe("past its valid-until date (12:00 UTC the day after)", () => {
  it("the pitch through 11:59:59.999 UTC the day after; expired from 12:00:00 UTC; no date never", () => {
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-01-31T00:00:00.000Z")), false);
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-01-31T23:59:59.999Z")), false);
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-02-01T00:00:00.000Z")), false, "Jan 31 is not over everywhere yet");
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-02-01T11:59:59.000Z")), false);
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-02-01T11:59:59.999Z")), false);
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-02-01T12:00:00.000Z")), true);
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-02-03T00:00:00.000Z")), true);
    // A brand in UTC−12 is still on Jan 31 until 12:00 UTC Feb 1: still the pitch.
    assert.equal(pitchPastValidUntil("2027-01-31", new Date("2027-01-31T23:30:00-12:00")), false);
    // Year end, month end, leap day.
    assert.equal(pitchPastValidUntil("2026-12-31", new Date("2027-01-01T11:59:59.999Z")), false);
    assert.equal(pitchPastValidUntil("2026-12-31", new Date("2027-01-01T12:00:00.000Z")), true);
    assert.equal(pitchPastValidUntil("2028-02-28", new Date("2028-02-29T12:00:00.000Z")), true);
    assert.equal(pitchPastValidUntil(null, new Date("2099-01-01T00:00:00.000Z")), false);
    assert.equal(pitchPastValidUntil("not-a-day", new Date("2099-01-01T00:00:00.000Z")), false);
  });
});

describe("expired pitch link page contract", () => {
  const page = read("app/k/[handle]/[slug]/page.tsx");
  /** Code only: the doc comments name what the page must never show. */
  const view = read("components/pitch-link-expired.tsx").replace(/\/\*[\s\S]*?\*\//g, "");

  it("410 through the worker, noindex, default share card and this page's title only", () => {
    assert.match(page, /if \(!pitch\) \{\s*setResponseStatus\(410\);/);
    assert.match(page, /if \(!page\.pitch\) return EXPIRED_METADATA;/);
    const meta = page.slice(page.indexOf("const EXPIRED_METADATA"), page.indexOf("/** One lookup"));
    assert.match(meta, /robots: NOINDEX/);
    assert.match(meta, /images: \[\{ url: OG_DEFAULT_PATH/);
    assert.doesNotMatch(meta, /brand_name|kitShareMetadata|note|quote|description/);
    assert.match(read("worker.ts"), /withResponseStatus\(\(\) => handler\.fetch\(request, env, ctx\)\)/);
  });

  it("never the brand, the offer or the price; one heading; button first after the skip link; nothing animates", () => {
    assert.doesNotMatch(view, /brandName|brand_name|\.note|quote|rates|price/);
    assert.equal(view.match(/<h[1-6][\s>]/g)?.length, 1);
    const afterSkip = view.slice(view.indexOf("<SkipLink"), view.indexOf("<Button"));
    assert.doesNotMatch(afterSkip, /<a |<TextLink|<Button|href=/);
    assert.match(view, /render=\{<a href=\{kitHref\} \/>\}/);
    assert.match(view, /data-theme="paper"/);
    assert.doesNotMatch(view, /animate|transition|marquee|motion/);
  });
});

describe("410 ordering guarantee", () => {
  it("no loading.tsx, template or Suspense above the pitch page, so it renders in the shell before headers go out", () => {
    for (const file of ["app/loading.tsx", "app/template.tsx", "app/k/loading.tsx", "app/k/[handle]/loading.tsx", "app/k/[handle]/[slug]/loading.tsx", "app/k/layout.tsx", "app/k/[handle]/layout.tsx", "app/k/[handle]/[slug]/layout.tsx", "app/k/[handle]/template.tsx", "app/k/[handle]/[slug]/template.tsx"]) {
      assert.equal(existsSync(join(process.cwd(), file)), false, `${file} would stream the page after the status is sent`);
    }
    for (const file of ["app/layout.tsx", "app/k/[handle]/[slug]/page.tsx", "components/pitch-link-expired.tsx"]) {
      assert.doesNotMatch(read(file), /<Suspense|from "react".*Suspense/, file);
    }
    // The call sits in the page body before it returns, not in a child component or after an await in JSX.
    assert.match(read("app/k/[handle]/[slug]/page.tsx"), /if \(!pitch\) \{\s*setResponseStatus\(410\);\s*return \(/);
  });
});

describe("response status override", () => {
  it("keeps every header: content-type, cache-control, vary and each Set-Cookie", async () => {
    const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", vary: "rsc" });
    headers.append("set-cookie", "a=1; Path=/");
    headers.append("set-cookie", "b=2; Path=/; HttpOnly");
    const res = await withResponseStatus(async () => {
      setResponseStatus(410);
      return new Response("body", { status: 200, headers });
    });
    assert.equal(res.status, 410);
    assert.deepEqual([...res.headers], [...headers]);
    assert.deepEqual(res.headers.getSetCookie(), ["a=1; Path=/", "b=2; Path=/; HttpOnly"]);
  });

  it("a rendered 200 becomes 410 when the page asks; anything else passes through; no scope → no-op", async () => {
    const ok = await withResponseStatus(async () => {
      await Promise.resolve();
      setResponseStatus(410);
      return new Response("<h1>x</h1>", { status: 200, headers: { "content-type": "text/html" } });
    });
    assert.equal(ok.status, 410);
    assert.equal(ok.headers.get("content-type"), "text/html");
    assert.equal(await ok.text(), "<h1>x</h1>");

    const redirect = await withResponseStatus(async () => {
      setResponseStatus(410);
      return new Response(null, { status: 307, headers: { location: "/signin" } });
    });
    assert.equal(redirect.status, 307);

    assert.equal((await withResponseStatus(async () => new Response("ok"))).status, 200);
    setResponseStatus(410); // outside any request scope: nothing to do, nothing thrown
  });

  it("concurrent requests keep their own status", async () => {
    const [a, b] = await Promise.all([
      withResponseStatus(async () => {
        await new Promise((r) => setTimeout(r, 5));
        setResponseStatus(410);
        return new Response("a");
      }),
      withResponseStatus(async () => {
        await new Promise((r) => setTimeout(r, 1));
        return new Response("b");
      }),
    ]);
    assert.equal(a.status, 410);
    assert.equal(b.status, 200);
  });
});
