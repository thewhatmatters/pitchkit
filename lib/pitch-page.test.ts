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
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: "Hi", valid_until: "2027-01-31" }, "glossier-7fk2q", NOW);
    const page = await loadPitchPage(DEMO_HANDLE, "glossier-7fk2q");
    assert.equal(page?.kit.user.handle, DEMO_HANDLE);
    assert.equal(page?.pitch?.id, pitch!.id);
    assert.equal(pitchTitle(page!.kit, page!.pitch), `${page!.kit.user.name} (@demo) for Glossier`);
  });

  it("archived → plain kit (pitch null, so no band and no beacon)", async () => {
    const pitch = await store.insertPitch(seedUser.id, { brand_name: "Glossier", note: null, valid_until: null }, "glossier-7fk2q", NOW);
    await store.archivePitch(seedUser.id, pitch!.id, NOW);
    const page = await loadPitchPage(DEMO_HANDLE, "glossier-7fk2q");
    assert.ok(page);
    assert.equal(page.pitch, null);
  });

  it("404: unknown slug, another creator's slug, malformed slug, or no SQL", async () => {
    await store.insertPitch("someone-else", { brand_name: "Glossier", note: null, valid_until: null }, "glossier-zzzzz", NOW);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-aaaaa"), null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "glossier-zzzzz"), null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "Not A Slug"), null);
    await store.insertPitch(seedUser.id, { brand_name: "A", note: null, valid_until: null }, "a-bcdef", NOW);
    setPitchStoreForTests(null);
    assert.equal(await loadPitchPage(DEMO_HANDLE, "a-bcdef"), null);
  });

  it("valid-until renders the stored day", () => {
    assert.equal(formatValidUntil("2027-01-31"), "Jan 31, 2027");
  });
});

describe("pitch page contract", () => {
  const page = readFileSync(join(process.cwd(), "app/k/[handle]/[slug]/page.tsx"), "utf8");

  it("noindex, Open Graph, Prepared for band only on a live pitch", () => {
    assert.match(page, /index: false/);
    assert.match(page, /robots: NOINDEX/);
    assert.match(page, /openGraph:/);
    assert.match(page, /\{pitch \? \(\s*<PitchBand/);
    assert.match(page, /<ShareableKit/);
  });
});
