import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { EMPTY_AUDIENCE, writeGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { kitShareMetadata } from "./kit-metadata";
import { inflateSync } from "node:zlib";
import {
  countLines,
  fitTitle,
  KitCard,
  kitCardLayout,
  measureText,
  OG_CONTENT_WIDTH,
  statTextWidth,
  titleFace,
  kitCardAlt,
  kitCardData,
  kitCardTitle,
  OG_CARD_SIZE,
  OG_DEFAULT_PATH,
  ogFonts,
  SITE_ORIGIN,
  type KitCardData,
} from "./og-card";
import type { User } from "./schema";
import { DEMO_HANDLE, seedOwnerMedia, seedReachSeries } from "./seed";
import { loadPublicKit } from "./store";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const NOW = new Date();

function liveUser(partial: Partial<User> = {}): User {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    ig_user_id: "ig-noor",
    handle: "noor.eats",
    name: "Noor Haddad",
    avatar_r2_key: null,
    followers: 18_400,
    media_count: 10,
    token_encrypted: "enc-token",
    refresh_encrypted: null,
    token_expires_at: null,
    connected_at: "2026-09-01T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "BUSINESS",
    disclosure_version: 1,
    ...partial,
  };
}

async function writeLive(user: User) {
  const recent = seedOwnerMedia.map((row, i) => ({
    ...row,
    id: `${user.id}-${i}`,
    user_id: user.id,
    posted_at: new Date(NOW.getTime() - (i + 1) * 86_400_000).toISOString(),
  }));
  assert.equal(
    await writeGraphSnapshot({ user, media: recent, reach_series: seedReachSeries, audience: EMPTY_AUDIENCE, polled_at: NOW.toISOString() }),
    true,
  );
}

async function cardRoute(handle: string): Promise<Response> {
  const { GET } = await import("../app/k/[handle]/og.png/route");
  return GET(new Request(`https://pitchkit.app/k/${handle}/og.png`), { params: Promise.resolve({ handle }) });
}

afterEach(() => setHiddenKitNamespaceForTests(undefined));

