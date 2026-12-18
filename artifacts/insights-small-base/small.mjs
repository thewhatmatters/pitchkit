import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2];
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 1024, 390, 320]) {
    const ctx = await b.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, timezoneId: "America/Chicago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: /Continue with Instagram/i }).click();
    await page.waitForURL(/insights/, { timeout: 60000 });
    for (const q of ["state=randy&at=early&range=30d", "state=randy-complete&at=late&range=year", "state=randy-none&range=30d", "state=full&range=30d"]) {
      await page.goto(`${BASE}/insights?view=insights&${q}`, { waitUntil: "networkidle", timeout: 120000 });
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const who = [...document.querySelectorAll("section")].find((s) => s.getAttribute("aria-label") === "Who saw your content");
        const row = who?.parentElement;
        return {
          line: document.querySelector("[data-spread-line] p")?.textContent ?? null,
          who: who ? who.innerText.replace(/\s+/g, " ") : null,
          meter: who ? who.querySelector("[role=meter],[role=progressbar]") != null : null,
          whoH: who ? Math.round(who.getBoundingClientRect().height) : null,
          rowH: row ? Math.round(row.getBoundingClientRect().height) : null,
          scrollX: document.documentElement.scrollWidth > innerWidth,
        };
      });
      console.log(n, width, q, JSON.stringify(r));
      if (q.startsWith("state=randy&")) {
        await page.screenshot({ path: `${OUT}/small-base-randy-${width}-${n}.png`, fullPage: true });
        const who = page.locator("section[aria-label='Who saw your content']");
        if (await who.count()) await who.screenshot({ path: `${OUT}/small-base-card-${width}-${n}.png` });
      }
    }
    await ctx.close();
  }
  await b.close();
}
