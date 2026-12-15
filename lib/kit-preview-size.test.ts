import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { KIT_PREVIEW_HEADERS, KIT_PREVIEW_SCROLL_ATTR, KIT_PREVIEW_WIDE_ANCHORS } from "./kit-preview-frame";
import {
  KIT_PREVIEW_DESKTOP_WIDTH,
  KIT_PREVIEW_SIZE_DEFAULT,
  KIT_PREVIEW_SIZE_KEY,
  KIT_PREVIEW_WIDE_QUERY,
  effectiveKitPreviewSize,
  isKitPreviewSize,
  kitPreviewDesktopFrameHeight,
  kitPreviewDesktopScale,
  kitPreviewFadeInFrame,
  readKitPreviewSize,
  writeKitPreviewSize,
} from "./kit-preview-size";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const refusing = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("Kit page Phone / Desktop switch (range-lock-preview-switch spec §3)", () => {
  it("defaults to Phone: nothing stored, junk stored, no storage, or storage that throws", () => {
    assert.equal(KIT_PREVIEW_SIZE_DEFAULT, "phone");
    assert.equal(readKitPreviewSize(memoryStorage()), "phone");
    assert.equal(readKitPreviewSize(memoryStorage({ [KIT_PREVIEW_SIZE_KEY]: "tablet" })), "phone");
    assert.equal(readKitPreviewSize(null), "phone");
    assert.equal(readKitPreviewSize(undefined), "phone");
    assert.equal(readKitPreviewSize(refusing), "phone");
    assert.equal(isKitPreviewSize("desktop"), true);
    assert.equal(isKitPreviewSize("Desktop"), false);
  });

  it("remembers the choice on the device, and a refused write is harmless", () => {
    const storage = memoryStorage();
    writeKitPreviewSize(storage, "desktop");
    assert.equal(storage.data.get(KIT_PREVIEW_SIZE_KEY), "desktop");
    assert.equal(readKitPreviewSize(storage), "desktop");
    writeKitPreviewSize(storage, "phone");
    assert.equal(readKitPreviewSize(storage), "phone");
    assert.doesNotThrow(() => writeKitPreviewSize(refusing, "desktop"));
    assert.doesNotThrow(() => writeKitPreviewSize(null, "desktop"));
  });

  it("under 1024 the preview is always the phone view; a remembered Desktop is ignored, not cleared", () => {
    assert.equal(KIT_PREVIEW_WIDE_QUERY, "(min-width: 1024px)");
    assert.equal(effectiveKitPreviewSize("desktop", false), "phone");
    assert.equal(effectiveKitPreviewSize("phone", false), "phone");
    assert.equal(effectiveKitPreviewSize("phone", true), "phone");
    assert.equal(effectiveKitPreviewSize("desktop", true), "desktop");
    const storage = memoryStorage({ [KIT_PREVIEW_SIZE_KEY]: "desktop" });
    assert.equal(effectiveKitPreviewSize(readKitPreviewSize(storage), false), "phone");
    assert.equal(storage.data.get(KIT_PREVIEW_SIZE_KEY), "desktop");
  });

  it("scale = column ÷ 1280, never above 1; the frame is screen height ÷ scale; the fade is 32px on screen", () => {
    assert.equal(KIT_PREVIEW_DESKTOP_WIDTH, 1280);
    assert.equal(kitPreviewDesktopScale(1140).toFixed(2), "0.89");
    assert.equal(kitPreviewDesktopScale(960), 0.75);
    assert.equal(kitPreviewDesktopScale(1280), 1);
    assert.equal(kitPreviewDesktopScale(1600), 1);
    assert.equal(kitPreviewDesktopScale(0), 1);
    assert.equal(kitPreviewDesktopScale(Number.NaN), 1);
    assert.equal(kitPreviewDesktopFrameHeight(600, 0.75), 800);
    assert.equal(kitPreviewDesktopFrameHeight(600, 1), 600);
    assert.equal(kitPreviewFadeInFrame(1), 32);
    assert.equal(kitPreviewFadeInFrame(0.5), 64);
    assert.equal(kitPreviewDesktopFrameHeight(600, 0.75) * 0.75, 600);
  });

  it("the switch: WMDS SegmentedControl sm, Phone / Desktop with icons, hidden under 1024 and in first sync", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /<SegmentedControl\s+aria-label=\{KIT_PREVIEW_SIZE_LABEL\}\s+size="sm"/);
    assert.match(parent, /value="phone" start=\{<Smartphone aria-hidden \/>\}/);
    assert.match(parent, /value="desktop" start=\{<Monitor aria-hidden \/>\}/);
    assert.match(parent, /const sizeSwitch = reading \? null : \(\s*<div className="max-lg:hidden">/);
    // Order: switch, help line, frame.
    const order = ["{sizeSwitch}", "KIT_PREVIEW_CAPTION_DESKTOP : KIT_PREVIEW_CAPTION", "ref={screen}"].map((s) => parent.indexOf(s));
    assert.ok(order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1])), String(order));
    const copy = read("lib/copy.ts");
    assert.match(copy, /KIT_PREVIEW_SIZE_LABEL = "Preview size"/);
    assert.match(copy, /KIT_PREVIEW_CAPTION_DESKTOP = "The whole kit, live, at desktop size\. Scroll it like a brand would\."/);
  });

  it("the server and first client render are Phone; the stored choice is read after mount", () => {
    const hook = read("components/kit/use-kit-preview-size.ts");
    assert.match(hook, /useState<KitPreviewSize>\(KIT_PREVIEW_SIZE_DEFAULT\)/);
    assert.match(hook, /useEffect\(\(\) => \{\s*setChoice\(readKitPreviewSize\(storage\(\)\)\);\s*\}, \[\]\)/);
    assert.match(hook, /\(\) => false\);/); // server snapshot of the 1024 query
    const page = read("components/kit/kit-page.tsx");
    assert.match(page, /const desktopPreview = !reading && previewSize\.size === "desktop";/);
  });

  it("desktop: a plain window with a decorative 36px address bar, the kit at 1280 scaled, not sticky", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /<div aria-hidden className="flex h-9 items-center justify-center border-b border-border px-4 select-none">/);
    assert.match(parent, /overflow-hidden rounded-2xl bg-body shadow-hairline/);
    assert.match(parent, /width: KIT_PREVIEW_DESKTOP_WIDTH,/);
    assert.match(parent, /transform: `scale\(\$\{scale\}\)`/);
    assert.match(parent, /\$\{desktop \? "" : "lg:sticky lg:top-22"\}/);
    const page = read("components/kit/kit-page.tsx");
    assert.match(page, /lg:grid lg:grid-cols-2 lg:items-start lg:gap-10/);
    assert.equal(KIT_PREVIEW_WIDE_ANCHORS.rates, "rates");
  });
});

