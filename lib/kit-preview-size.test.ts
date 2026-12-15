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
    // The Desktop markup is lg-only, so a Desktop server render on a narrow window draws the phone view.
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /"lg:overflow-hidden lg:rounded-2xl lg:bg-body lg:shadow-hairline"/);
    assert.match(parent, /select-none max-lg:hidden/);
    assert.match(parent, /lg:absolute lg:top-0 lg:left-0 lg:w-\[1280px\]/);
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

  it("the server render, first paint and hydration agree: the server's cookie read seeds the choice and the 1024 snapshot", () => {
    const hook = read("components/kit/use-kit-preview-size.ts");
    assert.match(hook, /useState<KitPreviewSize>\(initial\)/);
    assert.match(hook, /\(\) => initial === "desktop",/); // server snapshot of the 1024 query
    assert.match(hook, /setChoice\(readKitPreviewSizeCookie\(readCookie\(\)\)\)/);
    const page = read("components/kit/kit-page.tsx");
    assert.match(page, /const desktopPreview = !reading && previewSize\.size === "desktop";/);
  });

  it("desktop: a plain window with a decorative 36px address bar, the kit at 1280 scaled, not sticky", () => {
    const parent = read("components/kit/kit-full-preview.tsx");
    assert.match(parent, /<div aria-hidden className="flex h-9 items-center justify-center border-b border-border px-4 select-none max-lg:hidden">/);
    assert.match(parent, /lg:origin-top-left lg:\[transform:scale\(var\(--kit-desktop-scale\)\)\]/);
    assert.match(parent, /data-kit-preview-size=\{size\}/);
    assert.match(parent, /"--kit-desktop-scale": String\(scale\)/);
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
    // WebKit keeps the keyframes' var() from when the animation started: a size change restarts it.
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