describe("kit share card (QA KP-7)", () => {
  it("a live kit's metadata carries an absolute https og:image with size and alt, and a large twitter card", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const user = liveUser();
    await writeLive(user);
    const kit = await loadPublicKit(user.handle, NOW);
    assert.ok(kit);
    const meta = kitShareMetadata(kit, { title: "Noor Haddad (@noor.eats)", description: "d", url: "/k/noor.eats" });
    const og = meta.openGraph as { url: string; images: { url: string; width: number; height: number; alt: string }[] };
    assert.equal(og.url, "https://pitchkit.app/k/noor.eats");
    assert.equal(og.images.length, 1);
    assert.equal(og.images[0].url, "https://pitchkit.app/k/noor.eats/og.png");
    assert.match(og.images[0].url, /^https:\/\//);
    assert.equal(og.images[0].width, 1200);
    assert.equal(og.images[0].height, 630);
    assert.match(og.images[0].alt, /^Noor Haddad \(@noor\.eats\) on Pitchkit: 18\.4K followers/);
    const twitter = meta.twitter as { card: string; images: { url: string }[] };
    assert.equal(twitter.card, "summary_large_image");
    assert.equal(twitter.images[0].url, og.images[0].url);
  });

  it("the card shows only public kit numbers, omitting what the kit omits", async () => {
    const kit = await loadPublicKit(DEMO_HANDLE, NOW);
    assert.ok(kit);
    // Public /k/demo has no Insights: no reach, no Engagement rate.
    const data = kitCardData(kit);
    assert.deepEqual(data.stats.map((s) => s.label), ["Followers"]);
    assert.equal(kitCardAlt(data), "Demo Creator (@demo) on Pitchkit: 10K followers.");
  });

  it("serves a PNG card for a live kit", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const user = liveUser();
    await writeLive(user);
    const res = await cardRoute(user.handle);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.equal(res.headers.get("cache-control"), "public, max-age=3600");
    const png = Buffer.from(await res.arrayBuffer());
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), OG_CARD_SIZE.width);
    assert.equal(png.readUInt32BE(20), OG_CARD_SIZE.height);
  });

  it("an offline kit (disconnected or missing) serves no card, like the page", async () => {
    setHiddenKitNamespaceForTests(createMemoryHiddenKit());
    const user = liveUser({ disconnected_at: "2026-12-01T00:00:00.000Z", token_encrypted: null });
    await writeLive(user);
    assert.equal(await loadPublicKit(user.handle, NOW), null);
    const offline = await cardRoute(user.handle);
    assert.equal(offline.status, 404);
    assert.equal(offline.headers.get("content-type")?.startsWith("image/"), false);
    const missing = await cardRoute("nobody-here");
    assert.equal(missing.status, 404);
  });

  it("both kit pages use the share metadata; the layout has a default card for every other page", () => {
    assert.match(read("app/k/[handle]/page.tsx"), /\.\.\.kitShareMetadata\(kit, \{ title, description, url: kitPath\(kit\.user\.handle\) \}\)/);
    assert.match(read("app/k/[handle]/[slug]/page.tsx"), /\.\.\.kitShareMetadata\(page\.kit, \{/);
    const layout = read("app/layout.tsx");
    assert.match(layout, /metadataBase: new URL\(SITE_ORIGIN\)/);
    assert.match(layout, /images: \[\{ url: OG_DEFAULT_PATH, \.\.\.OG_CARD_SIZE, alt: OG_DEFAULT_ALT/);
    assert.match(layout, /twitter: \{ card: "summary_large_image"/);
    assert.equal(SITE_ORIGIN, "https://pitchkit.app");
    const png = readFileSync(join(process.cwd(), "public", OG_DEFAULT_PATH));
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
  });
});

describe("kit card title: emoji and names the embedded fonts can't draw", () => {
  it("keeps a Latin name, accents included, and shows the handle under it", () => {
    assert.deepEqual(kitCardTitle("Noor Haddad", "noor.eats"), { title: "Noor Haddad", handleLine: true });
    assert.deepEqual(kitCardTitle("María Hernández Łukasz", "maria"), { title: "María Hernández Łukasz", handleLine: true });
    // Decomposed accents are composed first (NFC).
    assert.equal(kitCardTitle("Jose\u0301", "jose").title, "José");
  });

  it("strips emoji (skin tones, ZWJ sequences, flags, variation selectors)", () => {
    assert.deepEqual(kitCardTitle("Noor ✨", "noor.eats"), { title: "Noor", handleLine: true });
    assert.equal(kitCardTitle("🌮 Taco 👩🏽‍🍳 Nights 🇲🇽", "tacos").title, "Taco Nights");
    assert.equal(kitCardTitle("Love ❤️ Food", "lf").title, "Love Food");
  });

  it("uses the @handle when the name is empty, only emoji, or has letters outside the fonts", () => {
    assert.deepEqual(kitCardTitle("✨🌮", "taco.nights"), { title: "@taco.nights", handleLine: false });
    assert.deepEqual(kitCardTitle("   ", "x"), { title: "@x", handleLine: false });
    assert.deepEqual(kitCardTitle(null, "x"), { title: "@x", handleLine: false });
    assert.deepEqual(kitCardTitle("نور حداد", "noor.haddad"), { title: "@noor.haddad", handleLine: false });
    assert.deepEqual(kitCardTitle("山田 花子", "hanako.yamada"), { title: "@hanako.yamada", handleLine: false });
    assert.deepEqual(kitCardTitle("Ольга", "olga"), { title: "@olga", handleLine: false });
    // One letter outside is enough: a half-drawn name would show a box.
    assert.equal(kitCardTitle("Noor 山田", "noor").title, "@noor");
  });

  const stats = [
    { label: "Followers", value: "999.9K" },
    { label: "Typical reach", value: "888.8K" },
    { label: "Engagement rate", value: "100.0%" },
  ];
  const cases: [string, KitCardData][] = [
    ["emoji", { name: "Noor ✨", handle: "noor.eats", theme: "paper", stats }],
    ["Arabic", { name: "نور حداد", handle: "noor.haddad", theme: "studio", stats }],
    ["Japanese", { name: "山田 花子", handle: "hanako.yamada", theme: "report", stats }],
    ["long name", { name: "Maria Fernanda de la Cruz Villalobos Hernández y Santamaría", handle: "mf", theme: "paper", stats }],
  ];
  for (const [label, data] of cases) {
    it(`renders the ${label} card with no network fetch`, async () => {
      const { createElement } = await import("react");
      const { ImageResponse } = await import("next/og");
      const realFetch = globalThis.fetch;
      const network: string[] = [];
      globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
        // next/og's Node build loads its own wasm from a data: URL; anything else is the network.
        if (String(args[0]).startsWith("data:")) return realFetch(...args);
        network.push(String(args[0]));
        throw new Error("network blocked in test");
      }) as typeof fetch;
      try {
        const res = new ImageResponse(createElement(KitCard, { data }), { ...OG_CARD_SIZE, fonts: ogFonts() });
        const png = Buffer.from(await res.arrayBuffer());
        assert.equal(png.subarray(1, 4).toString(), "PNG");
        assert.equal(png.readUInt32BE(16), 1200);
      } finally {
        globalThis.fetch = realFetch;
      }
      assert.deepEqual(network, [], "no font fetched from the network");
    });
  }
});

/** Minimal PNG decoder (8-bit RGBA, non-interlaced: what resvg writes) → pixel at (x, y). */
function decodePng(png: Buffer) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(png[24], 8, "8-bit");
  assert.equal(png[25], 6, "RGBA");
  const chunks: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const len = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    if (type === "IDAT") chunks.push(png.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const cur = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? out[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * stride + x] = (cur + pred) & 0xff;
    }
  }
  return { width, height, at: (x: number, y: number) => out.readUInt32BE(y * stride + x * 4) };
}