describe("Kit page phone frame: no scroll bar, 32px WMDS scroll fades (spec §2)", () => {
  it("the frame page's own scroller carries scroll-fade-y and hides its bar, only from 1024 up", () => {
    const page = read("components/public-kit-page.tsx");
    assert.equal(KIT_PREVIEW_SCROLL_ATTR, "data-kit-scroll");
    assert.match(page, /<div data-kit-scroller="" className=\{KIT_PREVIEW_SCROLLER_CLASS\}>/);
    for (const cls of [
      "in-data-kit-scroll:h-dvh",
      "in-data-kit-scroll:overflow-y-auto",
      "in-data-kit-scroll:[scrollbar-width:none]",
      "in-data-kit-scroll:[&::-webkit-scrollbar]:hidden",
      "in-data-kit-scroll:scroll-fade-y",
      "in-data-kit-scroll:[--scroll-fade-size:var(--kit-preview-fade,32px)]",
    ]) assert.ok(page.includes(cls), cls);
    // The theme ground stays on the outer element, so only content is masked.
    assert.match(page, /className=\{framed \? "bg-body text-fg" : KIT_THEME_GROUND_CLASS\}/);
  });

  it("the frame page turns it on after hydration from the Kit page's width, with keyboard focus on the scroller", () => {
    const inside = read("components/kit/kit-preview-frame-script.tsx");
    assert.match(inside, /parentWindow\?\.matchMedia\(KIT_PREVIEW_WIDE_QUERY\)/);
    assert.match(inside, /html\.toggleAttribute\(KIT_PREVIEW_SCROLL_ATTR, scrolls\)/);
    assert.match(inside, /kitPreviewFadeInFrame\(scale\)/);
    assert.match(inside, /scroller\.focus\(\{ preventScroll: true \}\)/);
    assert.match(inside, /!el\.matches\(KIT_PREVIEW_SCROLLER_SELECTOR\)/);
    // The Kit page never writes into the frame's DOM before it hydrates (no hydration mismatch there).
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.doesNotMatch(parent, /toggleAttribute|setProperty\(/);
  });

  it("a save scrolls the frame's scroller (instant under reduced motion), waiting for it to turn on", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /scroller\.scrollTo\(\{ top: Math\.max\(0, top - 16\), behavior \}\)/);
    assert.match(parent, /reducedMotion\(\) \? "auto" : "smooth"/);
    assert.match(parent, /if \(tries < 120\) window\.requestAnimationFrame\(\(\) => scrollPreview\(iframe, target, tries \+ 1\)\)/);
  });

  it("the /kit-preview headers are unchanged", () => {
    assert.deepEqual(
      KIT_PREVIEW_HEADERS.map((h) => `${h.key}: ${h.value}`),
      [
        "X-Robots-Tag: noindex, nofollow",
        "Cache-Control: private, no-store",
        "Content-Security-Policy: frame-ancestors 'self'",
        "X-Frame-Options: SAMEORIGIN",
      ],
    );
  });
});
