import { chromium } from "playwright";
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
for (const [n, path] of [["live", "/insights"], ["reading", "/insights?grid=pulling"], ["offline", "/insights?state=offline"]]) {
  await p.goto("http://Bos-Mac-mini.local:3113" + path); await p.waitForLoadState("networkidle");
  const chip = p.locator('aside[aria-label="Your kit"]').first().getByText(/^(Live|Reading|Offline)$/).first();
  const c = await chip.evaluate((e) => { const el = e.closest("span[class*=rounded]") || e; const cs = getComputedStyle(el); return cs.backgroundColor + " / " + cs.color; });
  await chip.screenshot({ path: `${process.argv[2]}/chip-${n}.png` }).catch(() => {});
  console.log(n, c);
}
await b.close();
