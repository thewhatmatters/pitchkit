import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2];
const only = process.argv[3]; // optional engine
const state = (page) => page.evaluate(() => {
  const list = document.querySelector("[data-numbers-row] [role=tablist]");
  const tabs = [...document.querySelectorAll("[role=tab]")].filter((t) => t.closest("[data-numbers-row]"));
  const row = document.querySelector("[data-numbers-row]");
  const tiles = row ? [...row.querySelectorAll("p, dt, dd, span")].length : 0;
  const title = [...document.querySelectorAll("h2,h3")].map((h) => h.textContent).find((t) => /^(Daily reach|New followers), last/.test(t ?? "")) ?? null;
  const panel = document.querySelector("[role=tabpanel]#insights-metric-panel");
  return {
    tablist: list ? list.getAttribute("aria-label") : null,
    tabs: tabs.map((t) => `${t.getAttribute("aria-selected") === "true" ? "*" : ""}${(t.getAttribute("aria-label") || t.textContent || "").replace(/\s+/g, " ").trim().slice(0, 70)}`),
    rowText: row ? row.innerText.replace(/\s+/g, " ").slice(0, 260) : null,
    chartTitle: title,
    panel: panel ? panel.getAttribute("aria-labelledby") : null,
    compare: (() => { const els = [...document.querySelectorAll("[data-compare-switch]")].filter((e) => e.offsetParent !== null); if (!els.length) return "absent"; const e = els[0]; const sw = e.matches("[role=switch]") ? e : e.querySelector("[role=switch], input[type=checkbox]"); return sw ? (sw.getAttribute("aria-checked") ?? String(sw.checked)) : "present"; })(),
    picker: document.querySelector("[aria-label='Chart shows']") != null,
    scrollX: document.documentElement.scrollWidth > innerWidth,
  };
});
const active = (page) => page.evaluate(() => { const a = document.activeElement; return `${a?.getAttribute("role") ?? a?.tagName}:${(a?.getAttribute("aria-label") || a?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40)}`; });
for (const n of only ? [only] : ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 1024, 390, 320]) {
    const ctx = await b.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, timezoneId: "America/Chicago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: /Continue with Instagram/i }).click();
    await page.waitForURL(/insights/, { timeout: 90000 });
    for (const q of ["state=full&range=7d", "state=full&range=30d", "state=full&range=90d", "state=full&range=year", "state=full-pending&range=30d", "state=randy&at=early&range=30d", "state=randy&at=late&range=year", "state=randy-small&at=early&range=90d", "state=full&range=30d&grid=retrieving"]) {
      await page.goto(`${BASE}/insights?view=insights&${q}`, { waitUntil: "networkidle", timeout: 120000 });
      await page.waitForTimeout(300);
      console.log(n, width, q, JSON.stringify(await state(page)));
    }
    // Keyboard on the full fixture.
    await page.goto(`${BASE}/insights?view=insights&state=full&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
    await page.addStyleTag({ content: ".sticky{position:relative!important}" });
    const row = page.locator("[data-numbers-row]");
    await row.scrollIntoViewIfNeeded();
    const shot = async (name) => { const box = await row.boundingBox(); await page.screenshot({ path: `${OUT}/${name}-${width}-${n}.png`, clip: { x: 0, y: Math.max(0, box.y - 8), width, height: Math.min(width < 500 ? 844 : 900, box.height + (width < 500 ? 360 : 460)) } }); };
    await shot("tabs-reach");
    const compareBefore = (await state(page)).compare;
    await page.locator("[data-numbers-row] [role=tab][aria-selected=true]").focus();
    const seq = [await active(page)];
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(200);
    const afterRight = await state(page); seq.push(await active(page));
    await shot("tabs-followers");
    await page.keyboard.press("Home"); await page.waitForTimeout(150); seq.push("Home→" + await active(page));
    await page.keyboard.press("End"); await page.waitForTimeout(150); seq.push("End→" + await active(page));
    await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(150); seq.push("Left→" + await active(page));
    const compareAfter = (await state(page)).compare;
    // Tab order out of the tablist.
    const order = [];
    for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); order.push(await active(page)); }
    console.log(n, width, "keys", JSON.stringify({ seq, afterRight: { tabs: afterRight.tabs, chartTitle: afterRight.chartTitle, compare: afterRight.compare, panel: afterRight.panel }, compareBefore, compareAfter, tabOrder: order }));
    // Randy view screenshot.
    await page.goto(`${BASE}/insights?view=insights&state=randy&at=early&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
    await page.addStyleTag({ content: ".sticky{position:relative!important}" });
    await row.scrollIntoViewIfNeeded();
    await shot("randy");
    await ctx.close();
  }
  await b.close();
}
