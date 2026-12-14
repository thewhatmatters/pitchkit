// Usage: node check.mjs <baseUrl> <path> <variant> <outDir>
import { chromium, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
const [base, path, variant, out] = process.argv.slice(2);
const widths = [[320, 640], [390, 844], [768, 1024], [1440, 900]];
const results = [];
for (const [name, engine] of [["chromium", chromium], ["webkit", webkit]]) {
  const browser = await engine.launch();
  for (const [w, h] of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: name === "chromium" && w < 768, hasTouch: w < 768 });
    const page = await ctx.newPage();
    const beacons = [];
    page.on("request", (r) => { if (r.url().includes("/api/v/")) beacons.push(r.url()); });
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const resp = await page.goto(base + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(3500); // past the 3s beacon open threshold
    const geo = await page.evaluate(() => {
      const de = document.documentElement;
      const footer = document.querySelector("footer");
      const fr = footer.getBoundingClientRect();
      const links = [...footer.querySelectorAll("a")].map((a) => Math.round(a.getBoundingClientRect().height));
      const btn = document.querySelector("main a[href^='/k/']");
      const b = btn.getBoundingClientRect();
      const av = document.querySelector("main [data-size]").getBoundingClientRect();
      const h1 = document.querySelector("h1");
      return {
        sideways: de.scrollWidth > de.clientWidth,
        headings: document.querySelectorAll("h1,h2,h3,h4,h5,h6").length,
        footerBottom: Math.round(fr.bottom), viewport: innerHeight, docHeight: de.scrollHeight,
        footerLinkHeights: links,
        button: { text: btn.textContent, w: Math.round(b.width), h: Math.round(b.height), left: Math.round(b.left) },
        avatar: Math.round(av.width), h1Size: getComputedStyle(h1).fontSize, h1Font: getComputedStyle(h1).fontFamily.split(",")[0],
        body: document.querySelector("main p").textContent,
        address: document.querySelectorAll("main p")[1].textContent,
        animations: document.getAnimations().length,
        bg: getComputedStyle(document.querySelector("[data-theme]")).backgroundColor,
        // Phone: shared left edge. Desktop: each block centred on the viewport.
        lefts: ["main [data-size]", "h1", "main p", "main a[href^='/k/']"].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().left)),
        centreOffsets: ["main [data-size]", "h1", "main a[href^='/k/']", "main p:last-of-type"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return Math.round(r.left + r.width / 2 - innerWidth / 2); }),
        buttonLines: Math.round(document.querySelector("main a[href^='/k/']").getBoundingClientRect().height),
      };
    });
    const axe = await new AxeBuilder({ page }).analyze();
    // Keyboard: first few Tab stops.
    await page.evaluate(() => document.activeElement?.blur());
    const tabKey = name === "webkit" ? "Alt+Tab" : "Tab";
    const stops = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press(tabKey);
      stops.push(await page.evaluate(() => { const a = document.activeElement; return `${a.tagName.toLowerCase()}:${(a.textContent || "").trim().slice(0, 40)}`; }));
    }
    const file = `${out}/${name}-${variant}-${w}.png`;
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.activeElement?.blur());
    await page.screenshot({ path: file, fullPage: true });
    results.push({ engine: name, width: w, status: resp.status(), ...geo, axe: axe.violations.map((v) => `${v.id}(${v.nodes.length})`), tabStops: stops, beacons: beacons.length, consoleErrors: errors.length, screenshot: file });
    await ctx.close();
  }
  await browser.close();
}
console.log(JSON.stringify(results, null, 1));
