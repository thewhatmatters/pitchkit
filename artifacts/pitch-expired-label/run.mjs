// Owner Pitches tab "Expired" label: local `PITCHKIT_DEV_MEMORY_PITCHES=1 next dev` (seed demo, in-memory pitches).
// node run.mjs  (BASE defaults to http://localhost:3531; playwright resolved via NODE_PATH)
import { chromium, webkit } from "playwright";
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3531";
const OUT = dirname(fileURLToPath(import.meta.url));
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const results = [];

for (const [name, type] of [["chromium", chromium], ["webkit", webkit]]) {
  for (const width of [1440, 390]) {
    const tag = `${name}-${width}`;
    const run = { tag, checks: [] };
    const check = (label, cond, detail) => { run.checks.push({ label, ok: !!cond, detail }); if (!cond) console.error("FAIL", tag, label, JSON.stringify(detail)); };
    const browser = await type.launch();
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
    const page = await context.newPage();
    // Fake the tab's clock from real now so we can move it across 12:00 UTC without waiting.
    await page.clock.install({ time: new Date() });
    await page.goto(`${BASE}/auth/instagram`);
    const id = `${name[0]}${width}${Date.now() % 100000}`;
    const mk = (brand, valid_until) =>
      page.evaluate(async (b) => {
        const r = await fetch("/api/pitches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
        return (await r.json()).pitch;
      }, { brand_name: brand, note: "", valid_until, quote: null });
    const live = await mk(`Live ${id}`, null);
    const today = await mk(`Today ${id}`, day(0)); // expires 12:00 UTC tomorrow
    const past = await mk(`Past ${id}`, day(-5));
    const both = await mk(`Archived ${id}`, day(-5));
    await page.evaluate(async (pitchId) => { await fetch("/api/pitches/archive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pitchId }) }); }, both.id);

    await page.goto(`${BASE}/insights?view=pitches`);
    await page.getByRole("heading", { name: `Past ${id}` }).waitFor();
    const status = (p) => page.locator(`[data-pitch-row="${p.slug}"]`).evaluate((row) => {
      const h = row.querySelector("h3");
      const ids = (h.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
      return { described: ids.map((i) => document.getElementById(i)?.textContent?.trim()), text: row.textContent };
    });
    const sLive = await status(live), sToday = await status(today), sPast = await status(past), sBoth = await status(both);
    check("no date: no label", sLive.described.length === 0 && !/Expired|Archived/.test(sLive.text), sLive);
    check("valid today: no label", sToday.described.length === 0 && !/Expired/.test(sToday.text), sToday);
    check("past date: Expired, heading described", sPast.described.join() === "Expired", sPast);
    check("archived + past: Archived only", sBoth.described.join() === "Archived" && !/Expired/.test(sBoth.text), sBoth);
    const pastRow = page.locator(`[data-pitch-row="${past.slug}"]`);
    await pastRow.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/${tag}-list.png`, fullPage: true });
    await pastRow.screenshot({ path: `${OUT}/${tag}-expired-row.png` });
    await page.locator(`[data-pitch-row="${both.slug}"]`).screenshot({ path: `${OUT}/${tag}-archived-row.png` });

    // Tab left open across 12:00 UTC tomorrow: the "today" row flips without a reload.
    const flip = Date.parse(`${day(1)}T12:00:00.000Z`);
    await page.clock.fastForward(flip - Date.now() - 2000);
    check("11:59:58 UTC next day: still no label", (await status(today)).described.length === 0, await status(today));
    await page.clock.fastForward(3000);
    await page.waitForTimeout(200);
    check("12:00 UTC next day, tab left open: Expired", (await status(today)).described.join() === "Expired", await status(today));
    await page.locator(`[data-pitch-row="${today.slug}"]`).screenshot({ path: `${OUT}/${tag}-flipped-row.png` });

    // Edit the past pitch to a later date: label goes.
    await page.evaluate(async (p) => {
      await fetch("/api/pitches/update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pitchId: p.id, brand_name: p.brand_name, note: "", valid_until: null, quote: null }) });
    }, past);
    await page.reload();
    await page.getByRole("heading", { name: `Past ${id}` }).waitFor();
    check("date cleared: label gone", (await status(past)).described.length === 0, await status(past));

    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.reload();
    await page.waitForTimeout(800);
    check("no console errors (hydration)", !errors.some((e) => /hydrat/i.test(e)), errors);
    results.push(run);
    await browser.close();
  }
}
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
const failed = results.flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${r.tag}: ${c.label}`));
console.log(failed.length ? `FAILED\n${failed.join("\n")}` : `all ${results.reduce((n, r) => n + r.checks.length, 0)} checks passed`);
