// Tabs never fall into "More": resize 320 → 1440 (and back) while moving between all five pages.
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3113", engineName = "chromium"] = process.argv.slice(2);
const b = await (engineName === "webkit" ? webkit : chromium).launch();
const p = await (await b.newContext({ viewport: { width: 320, height: 800 } })).newPage();
await p.goto(`${base}/signin`); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
let bad = 0, checks = 0;
async function check(label) {
  await p.waitForTimeout(250);
  const r = await p.evaluate(() => {
    const header = document.querySelector("header");
    const tabs = [...header.querySelectorAll('[role="tab"]')].filter((t) => t.getBoundingClientRect().width > 0);
    const more = [...header.querySelectorAll("button")].some((x) => /^more/i.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim()) && x.getBoundingClientRect().width > 0);
    const vw = document.documentElement.clientWidth;
    const inside = tabs.every((t) => { const q = t.getBoundingClientRect(); return q.left >= 0 && q.right <= vw; });
    return { n: tabs.length, more, inside };
  });
  checks++;
  if (r.n !== 3 || r.more || !r.inside) { bad++; console.log("BAD", label, JSON.stringify(r)); }
}
const pages = ["/insights?view=insights", "/insights?view=kit", "/insights?view=pitches", "/insights?view=account", "/insights?view=edit"];
for (const path of pages) { await p.goto(base + path); await check(`320 load ${path}`); }
for (const w of [1440, 1024, 390, 320, 768, 1440]) {
  await p.setViewportSize({ width: w, height: 800 });
  await check(`${w} after resize`);
  for (const name of ["Insights", "Kit", "Pitches"]) {
    await p.locator("header").getByRole("tab", { name: new RegExp(`^${name}`) }).click();
    await check(`${w} tab ${name}`);
  }
  await p.getByRole("button", { name: "Account menu" }).click();
  await p.getByRole("menuitem", { name: "Account" }).click();
  await check(`${w} Account`);
  await p.goto(base + "/insights?view=edit"); await check(`${w} load Edit kit`);
}
console.log(engineName, "checks", checks, "bad", bad);
await b.close();
