// Hydration across engines and browser time zones (server runs in the Mac's zone / UTC on Workers).
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
const PATHS = ["/insights?history=sample", "/insights?view=insights&history=sample", "/insights?view=insights&range=year&history=sample", "/insights?view=pitches", "/insights?view=account", "/insights?view=edit", "/insights?state=first&history=sample", "/insights?state=offline&history=sample", "/insights?grid=pulling"];
let fails = 0;
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const tz of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: tz, locale: tz === "Pacific/Auckland" ? "en-NZ" : "en-US" });
    const p = await ctx.newPage();
    const errs = [];
    p.on("console", (m) => m.type() === "error" && errs.push(m.text().replace(/\s+/g, " ").slice(0, 300)));
    p.on("pageerror", (x) => errs.push(String(x).slice(0, 300)));
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    for (const path of PATHS) {
      errs.length = 0;
      await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.waitForTimeout(400);
      const ok = errs.length === 0; if (!ok) fails++;
      console.log(`${ok ? "PASS" : "FAIL"} ${n} ${tz} ${path}${ok ? "" : " :: " + errs[0]}`);
    }
    await ctx.close();
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
