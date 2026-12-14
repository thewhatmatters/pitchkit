import { chromium, webkit } from "playwright";
const out = process.argv[2];
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [320, 340, 359, 360, 375, 390, 414, 430, 768, 1024, 1440]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2 })).newPage();
    await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    await p.goto("http://Bos-Mac-mini.local:3113/insights?view=insights&history=sample"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
    const g = p.locator('[aria-label="Insights range"]').filter({ visible: true }).first();
    const info = await g.evaluate((el) => {
      const col = (el.closest("[class*='@container']") || el.parentElement).getBoundingClientRect().width;
      const items = [...el.querySelectorAll('[role="radio"]')].map((i) => { const r = i.getBoundingClientRect(); const vis = [...i.querySelectorAll("span")].filter((s) => s.getClientRects().length && !s.closest(".sr-only") && s.children.length === 0 && s.textContent.trim()).map((s) => s.textContent.trim()).join(""); return `${vis}(${Math.round(r.width)}x${Math.round(r.height)}, name "${i.textContent.trim().split(/(?<=days|Year)/)[0]}")`; });
      return `control ${Math.round(el.getBoundingClientRect().width)}px in ${Math.round(col)}px: ${items.join(" ")}`;
    });
    await g.screenshot({ path: `${out}/range-after-${n}-${w}.png` });
    console.log(n, w, info);
  }
  await b.close();
}