describe("kit card fits text by measured width (QA 12-12 r2)", () => {
  const THEMES = ["paper", "studio", "report"] as const;
  const stats = [
    { label: "Followers", value: "18.4K" },
    { label: "Typical reach", value: "2.2K" },
    { label: "Engagement rate", value: "12.5%" },
  ];

  for (const theme of THEMES) {
    it(`a 30-character wide handle as the title fits one line on ${theme} (shrink, then ellipsis)`, () => {
      const { face, letterSpacing } = titleFace(theme);
      for (const handle of ["abcdefghijklmnopqrstuvwxyz_12", "m".repeat(30), "W".repeat(30), "_".repeat(30)]) {
        const fit = fitTitle(`@${handle}`, true, theme);
        assert.ok(fit.size >= 48 && fit.size <= 84, `${handle}: size ${fit.size}`);
        assert.ok(measureText(fit.text, face, fit.size, letterSpacing) <= OG_CONTENT_WIDTH, `${handle} fits`);
        assert.ok(fit.text === `@${handle}` || (fit.size === 48 && fit.text.endsWith("…")), `${handle}: shrinks before it clips`);
      }
      // A plain 30-character handle only shrinks; nothing is cut.
      assert.equal(fitTitle("@abcdefghijklmnopqrstuvwxyz_12", true, theme).text, "@abcdefghijklmnopqrstuvwxyz_12");
    });
  }

  it("a 56-character name that needs three lines ends line two with an ellipsis", () => {
    const name = "Alexandria Catherine Montgomery-Whitfield of Northumberland";
    for (const theme of THEMES) {
      const { face, letterSpacing } = titleFace(theme);
      const fit = fitTitle(name, false, theme);
      const measure = (t: string) => measureText(t, face, fit.size, letterSpacing);
      assert.ok(fit.text.endsWith("…"), `${theme}: ${fit.text}`);
      assert.ok(countLines(fit.text, OG_CONTENT_WIDTH, measure) <= 2);
    }
  });

  it("a 40-character unbroken name never clips mid-letter", () => {
    const name = "Wolfeschlegelsteinhausenbergerdorffvorals";
    for (const theme of THEMES) {
      const { face, letterSpacing } = titleFace(theme);
      const fit = fitTitle(name, false, theme);
      assert.ok(fit.text.endsWith("…"));
      assert.ok(measureText(fit.text, face, fit.size, letterSpacing) <= OG_CONTENT_WIDTH);
    }
  });

  it("names that fit keep the signed-off size and text", () => {
    assert.deepEqual(fitTitle("Noor Haddad", false, "paper"), { text: "Noor Haddad", size: 84 });
    assert.deepEqual(fitTitle("Maria Fernanda de la Cruz Villalobos", false, "studio"), { text: "Maria Fernanda de la Cruz Villalobos", size: 68 });
    assert.deepEqual(fitTitle("@noor.haddad", true, "paper"), { text: "@noor.haddad", size: 84 });
  });

  it("Vietnamese (Latin Extended Additional) names show as names", () => {
    assert.deepEqual(kitCardTitle("Nguyễn Thị Minh", "minh"), { title: "Nguyễn Thị Minh", handleLine: true });
    assert.equal(kitCardTitle("Trần Văn Ơn", "on").title, "Trần Văn Ơn");
  });

  it("the handle line, stat labels and values never exceed their box", () => {
    for (const theme of THEMES) {
      const layout = kitCardLayout({
        name: "Noor Haddad",
        handle: "m".repeat(30),
        theme,
        stats: [
          { label: "Followers", value: "999.9M" },
          { label: "Typical reach", value: "888.8M" },
          { label: "Engagement rate", value: "1234.5%" },
        ],
      });
      assert.ok(layout.handleLine?.endsWith("…"));
      assert.ok(measureText(layout.handleLine!, "sans", 40) <= OG_CONTENT_WIDTH);
      for (const stat of layout.stats) {
        assert.ok(measureText(stat.label, "sans", 32) <= statTextWidth(3));
        assert.ok(measureText(stat.value.text, "sans", stat.value.size) <= statTextWidth(3), `${stat.value.text}@${stat.value.size}`);
      }
    }
  });

  const overflow: [string, Omit<KitCardData, "theme">][] = [
    ["30-character handle", { name: null, handle: "abcdefghijklmnopqrstuvwxyz_12", stats }],
    ["30 wide characters", { name: null, handle: "W".repeat(30), stats }],
    ["56-character three-line name", { name: "Alexandria Catherine Montgomery-Whitfield of Northumberland", handle: "alexandria", stats }],
    ["40-character unbroken name", { name: "Wolfeschlegelsteinhausenbergerdorffvorals", handle: "wolfe", stats }],
    ["30-character secondary handle", { name: "Noor Haddad", handle: "m".repeat(30), stats }],
  ];
  for (const theme of THEMES) {
    for (const [label, base] of overflow) {
      it(`renders the ${label} on ${theme} with no text reaching the content edge`, async () => {
        const { createElement } = await import("react");
        const { ImageResponse } = await import("next/og");
        const res = new ImageResponse(createElement(KitCard, { data: { ...base, theme } }), { ...OG_CARD_SIZE, fonts: ogFonts() });
        const png = decodePng(Buffer.from(await res.arrayBuffer()));
        // Title and handle rows (below "Media kit", above the stat tiles): the last 16px before the
        // content edge (x 1112–1127) stay the ground colour, so nothing ran into the edge and got cut.
        const ground = png.at(1150, 200);
        for (let y = 130; y < 380; y++) {
          for (let x = 72 + OG_CONTENT_WIDTH - 16; x < 72 + OG_CONTENT_WIDTH; x++) {
            assert.equal(png.at(x, y), ground, `ink at (${x}, ${y})`);
          }
        }
      });
    }
  }
});
