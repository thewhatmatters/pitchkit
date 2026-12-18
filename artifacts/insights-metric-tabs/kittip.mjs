import { chromium, webkit } from "playwright";
const OUT = process.argv[2];
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Chicago" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3521/k/demo?sample=kit&theme=paper", { waitUntil: "networkidle", timeout: 180000 });
  const sec = page.locator("#growth").locator("xpath=ancestor::section[1]");
  await sec.scrollIntoViewIfNeeded();
  const svg = sec.locator("svg").filter({ has: page.locator("path") }).first();
  const bx = await svg.boundingBox();
  await page.evaluate((y) => window.scrollTo(0, window.scrollY + y - 250), bx.y);
  const b2 = await svg.boundingBox();
  let found = null;
  for (let i = 0; i <= 40; i++) {
    await page.mouse.move(b2.x + 30 + ((b2.width - 40) * i) / 40, b2.y + b2.height * 0.5);
    await page.waitForTimeout(60);
    const tip = await page.evaluate(() => {
      const els = [...document.querySelectorAll("body *")].filter((e) => {
        const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
        return r.width > 40 && r.height > 20 && cs.visibility !== "hidden" && cs.opacity !== "0" && /Followers/.test(e.textContent) && /\d/.test(e.textContent) && e.textContent.length < 60 && (cs.position === "absolute" || cs.position === "fixed");
      });
      return els.map((e) => ({ t: e.textContent.trim(), r: e.getBoundingClientRect().toJSON() }))[0] ?? null;
    });
    if (tip && i > 15) { found = tip; break; }
  }
  console.log(n, "kit follower tooltip:", found ? JSON.stringify(found) : "NOT FOUND");
  const clip = { x: b2.x - 40, y: Math.max(0, b2.y - 120), width: b2.width + 80, height: b2.height + 200 };
  await page.screenshot({ path: `${OUT}/kit-follower-chart-tooltip-1440-${n}.png`, clip });
  await ctx.close(); await b.close();
}
