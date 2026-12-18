// Connect dialog slides: where each slide's art ends against the slide's right edge, and how the
// Previous / Next buttons look at rest on each slide (background, colour, opacity, aria-disabled).
import { chromium, webkit } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:3521";
const OUT = process.argv[2] ?? "artifacts/insights-shares";
const engines = (process.env.ENG ?? "chromium,webkit").split(",");
for (const n of engines) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, ...(width === 390 && n === "chromium" ? { hasTouch: true, isMobile: true } : {}) });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin?preview=connect`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const car = page.locator("[data-connect-carousel]").filter({ visible: true }).first();
    for (let i = 0; i < 3; i++) {
      if (i > 0) {
        const next = car.getByRole("button", { name: "Next" });
        if (width === 390 && n === "chromium") await next.tap(); else await next.click();
        await page.mouse.move(0, 0);
        await page.waitForTimeout(900);
      }
      const info = await car.evaluate((root, i) => {
        const dialog = root.closest("[role=dialog]")?.getBoundingClientRect();
        const item = root.querySelectorAll("[data-carousel-item]:not([data-carousel-clone])")[i];
        const slide = item.firstElementChild.getBoundingClientRect();
        const art = item.querySelectorAll("[data-slide-content]")[1];
        const boxes = [...art.querySelectorAll("*")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
        const artRight = Math.max(...boxes.map((r) => r.right));
        const btn = (name) => {
          const el = [...root.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent).trim() === name);
          if (!el) return null;
          const cs = getComputedStyle(el);
          return { bg: cs.backgroundColor, color: cs.color, opacity: cs.opacity, disabled: el.getAttribute("aria-disabled"), focused: document.activeElement === el };
        };
        return {
          slideRightGap: Math.round(slide.right - artRight),
          dialogRightGap: dialog ? Math.round(dialog.right - artRight) : null,
          prev: btn("Previous"),
          next: btn("Next"),
        };
      }, i);
      console.log(n, width, "slide", i + 1, JSON.stringify(info));
      await car.screenshot({ path: `${OUT}/connect-slide${i + 1}-${width}-${n}.png` });
    }
    await ctx.close();
  }
  await b.close();
}
