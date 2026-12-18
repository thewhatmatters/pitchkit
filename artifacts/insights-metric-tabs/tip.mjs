import { chromium, webkit, devices } from "playwright";
const OUT = process.argv[2];
const count = (page, t) => page.evaluate((t) => [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && e.textContent.trim() === t && e.getClientRects().length > 0).length, t);
const svgBox = async (page) => page.locator("[data-chart-slot='reach'] svg, section svg").filter({ hasNot: page.locator("x") }).evaluateAll((els) => { const big = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 250 && r.height > 150); const r = big[0]; return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; });
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  // Phone tap.
  const phone = await b.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined, timezoneId: "America/Chicago" });
  const p = await phone.newPage();
  await p.goto("http://localhost:3521/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).tap(); await p.waitForURL(/insights/, { timeout: 90000 });
  await p.goto("http://localhost:3521/insights?view=insights&state=full&range=30d", { waitUntil: "networkidle", timeout: 120000 });
  await p.addStyleTag({ content: ".sticky{position:relative!important}" });
  let box = await svgBox(p);

  await p.evaluate((y) => window.scrollTo(0, window.scrollY + y - 200), box.y);
  box = await svgBox(p);
  await p.touchscreen.tap(box.x + box.w * 0.6, box.y + box.h * 0.5);
  await p.waitForTimeout(400);
  const tipVisible = await p.evaluate(() => [...document.querySelectorAll("[role=tooltip], [data-chart-tooltip], [class*=tooltip]")].some((e) => e.getClientRects().length > 0 && /\d/.test(e.textContent)));
  await p.screenshot({ path: `${OUT}/tap-tooltip-390-${n}.png` });
  console.log(n, "phone tap tooltip visible:", tipVisible);
  await phone.close();
  // Desktop hover along the plot: rows for empty days.
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Chicago" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3521/signin"); await page.getByRole("button", { name: /Continue with Instagram/i }).click(); await page.waitForURL(/insights/, { timeout: 90000 });
  for (const q of ["state=randy-gap&at=early&range=30d", "state=randy&at=early&range=30d", "state=full-pending&range=30d"]) {
    await page.goto(`http://localhost:3521/insights?view=insights&${q}`, { waitUntil: "networkidle", timeout: 120000 });
    await page.addStyleTag({ content: ".sticky{position:relative!important}" });
    let bx = await svgBox(page);
    await page.evaluate((y) => window.scrollTo(0, window.scrollY + y - 150), bx.y);
    bx = await svgBox(page);
    const base = { nd: await count(page, "No data"), nr: await count(page, "Not reported yet") };
    const seen = new Set(); let shot = false;
    for (let i = 0; i <= 60; i++) {
      await page.mouse.move(bx.x + 40 + ((bx.w - 50) * i) / 60, bx.y + bx.h * 0.5);
      await page.waitForTimeout(40);
      const nd = await count(page, "No data"), nr = await count(page, "Not reported yet");
      if (nd > base.nd) { seen.add("No data"); if (!shot) { await page.screenshot({ path: `${OUT}/tooltip-no-data-${n}.png` }); shot = true; } }
      if (nr > base.nr) seen.add("Not reported yet");
    }
    console.log(n, q, "tooltip rows on empty days:", [...seen].join(", ") || "none");
  }
  await ctx.close(); await b.close();
}
