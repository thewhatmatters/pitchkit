// Insights wording: a day missing inside a long-enough window vs not enough days yet.
import { chromium } from "playwright";
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
let fails = 0;
for (const [q, want] of [
  ["history=sample&range=90d", "Instagram sent no numbers for 3 of the last 90 days, so there is no 90-day total."],
  ["history=sample&range=year", "Pitchkit shows your reach here once Instagram has sent a full window of days."],
  ["history=sample&range=30d", "Your posts reached"],
]) {
  await p.goto(`http://Bos-Mac-mini.local:3113/insights?view=insights&${q}`); await p.waitForLoadState("networkidle");
  const text = await p.locator("main").textContent();
  const reach = await p.evaluate(() => [...document.querySelectorAll("[data-numbers-row] article")][0]?.textContent);
  const ok = text.includes(want); if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${q}: wants "${want.slice(0, 60)}" · reach stat "${reach}"`);
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
await b.close();
