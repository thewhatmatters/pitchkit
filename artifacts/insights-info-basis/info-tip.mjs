import { chromium, webkit } from "playwright";
const OUT = process.argv[2];
const want = { "What the follower count shows": "Your follower count on Instagram today.", "How typical reach is worked out": "The median reach of your latest posts", "Engagement rate formula": "Engagement rate =", "How daily reach is added up": "Instagram counts the accounts" };
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Chicago" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3521/signin"); await page.getByRole("button", { name: /Continue with Instagram/i }).click(); await page.waitForURL(/insights/, { timeout: 120000 });
  for (const q of ["randy", "full"]) {
    await page.goto(`http://localhost:3521/insights?view=insights&state=${q}&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
    await page.addStyleTag({ content: ".sticky{position:relative!important} nextjs-portal{display:none!important}" });
    const row = page.locator("[data-numbers-row]");
    await row.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -200));
    for (const [l, start] of Object.entries(want)) {
      await row.getByRole("button", { name: l, exact: true }).hover();
      await page.waitForTimeout(300);
      const tip = await page.evaluate((start) => {
        const el = [...document.querySelectorAll("body *")].filter((e) => e.textContent.trim().startsWith(start) && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest("[data-numbers-row]") && !e.closest("script")).sort((a, b) => a.textContent.length - b.textContent.length)[0];
        return el ? el.textContent.trim() : null;
      }, start);
      console.log(n, q, l, "=>", tip);
      if (l.startsWith("What the follower")) {
        const bx = await row.boundingBox();
        await page.screenshot({ path: `${OUT}/${q}-followers-info-1440-${n}.png`, clip: { x: 0, y: Math.max(0, bx.y - 120), width: 1440, height: bx.height + 140 } });
      }
      await page.mouse.move(5, 5); await page.waitForTimeout(200);
    }
  }
  await ctx.close(); await b.close();
}
