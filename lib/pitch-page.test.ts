import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { formatValidUntil, loadPitchPage, pitchTitle } from "./pitch-page";
import { createMemoryPitchStore, setPitchStoreForTests, type MemoryPitchStore } from "./pitches";
import { DEMO_HANDLE, seedUser } from "./seed";

const NOW = "2026-12-10T20:00:00.000Z";

describe("pitch page loader", () => {
  let store: MemoryPitchStore;

  beforeEach(() => {
    store = createMemoryPitchStore();
    setPitchStoreForTests(store);
  });
  afterEach(() => setPitchStoreForTests(undefined));

  it("the kit plus the pitch when the slug belongs to this handle", async () => {
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: "Hi", valid_until: "2027-01-31" }, "glossier-7fk2qm9xt4hab", NOW);
    const page = await loadPitchPage(DEMO_HANDLE, "glossier-7fk2qm9xt4hab", new Date(NOW));
    assert.equal(page?.kit.user.handle, DEMO_HANDLE);
    assert.equal(page?.pitch?.id, pitch!.id);
    assert.equal(pitchTitle(page!.kit, page!.pitch), `${page!.kit.user.name} (@demo) for Glossier`);
  });

  it("archived → pitch null (the expired page: no band, no beacon)", async () => {
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: null, valid_until: null }, "glossier-7fk2qm9xt4hab", NOW);
    await store.archivePitch(seedUser.id, pitch!.id, NOW);
    const page = await loadPitchPage(DEMO_HANDLE, "glossier-7fk2qm9xt4hab");
    assert.ok(page);
    assert.equal(page.pitch, null);
  });

  it("404: unknown slug, another creator's slug, malformed slug, or no SQL", async () => {
    await store.insertPitch("someone-else", { brand_name: "Glossier", note: null, valid_until: null }, "glossier-zzzzzzzzzzzzz", NOW);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-aaaaaaaaaaaaa"), null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-zzzzzzzzzzzzz"), null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "Not A Slug"), null);
    await store.insertPitch(seedUser.id, { brand_name: "A", note: null, valid_until: null }, "a-bcdefghijkmn", NOW);
    setPitchStoreForTests(null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "a-bcdefghijkmn"), null);
  });

  it("valid-until renders the stored day", () => {
    assert.equal(formatValidUntil("2027-01-31"), "Jan 31, 2027");
  });
});

describe("pitch page contract", () => {
  const page = readFileSync(join(process.cwd(), "app/k/[handle]/[slug]/page.tsx"), "utf8");

  it("noindex, Open Graph, Prepared for only on a live pitch", () => {
    assert.match(page, /index: false/);
    assert.match(page, /robots: NOINDEX/);
    // Open Graph + the kit share card (QA KP-7).
    assert.match(page, /\.\.\.kitShareMetadata\(page\.kit, \{/);
    assert.match(page, /<KitProfileLayout/);
    assert.match(page, /pitch=\{\s*pitch\s*\?\s*\{\s*brandName: pitch\.brand_name/);
    assert.match(page, /data-theme=\{PITCHKIT_WMDS_THEME\[kit\.theme\]\}/);
    // Quote for this brand, else the kit's own rates.
    assert.match(page, /pitch\?\.quote \? quoteRates\(pitch\.quote, pitchValidUntil\) : publicRates\(kit\.rate_card\)/);
  });

  it("owner preview (?preview=1 with the owner's session) never mounts the beacon", () => {
    assert.match(page, /const preview = \(await searchParams\)\?\.preview === "1" && session\?\.userId === kit\.user\.id/);
    assert.match(page, /pitch && session == null && !preview \? <PitchBeacon/);
    assert.match(page, /preview \? <PitchPreviewBar \/> : null/);
  });
});

describe("pitch page guessing brake", () => {
  afterEach(() => setPitchStoreForTests(undefined));

  it("rate-limited per salted IP before SQL; no salt (no KV) → 404", async () => {
    const store = createMemoryPitchStore();
    setPitchStoreForTests(store);
    await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: null, valid_until: null }, "glossier-7fk2qm9xt4hab", NOW);
    const subjects: string[] = [];
    let left = 2;
    const guard = {
      ip: "203.0.113.7",
      salt: async () => "s",
      rate: async (_rule: unknown, subject: string) => {
        subjects.push(subject);
        return left-- > 0;
      },
    };
    assert.ok(await loadPitchPage(DEMO_HANDLE, "glossier-7fk2qm9xt4hab", new Date(NOW), guard));
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-aaaaaaaaaaaaa", new Date(NOW), guard), null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-7fk2qm9xt4hab", new Date(NOW), guard), null, "over the limit");
    assert.ok(subjects.every((s) => !s.includes("203.0.113.7")), "no bare IP in rate keys");
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-7fk2qm9xt4hab", new Date(NOW), { ip: "x", salt: async () => null }), null);
  });

  it("the page shares one cached lookup between metadata and render, keyed by visitor IP", () => {
    const page = readFileSync(join(process.cwd(), "app/k/[handle]/[slug]/page.tsx"), "utf8");
    assert.match(page, /const loadForRequest = cache\(/);
    assert.match(page, /cf-connecting-ip/);
    assert.doesNotMatch(page, /await loadPitchPage\(handle, slug\)/);
  });
});
