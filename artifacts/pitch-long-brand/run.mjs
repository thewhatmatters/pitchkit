// Long no-space brand wraps inside the pitch card. Local `PITCHKIT_DEV_MEMORY_PITCHES=1 next dev` on :3531.
import { chromium, webkit } from "playwright";
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3531";
const OUT = dirname(fileURLToPath(import.meta.url));
const past = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
const results = [];
for (const [name, type] of [["chromium", chromium], ["webkit", webkit]]) {
  for (const width of [1440, 390]) {
    const tag = `${name}-${width}`;
    const checks = [];
    const browser = await type.launch();
    const page = await (await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } })).newPage();
    await page.goto(`${BASE}/auth/instagram`);
    const id = `${name[0]}${width}${Date.now() % 100000}`;
    const long = (`QAexpiredlongbrandname${id}`.repeat(6)).slice(0, 80);
    const mk = (brand) => page.evaluate(async (b) => (await (await fetch("/api/pitches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).json()).pitch, { brand_name: brand, note: "", valid_until: past, quote: null });
    const pl = await mk(long), pn = await mk(`Glossier ${id}`);
    await page.goto(`${BASE}/insights?view=pitches`);
    await page.locator(`[data-pitch-row="${pl.slug}"]`).waitFor();
    for (const [label, p] of [["long", pl], ["normal", pn]]) {
      const m = await page.locator(`[data-pitch-row="${p.slug}"]`).evaluate((row) => {
        const card = row.firstElementChild.getBoundingClientRect();
        const h = row.querySelector("h3"); const hr = h.getBoundingClientRect();
        const badges = [...h.parentElement.children].filter((e) => e !== h).map((e) => e.getBoundingClientRect().right);
        return { cardRight: card.right, h3Right: hr.right, h3Scroll: h.scrollWidth, h3Client: h.clientWidth, h3Height: hr.height, badgeMaxRight: Math.max(...badges), docScroll: document.documentElement.scrollWidth, vw: innerWidth, text: h.textContent.length };
      });
      checks.push({ label: `${label}: inside card, not clipped`, ok: m.h3Right <= m.cardRight + 0.5 && m.h3Scroll <= m.h3Client + 1 && m.badgeMaxRight <= m.cardRight + 0.5 && m.docScroll <= m.vw, m });
      if (label === "normal") checks.push({ label: "normal: one line", ok: m.h3Height < 30, m });
      await page.locator(`[data-pitch-row="${p.slug}"]`).screenshot({ path: `${OUT}/${tag}-${label}.png` });
    }
    results.push({ tag, checks });
    for (const c of checks) if (!c.ok) console.error("FAIL", tag, c.label, JSON.stringify(c.m));
    await browser.close();
  }
}
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
const failed = results.flatMap((r) => r.checks.filter((c) => !c.ok));
console.log(failed.length ? `FAILED ${failed.length}` : `all ${results.reduce((n, r) => n + r.checks.length, 0)} checks passed`);
