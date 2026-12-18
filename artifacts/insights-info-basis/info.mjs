import { chromium, webkit } from "playwright";
const OUT = process.argv[2];
const W = [1440, 1024, 390, 320];
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/Chicago" });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3521/signin"); await page.getByRole("button", { name: /Continue with Instagram/i }).click(); await page.waitForURL(/insights/, { timeout: 120000 });
  for (const q of ["randy", "randy-small", "full"]) {
    for (const w of W) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(`http://localhost:3521/insights?view=insights&state=${q}&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
      await page.addStyleTag({ content: ".sticky{position:relative!important} nextjs-portal{display:none!important}" });
      const row = page.locator("[data-numbers-row]");
      await row.scrollIntoViewIfNeeded();
      const info = await row.evaluate((el) => {
        const btns = [...el.querySelectorAll("button[aria-label]")].filter((x) => x.getAttribute("role") !== "tab").map((x) => x.getAttribute("aria-label"));
        const tiles = [...el.querySelectorAll("article, [role=tab]")].map((t) => {
          const r = t.getBoundingClientRect();
          const val = [...t.querySelectorAll("span")].find((s) => /type-display-3/.test(s.className));
          const lab = t.querySelector("span");
          return { text: t.textContent.slice(0, 90), top: Math.round(r.top), valTop: val ? Math.round(val.getBoundingClientRect().top) : null, labH: lab ? Math.round(lab.getBoundingClientRect().height) : null };
        });
        return { btns, tiles, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
      });
      console.log(n, q, w, JSON.stringify(info));
      if (q !== "randy-small") await row.screenshot({ path: `${OUT}/${q}-${w}-${n}.png` });
    }
    // Tooltip copy at 1440: open each info button by click.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`http://localhost:3521/insights?view=insights&state=${q}&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
    const row = page.locator("[data-numbers-row]");
    const labels = await row.locator("button[aria-label]:not([role=tab])").evaluateAll((bs) => bs.map((x) => x.getAttribute("aria-label")));
    for (const l of labels) {
      await row.getByRole("button", { name: l, exact: true }).click();
      await page.waitForTimeout(250);
      const tip = await page.evaluate(() => [...document.querySelectorAll("[role=tooltip], [data-side]")].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).filter(Boolean)[0] ?? null);
      console.log(n, q, "tip", l, "=>", tip);
      if (q === "randy" && /follower/i.test(l)) await page.screenshot({ path: `${OUT}/randy-followers-info-1440-${n}.png`, clip: await row.boundingBox().then((bx) => ({ x: 0, y: Math.max(0, bx.y - 20), width: 1440, height: bx.height + 140 })) });
      await page.keyboard.press("Escape"); await page.mouse.click(5, 5); await page.waitForTimeout(150);
    }
    // Tab order from the first focusable in the row.
    await page.evaluate(() => { const el = document.querySelector("[data-numbers-row]"); const t = document.createElement("button"); t.id = "probe-start"; el.prepend(t); });
    await page.focus("#probe-start");
    const order = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(n === "webkit" ? "Alt+Tab" : "Tab");
      order.push(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.slice(0, 30)));
    }
    console.log(n, q, "tab order:", order.join(" → "));
  }
  await ctx.close(); await b.close();
}
