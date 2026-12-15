import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { assemblePublicKit, excludeHiddenFromPublicKit } from "./kit";
import {
  KIT_PREVIEW_ANCHORS,
  KIT_PREVIEW_HEADERS,
  KIT_PREVIEW_INERT_SELECTOR,
  KIT_PREVIEW_MESSAGE,
  KIT_PREVIEW_PATH,
  kitPreviewMessage,
  readKitPreviewMessage,
} from "./kit-preview-frame";
import { publicKitLayoutProps, publicKitSample } from "./public-kit-view";
import { DEMO_HANDLE, seedMedia, seedUsers } from "./seed";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const ORIGIN = "https://pitchkit.app";

describe("Kit page preview: /kit-preview renders what /k/<handle> renders", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const user = seedUsers.find((u) => u.handle === DEMO_HANDLE)!;
  const hiddenAt = "2026-12-01T00:00:00.000Z";
  // One snapshot with a hidden post: the loader drops hidden rows before the kit is assembled.
  const media = seedMedia.filter((m) => m.user_id === user.id).map((m, i) => (i === 0 ? { ...m, hidden_from_kit_at: hiddenAt } : m));
  const loaded = assemblePublicKit(user, excludeHiddenFromPublicKit(media), now)!;

  it("both routes load through loadPublicKitView and render the shared PublicKitPage", () => {
    const kit = read("app/k/[handle]/page.tsx");
    const preview = read("app/kit-preview/page.tsx");
    for (const src of [kit, preview]) {
      assert.match(src, /loadPublicKitView\(/);
      assert.match(src, /<PublicKitPage view=\{view\}/);
      assert.doesNotMatch(src, /<KitProfileLayout|publicKitLayoutProps|assemblePublicKit/, "no second data shaping");
    }
    const page = read("components/public-kit-page.tsx");
    assert.equal(page.match(/<KitProfileLayout/g)?.length, 1);
    // `framed` changes only the ground (no full-window min height) and the marker, never the kit's props.
    assert.match(page, /<KitProfileLayout \{\.\.\.view\.layout\} \/>/);
    assert.match(read("lib/public-kit-load.ts"), /loadPublicKit\(handle, options\.now, overlay, \{ includeDisconnected: options\.includeDisconnected \}\)/);
  });

  it("same snapshot → the preview's props equal the public page's for a signed-in visitor", () => {
    const preview = publicKitLayoutProps({ loaded, now, sample: null, followerHistory: [], signedIn: true });
    const brandSignedIn = publicKitLayoutProps({ loaded, now, sample: null, followerHistory: [], signedIn: true });
    const brandSignedOut = publicKitLayoutProps({ loaded, now, sample: null, followerHistory: [], signedIn: false });
    assert.deepEqual(preview, brandSignedIn);
    // A signed-out brand also sees "Make your own kit"; that is the only difference.
    assert.deepEqual({ ...brandSignedOut, layout: { ...brandSignedOut.layout, showCreateBand: true } }, { ...preview, layout: { ...preview.layout, showCreateBand: true } });
    assert.equal(brandSignedOut.layout.showCreateBand, true);
    assert.equal(preview.layout.showCreateBand, false);
  });

  it("never shows a hidden post or an owner-only field", () => {
    const { layout } = publicKitLayoutProps({ loaded, now, sample: null, followerHistory: [], signedIn: true });
    assert.ok(layout.posts.every((p) => p.hidden_from_kit_at == null));
    assert.equal(layout.edit ?? null, null);
    assert.equal(layout.mode ?? "public", "public");
    assert.equal(layout.renderPostMenu, undefined);
    assert.doesNotMatch(JSON.stringify(layout.user), /token|email/i);
  });

  it("the sample follows the public gate (seed demo, no live secrets)", () => {
    assert.deepEqual(publicKitSample(DEMO_HANDLE, { sample: "kit" }, false), { mode: "kit", theme: null });
    assert.equal(publicKitSample(DEMO_HANDLE, { sample: "kit" }, true), null);
    assert.equal(publicKitSample("noor.eats", { sample: "kit" }, false), null);
  });
});

