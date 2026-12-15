import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { KIT_PREVIEW_HEADERS, KIT_PREVIEW_SCROLL_ATTR, KIT_PREVIEW_WIDE_ANCHORS } from "./kit-preview-frame";
import {
  KIT_PREVIEW_DESKTOP_WIDTH,
  KIT_PREVIEW_SIZE_COOKIE,
  KIT_PREVIEW_SIZE_DEFAULT,
  KIT_PREVIEW_WIDE_QUERY,
  effectiveKitPreviewSize,
  isKitPreviewSize,
  KIT_PREVIEW_ADDRESS_BAR_PX,
  KIT_PREVIEW_MIN_DESKTOP_SCALE,
  kitPreviewDesktopFits,
  kitPreviewDesktopFrameHeight,
  kitPreviewDesktopScale,
  kitPreviewFadeInFrame,
  kitPreviewSizeCookie,
  parseKitPreviewSize,
  readKitPreviewSizeCookie,
} from "./kit-preview-size";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("Kit page Phone / Desktop switch (range-lock-preview-switch spec §3)", () => {
  it("defaults to Phone: no cookie, junk, another cookie only, or an unreadable cookie string", () => {
    assert.equal(KIT_PREVIEW_SIZE_DEFAULT, "phone");
    assert.equal(parseKitPreviewSize(undefined), "phone");
    assert.equal(parseKitPreviewSize("tablet"), "phone");
    assert.equal(parseKitPreviewSize("Desktop"), "phone");
    assert.equal(readKitPreviewSizeCookie(null), "phone");
    assert.equal(readKitPreviewSizeCookie(""), "phone");
    assert.equal(readKitPreviewSizeCookie("pitchkit_session=abc"), "phone");
    assert.equal(readKitPreviewSizeCookie(`${KIT_PREVIEW_SIZE_COOKIE}=huge`), "phone");
    assert.equal(isKitPreviewSize("desktop"), true);
  });

  it("remembers the choice on the device in a first-party cookie the server reads", () => {
    assert.equal(KIT_PREVIEW_SIZE_COOKIE, "pitchkit_preview_size");
    assert.equal(kitPreviewSizeCookie("desktop"), "pitchkit_preview_size=desktop; Path=/; Max-Age=31536000; SameSite=Lax");
    assert.equal(readKitPreviewSizeCookie(`a=1; ${KIT_PREVIEW_SIZE_COOKIE}=desktop; b=2`), "desktop");
    assert.equal(readKitPreviewSizeCookie(`${KIT_PREVIEW_SIZE_COOKIE}=phone`), "phone");
    assert.match(read("app/insights/page.tsx"), /previewSize=\{parseKitPreviewSize\(cookieStore\.get\(KIT_PREVIEW_SIZE_COOKIE\)\?\.value\)\}/);
    const hook = read("components/kit/use-kit-preview-size.ts");
    // Writing and reading are guarded: a refused cookie never throws, and reads fall back to Phone.
    assert.match(hook, /try \{\s*document\.cookie = kitPreviewSizeCookie\(next\);\s*\} catch/);
    assert.match(hook, /try \{\s*return document\.cookie;\s*\} catch \{\s*return null;/);
    assert.doesNotMatch(hook, /localStorage/);
  });

  it("under 1024 the preview is always the phone view; a remembered Desktop is ignored, not cleared", () => {
    assert.equal(KIT_PREVIEW_WIDE_QUERY, "(min-width: 1024px)");
    assert.equal(effectiveKitPreviewSize("desktop", false), "phone");
    assert.equal(effectiveKitPreviewSize("phone", false), "phone");
    assert.equal(effectiveKitPreviewSize("phone", true), "phone");
    assert.equal(effectiveKitPreviewSize("desktop", true), "desktop");
    // What the canvas draws is lg-only, so a Desktop server render on a narrow window draws the phone view.
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /select-none max-lg:hidden/);
    assert.match(parent, /lg:absolute lg:top-0 lg:left-0 lg:w-\[1280px\]/);
    assert.match(parent, /"lg:absolute lg:inset-x-0 lg:top-9 lg:bottom-0"/);
  });

  it("scale = canvas ÷ 1280 (0.57 at 1440 and 1280, 0.50 at 1024), at least 0.5, never above 1", () => {
    assert.equal(KIT_PREVIEW_DESKTOP_WIDTH, 1280);
    assert.equal(kitPreviewDesktopScale(732).toFixed(2), "0.57");
    assert.equal(kitPreviewDesktopScale(644).toFixed(2), "0.50");
    assert.equal(kitPreviewDesktopScale(1600), 1);
    assert.equal(kitPreviewDesktopScale(0), 1);
    assert.equal(kitPreviewDesktopScale(Number.NaN), 1);
    assert.equal(KIT_PREVIEW_MIN_DESKTOP_SCALE, 0.5);
    assert.equal(kitPreviewDesktopFits(644), true);
    assert.equal(kitPreviewDesktopFits(640), true);
    assert.equal(kitPreviewDesktopFits(639), false);
    assert.equal(kitPreviewDesktopFits(Number.NaN), false);
    assert.equal(KIT_PREVIEW_ADDRESS_BAR_PX, 36);
    assert.equal(kitPreviewDesktopFrameHeight(600 - 36, 0.5), 1128);
    assert.equal(kitPreviewDesktopFrameHeight(600, 1), 600);
    assert.equal(kitPreviewFadeInFrame(1), 32);
    assert.equal(kitPreviewFadeInFrame(0.5), 64);
  });

  it("one fixed layout: no class on the grid, the side column or the canvas depends on the preview size (spec §1, §9.1)", () => {
    const page = read("components/kit/kit-page.tsx");
    // The grid and the side column are plain strings.
    assert.match(
      page,
      /<div className="grid min-w-0 gap-8 max-lg:gap-6 lg:grid-cols-\[minmax\(0,1fr\)_300px\] xl:grid-cols-\[minmax\(0,1fr\)_320px\] xl:gap-10">/,
    );
    assert.match(page, /<div className="order-1 flex min-w-0 flex-col gap-8 max-lg:contents lg:order-2">/);
    assert.doesNotMatch(page, /className=\{[^}]*(desktopPreview|previewSize)/);
    const parent = read("components/kit/kit-full-preview.tsx");
    // The section and the header row: plain strings. The section sticks under the top bar in both
    // states, so when Do next makes the side column the taller cell the switch stays at 88px.
    assert.match(parent, /data-kit-preview-size=\{shown\} className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-22 lg:self-start">/);
    assert.equal(parent.match(/lg:sticky/g)?.length, 1);
    assert.match(parent, /<div className="flex h-7 min-w-0 items-center justify-between gap-4 max-lg:hidden">/);
    // The canvas box: its class list names no size.
    const canvas = parent.slice(parent.indexOf("ref={canvas}"), parent.indexOf("].join(\" \")}", parent.indexOf("ref={canvas}")));
    assert.ok(canvas.includes("relative overflow-hidden rounded-2xl bg-body shadow-hairline"));
    assert.ok(canvas.includes("lg:h-[clamp(520px,calc(100dvh-300px),780px)]"));
    assert.doesNotMatch(canvas, /desktop|shown|size|scale/);
  });

  it("the switch: WMDS SegmentedControl sm, Phone / Desktop with icons, right end of the header row; hidden in first sync and under a 0.5 scale", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /<SegmentedControl\s+aria-label=\{KIT_PREVIEW_SIZE_LABEL\}\s+size="sm"/);
    assert.match(parent, /value="phone" start=\{<Smartphone aria-hidden \/>\}/);
    assert.match(parent, /value="desktop" start=\{<Monitor aria-hidden \/>\}/);
    assert.match(parent, /const sizeSwitch = reading \|\| !fits \? null : \(/);
    assert.match(parent, /\{reading \? null : \(\s*<div className="flex h-7 min-w-0 items-center justify-between gap-4 max-lg:hidden">\s*<p className="min-w-0 truncate type-caption text-muted">\{offline \? null : KIT_PREVIEW_CAPTION\}<\/p>\s*\{sizeSwitch\}/);
    const copy = read("lib/copy.ts");
    assert.match(copy, /KIT_PREVIEW_SIZE_LABEL = "Preview size"/);
    assert.match(copy, /KIT_PREVIEW_CAPTION = "Your kit, live\. Scroll it like a brand would\."/);
    assert.doesNotMatch(copy, /KIT_PREVIEW_CAPTION_DESKTOP/);
  });

  it("a switch fades the canvas contents out (100ms) and in (150ms), opacity only; reduced motion swaps at once", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /fading \? "opacity-0 motion-safe:duration-100" : "opacity-100 motion-safe:duration-150"/);
    assert.match(parent, /"lg:absolute lg:inset-0 motion-safe:transition-opacity motion-safe:ease-out"/);
    assert.match(parent, /if \(reducedMotion\(\)\) \{\s*setShown\(wanted\);/);
  });

  it("the server render, first paint and hydration agree: the server's cookie read seeds the choice and the 1024 snapshot", () => {
    const hook = read("components/kit/use-kit-preview-size.ts");
    assert.match(hook, /useState<KitPreviewSize>\(initial\)/);
    assert.match(hook, /\(\) => initial === "desktop",/); // server snapshot of the 1024 query
    assert.match(hook, /setChoice\(readKitPreviewSizeCookie\(readCookie\(\)\)\)/);
    const page = read("components/kit/kit-page.tsx");
    assert.match(page, /const desktopPreview = !reading && previewSize\.size === "desktop";/);
    // First sync stays Phone; the canvas then only draws Desktop when it fits a 0.5 scale.
    assert.match(read("components/kit/kit-full-preview.tsx"), /const wanted: KitPreviewSize = size === "desktop" && fits \? "desktop" : "phone";/);
  });

  it("Phone: the phone frame centred on a muted ground; Desktop: a decorative 36px address bar over the kit at 1280 scaled", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /desktop \? "lg:bg-body" : "lg:bg-muted-surface"/);
    assert.match(parent, /lg:absolute lg:top-6 lg:bottom-6 lg:left-1\/2 lg:w-\[438px\] lg:-translate-x-1\/2 lg:rounded-\[44px\] lg:bg-fg lg:p-3/);
    assert.match(parent, /<div aria-hidden className="flex h-9 items-center justify-center border-b border-border bg-body px-4 select-none max-lg:hidden">/);
    assert.match(parent, /lg:origin-top-left lg:\[transform:scale\(var\(--kit-desktop-scale\)\)\]/);
    assert.match(parent, /"--kit-desktop-scale": String\(scale\)/);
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
    // WebKit keeps the keyframes' var() from when the animation started: a size change restarts it.
    assert.match(inside, /if \(scroller && scrolls && webkitOnly\) \{/);
    assert.match(inside, /scroller\.style\.animation = "none";\s*void scroller\.offsetHeight;\s*scroller\.style\.removeProperty\("animation"\);/);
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
