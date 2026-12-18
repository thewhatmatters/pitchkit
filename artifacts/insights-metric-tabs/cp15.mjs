import { chromium, webkit } from "playwright";
for (const n of ["chromium", "webkit"]) { const b = await (n === "chromium" ? chromium : webkit).launch();
for (const width of [1440, 390]) {
const page = await (await b.newContext({ viewport: { width, height: 900 }, timezoneId: "America/Chicago" })).newPage();
await page.goto("http://localhost:3521/signin"); await page.getByRole("button", { name: /Continue with Instagram/i }).click(); await page.waitForURL(/insights/, { timeout: 90000 });
const out = [];
for (const q of ["state=full&range=30d", "state=full&range=30d&grid=retrieving", "state=randy&at=early&range=30d", "state=randy&at=early&range=30d&grid=retrieving", "state=full&range=year", "state=full&range=year&grid=retrieving"]) {
  await page.goto(`http://localhost:3521/insights?view=insights&${q}`, { waitUntil: "networkidle", timeout: 120000 });
  out.push(q.replace("state=", "") + " " + JSON.stringify(await page.evaluate(() => { const r = document.querySelector("[data-numbers-row]").getBoundingClientRect(); const w = [...document.querySelectorAll("h2,h3")].find((h) => /Week by week/i.test(h.textContent))?.getBoundingClientRect(); return { rowH: Math.round(r.height), rowTop: Math.round(r.top + scrollY), weeksTop: w ? Math.round(w.top + scrollY) : null }; })));
}
console.log(n, width, out.join(" | ")); }
await b.close(); }