describe("Kit page preview: access, headers, no beacon", () => {
  it("signed out → 404; only ever the session's own kit; no handle from the URL", () => {
    const src = read("app/kit-preview/page.tsx");
    assert.match(src, /if \(!owner\) notFound\(\);/);
    assert.match(src, /loadPublicKitView\(owner\.handle,/);
    assert.match(src, /if \(!view\) notFound\(\);/, "missing or offline kit → 404, as on /k/");
    assert.doesNotMatch(src, /params|searchParams\)\.handle|handle\?:/);
  });

  it("noindex, private no-store, framed by this origin only", () => {
    const headers = Object.fromEntries(KIT_PREVIEW_HEADERS.map((h) => [h.key, h.value]));
    assert.equal(headers["X-Robots-Tag"], "noindex, nofollow");
    assert.equal(headers["Cache-Control"], "private, no-store");
    assert.equal(headers["Content-Security-Policy"], "frame-ancestors 'self'");
    assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
    const config = read("next.config.ts");
    assert.match(config, /source: KIT_PREVIEW_PATH, headers: KIT_PREVIEW_HEADERS/);
    assert.equal(KIT_PREVIEW_PATH, "/kit-preview");
    assert.match(read("app/kit-preview/page.tsx"), /robots: \{ index: false, follow: false \}/);
  });

  it("mounts no beacon (the public kit counts no visits either)", () => {
    for (const file of ["app/kit-preview/page.tsx", "components/public-kit-page.tsx", "components/kit/kit-preview-frame-script.tsx", "app/k/[handle]/page.tsx"]) {
      assert.doesNotMatch(read(file), /PitchBeacon|pitch-beacon|sendBeacon|\/api\/v\//, file);
    }
  });
});

describe("Kit page preview: messages, inert links, motion", () => {
  it("accepts only our origin and the one message shape with an allowed theme", () => {
    const ok = { origin: ORIGIN, data: kitPreviewMessage("studio") };
    assert.equal(readKitPreviewMessage(ok, ORIGIN), "studio");
    assert.equal(readKitPreviewMessage({ ...ok, origin: "https://evil.example" }, ORIGIN), null);
    assert.equal(readKitPreviewMessage({ origin: ORIGIN, data: { type: KIT_PREVIEW_MESSAGE, theme: "neon" } }, ORIGIN), null);
    assert.equal(readKitPreviewMessage({ origin: ORIGIN, data: { type: "other", theme: "paper" } }, ORIGIN), null);
    assert.equal(readKitPreviewMessage({ origin: ORIGIN, data: { type: KIT_PREVIEW_MESSAGE, theme: "paper", html: "<b>" } }, ORIGIN), null);
    assert.equal(readKitPreviewMessage({ origin: ORIGIN, data: "paper" }, ORIGIN), null);
    assert.equal(readKitPreviewMessage({ origin: ORIGIN, data: null }, ORIGIN), null);
  });

  it("both sides check the origin; the frame never posts to \"*\"", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    const inside = read("components/kit/kit-preview-frame-script.tsx");
    assert.match(parent, /postMessage\(kitPreviewMessage\(next\), window\.location\.origin\)/);
    assert.doesNotMatch(parent + inside, /postMessage\([^)]*"\*"/);
    assert.match(inside, /readKitPreviewMessage\(event, window\.location\.origin\)/);
    assert.match(inside, /event\.source !== window\.parent/);
  });

  it("links and controls inside are inert and out of the tab order; one titled iframe", () => {
    assert.match(KIT_PREVIEW_INERT_SELECTOR, /a\[href\]/);
    assert.match(KIT_PREVIEW_INERT_SELECTOR, /button/);
    const inside = read("components/kit/kit-preview-frame-script.tsx");
    assert.match(inside, /el\.inert = true;\s*el\.tabIndex = -1;/);
    assert.match(inside, /MutationObserver/);
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /title=\{KIT_PREVIEW_TITLE\}/);
    assert.match(parent, /sandbox="allow-same-origin allow-scripts"/);
    assert.match(parent, /aria-label=\{KIT_PREVIEW_TITLE\}/);
    assert.match(parent, /aria-expanded=\{expanded\}/);
  });

  it("reduced motion jumps; each save scrolls to the part that changed", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /reducedMotion\(\) \? "auto" : "smooth"/);
    assert.deepEqual(KIT_PREVIEW_ANCHORS, { profile: null, rates: "rates-phone", brands: "brands", posts: "posts", contact: "contact" });
    const kit = read("components/kit-profile.tsx");
    for (const id of ["rates-phone", "brands", "posts", "contact"]) assert.ok(kit.includes(`id="${id}"`), id);
  });

  it("a save in a dialog that stays open scrolls only after it closes (focus back on its row first)", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /if \(scrollTo && holdRef\.current\) pendingScroll\.current = scrollTo;/);
    assert.match(parent, /afterDialogsClose\(\(\) => scrollPreview\(iframe, scrollTo\)\)/);
    assert.match(parent, /\[role="dialog"\], \[role="alertdialog"\]/);
    assert.match(read("components/owner-workspace.tsx"), /holdScroll: dialog != null/);
  });

  it("states: loading skeleton, failed with Try again, first sync notice, offline dim", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /<PreviewSkeleton/);
    assert.match(parent, /KIT_PREVIEW_FAILED/);
    assert.match(parent, /KIT_PREVIEW_RETRY/);
    assert.match(parent, /<Notice tone="info" title=\{KIT_PREVIEW_READING_NOTE\}/);
    assert.match(parent, /offline \? "opacity-60"/);
    // Product Designer: the live caption is left out in first sync and offline (their own lines stand alone).
    assert.match(
      parent,
      /\{reading \|\| offline \? null : \(\s*<p className="type-caption text-muted max-lg:hidden">\{desktop \? KIT_PREVIEW_CAPTION_DESKTOP : KIT_PREVIEW_CAPTION\}<\/p>\s*\)\}/,
    );
  });
});

