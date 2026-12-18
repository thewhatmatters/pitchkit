import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2] ?? "/tmp/pw-r2/shots";
const out = [];
for (const [ename, engine] of [["chromium", chromium], ["webkit", webkit]]) {
  const browser = await engine.launch();
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: "America/Chicago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: /Continue with Instagram/i }).click();
    await page.waitForURL(/insights/, { timeout: 60000 });
    const go = async (q) => { await page.goto(`${BASE}/insights?view=insights&${q}`, { waitUntil: "networkidle", timeout: 120000 }); await page.waitForTimeout(400); };
    const pos = () => page.evaluate(() => {
      const card = document.querySelector("[data-chart-slot]");
      const wk = [...document.querySelectorAll("h2, h3")].find((h) => /Week by week/.test(h.textContent));
      return { slot: card?.dataset.chartSlot, cardH: Math.round(card?.getBoundingClientRect().height ?? 0), weekTop: wk ? Math.round(wk.getBoundingClientRect().top + scrollY) : null };
    });
    for (const q of ["range=30d&state=full", "range=30d&state=full-pending", "range=30d&state=randy&at=early", "range=30d&state=randy-complete&at=late", "range=90d&state=full"]) {
      await go(q); const loaded = await pos();
      await go(q + "&grid=retrieving"); const loading = await pos();
      out.push({ ename, width, q, loaded, loading, same: loaded.cardH === loading.cardH && loaded.weekTop === loading.weekTop });
    }
    await go("range=30d&state=full-pending");
    const tile = await page.evaluate(() => {
      const c = document.querySelector("[data-stat-compare]"), d = document.querySelector("[data-stat-dates]");
      const r1 = c.getBoundingClientRect(), r2 = d.getBoundingClientRect();
      const btn = d.querySelector("button").getBoundingClientRect();
      return { compare: c.textContent, compareColor: getComputedStyle(c).color, dates: d.textContent, datesColor: getComputedStyle(d).color, gap: Math.round(r2.top - r1.bottom), datesH: Math.round(r2.height), btn: [Math.round(btn.width), Math.round(btn.height)], datesLines: Math.round(d.firstElementChild.getBoundingClientRect().height / 20), spoken: d.parentElement.querySelector(".sr-only")?.textContent };
    });
    out.push({ ename, width, tile });
    await page.locator("[data-numbers-row]").screenshot({ path: `${OUT}/tile-full-pending-${width}-${ename}.png` });
    await ctx.close();
  }
  await browser.close();
}
console.log(JSON.stringify(out, null, 0).replace(/\},\{"ename/g, '},\n{"ename'));
