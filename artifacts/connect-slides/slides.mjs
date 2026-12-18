import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2] ?? "/tmp/pw-r2/shots";
const engines = (process.env.ENG ?? "chromium,webkit").split(",");
for (const n of engines) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin?preview=connect`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const car = page.locator("[data-connect-carousel]").filter({ visible: true }).first();
    for (let i = 0; i < 3; i++) {
      if (i > 0) { await car.getByRole("button", { name: "Next" }).click(); await page.waitForTimeout(900); }
      const info = await car.evaluate((root) => {
        const vp = root.querySelector("[data-carousel-viewport]").getBoundingClientRect();
        return [...root.querySelectorAll("[data-carousel-item]")].map((it) => {
          const r = it.getBoundingClientRect();
          const slide = it.firstElementChild.getBoundingClientRect();
          const art = it.querySelector("[aria-hidden] > div")?.getBoundingClientRect();
          return { vis: Math.round(Math.max(0, Math.min(r.right, vp.right) - Math.max(r.left, vp.left))), slideH: Math.round(slide.height), artBottom: art ? Math.round(art.bottom - slide.top) : null, st: it.querySelector("[data-slide-content]")?.dataset.slideContent, op: getComputedStyle(it.querySelector("[data-slide-content]")).opacity };
        });
      });
      console.log(n, width, "slide", i + 1, JSON.stringify(info));
      await car.screenshot({ path: `${OUT}/connect-slide${i + 1}-${width}-${n}.png` });
    }
    await ctx.close();
  }
  await b.close();
}