describe("Kit page preview: the worker pins the headers on every response", () => {
  it("200 and 404 both get noindex, private no-store and same-origin framing; other paths untouched", async () => {
    const { withKitPreviewHeaders } = await import("./kit-preview-frame");
    for (const status of [200, 404]) {
      const r = withKitPreviewHeaders("/kit-preview", new Response("x", { status, headers: { "Cache-Control": "public, max-age=60" } }));
      assert.equal(r.status, status);
      assert.equal(r.headers.get("Cache-Control"), "private, no-store");
      assert.equal(r.headers.get("X-Robots-Tag"), "noindex, nofollow");
      assert.equal(r.headers.get("Content-Security-Policy"), "frame-ancestors 'self'");
    }
    // Everything under the path too (QA: `/kit-preview/demo` is a 404 and had none).
    for (const path of ["/kit-preview/demo", "/kit-preview/a/b"]) {
      const r = withKitPreviewHeaders(path, new Response("x", { status: 404 }));
      assert.equal(r.headers.get("Cache-Control"), "private, no-store", path);
      assert.equal(r.headers.get("X-Frame-Options"), "SAMEORIGIN", path);
    }
    for (const path of ["/kit-previewer", "/k/kit-preview"]) {
      const r = new Response("x");
      assert.equal(withKitPreviewHeaders(path, r), r, path);
    }
    assert.match(read("next.config.ts"), /source: `\$\{KIT_PREVIEW_PATH\}\/:path\*`/);
    const other = new Response("x", { headers: { "Cache-Control": "public" } });
    assert.equal(withKitPreviewHeaders("/k/demo", other), other);
    assert.match(read("worker.ts"), /withKitPreviewHeaders\(path, response\)/);
  });
});

describe("Kit page preview: a disconnected (offline) owner", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const base = seedUsers.find((u) => u.handle === DEMO_HANDLE)!;
  const disconnected = { ...base, id: "u-off", handle: "noor.eats", disconnected_at: "2026-12-10T09:00:00.000Z", token_encrypted: null };
  const media = seedMedia
    .filter((m) => m.user_id === base.id)
    .map((m, i) => ({ ...m, user_id: "u-off", ...(i === 1 ? { hidden_from_kit_at: "2026-12-01T00:00:00.000Z" } : {}) }));

  it("resolves only for the session's own user, and says offline", async () => {
    const { previewOwnerFromSnapshot } = await import("./session");
    assert.deepEqual(previewOwnerFromSnapshot("u-off", disconnected), { handle: "noor.eats", userId: "u-off", offline: true });
    assert.equal(previewOwnerFromSnapshot("someone-else", disconnected), null);
    assert.equal(previewOwnerFromSnapshot("u-off", null), null);
    assert.equal(previewOwnerFromSnapshot("u-off", { ...disconnected, disconnected_at: null })?.offline, false);
  });

  it("the public kit stays a 404; the owner's preview assembles the last saved kit, hidden posts still out", async () => {
    const { publicKitUser } = await import("./store");
    assert.equal(assemblePublicKit(publicKitUser(disconnected, {}), excludeHiddenFromPublicKit(media), now), null, "/k/<handle>: 404");
    const kit = assemblePublicKit(publicKitUser(disconnected, { includeDisconnected: true }), excludeHiddenFromPublicKit(media), now);
    assert.ok(kit);
    assert.ok(kit.posts.every((p) => p.hidden_from_kit_at == null));
    assert.equal(kit.posts.some((p) => p.id === media[1]!.id), false);
    const { layout } = publicKitLayoutProps({ loaded: kit, now, sample: null, followerHistory: [], signedIn: true });
    assert.equal(layout.showCreateBand, false);
    assert.equal(layout.edit ?? null, null);
    // Never the token or anything owner-only.
    assert.doesNotMatch(JSON.stringify(layout), /token_encrypted|token_expires|ig_user_id/);
  });

  it("only /kit-preview lifts the disconnect, and only from the owner check; /k/ never does", () => {
    assert.doesNotMatch(read("app/k/[handle]/page.tsx"), /includeDisconnected|resolvePreviewOwner/);
    const preview = read("app/kit-preview/page.tsx");
    assert.match(preview, /resolvePreviewOwner\(/);
    assert.match(preview, /includeDisconnected: owner\.offline/);
    assert.match(read("lib/session.ts"), /const live = await resolveSession\(value, access\);/);
  });

  it("the offline line is true: brands can't open the kit while it is disconnected", async () => {
    const { kitPreviewOfflineLine } = await import("./copy");
    const line = kitPreviewOfflineLine("Dec 10, 2026");
    assert.match(line, /can’t open your kit/);
    assert.doesNotMatch(line, /Brands see your numbers/);
  });
});
