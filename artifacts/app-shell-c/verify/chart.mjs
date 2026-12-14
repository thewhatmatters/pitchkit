// The reach chart title matches what it shows, per range (sample: 100 stored days; empty: none stored).
import { chromium } from "playwright";
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
let fails = 0;
const want = { "sample 7d": "Reach, last 7 days", "sample 30d": "Reach, last 30 days", "sample 90d": "Reach, last 90 days", "sample year": "Reach, last 30 days", "empty 90d": "Reach, last 30 days", "empty 7d": "Reach, last 7 days" };
for (const [k, title] of Object.entries(want)) {
  const [h, r] = k.split(" ");
  await p.goto(`http://Bos-Mac-mini.local:3113/insights?view=insights&range=${r}&history=${h}`); await p.waitForLoadState("networkidle");
  const got = await p.evaluate(() => [...document.querySelectorAll("h2")].map((x) => x.textContent.trim()).find((t) => /^Reach/.test(t)) ?? "(none)");
  const points = await p.evaluate(() => document.querySelectorAll('[data-chart-slot="reach"] svg circle, [data-chart-slot="reach"] svg path').length);
  const ok = got === title; if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${k}: "${got}" (want "${title}")`);
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
await b.close();
