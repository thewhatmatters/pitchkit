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
    // Zoned values for a fixed instant near midnight UTC (`?state=midnight`): the server HTML (first
    // render, UTC) and the hydrated page (the browser's zone). Expected values come from Intl in Node.
    for (const [state, iso] of [["midnight", "2026-11-30T23:30:00.000Z"], ["midnight-early", "2026-12-01T00:30:00.000Z"]]) {
    const instant = new Date(iso);
    const md = (d, zone) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: zone }).format(d);
    const wd = (d, zone) => new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: zone }).format(d);
    const postAt = new Date(`${new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)}${iso.slice(10)}`);
    const grab = (text, re) => (text.match(re) || [])[1] ?? "(none)";
    const strip = (html) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "’").replace(/\s+/g, " ");
    for (const [label, path, re, expectUtc, expectZone] of [
      ["Refreshed (tab row)", `/insights?state=${state}`, /Refreshed ([A-Z][a-z]{2} \d+)/, md(instant, "UTC"), md(instant, tz)],
      ["Today weekday sentence", `/insights?state=${state}`, /([A-Z][a-z]+day)’s (?:Reel|post|carousel)/, wd(postAt, "UTC"), wd(postAt, tz)],
      ["Account connected", `/insights?view=account&state=${state}`, /connected ([A-Z][a-z]{2} \d+)/, md(instant, "UTC"), md(instant, tz)],
    ]) {
      const server = grab(strip(await (await p.request.get(base + path)).text()), re);
      await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
      const hydrated = grab((await p.locator("body").textContent()).replace(/\s+/g, " ").replace(/'/g, "’"), re);
      const norm = (v) => v.replace(/^([A-Z])([A-Z]{2})/, (_, a, b) => a + b.toLowerCase());
      const ok = norm(server) === expectUtc && norm(hydrated) === expectZone; if (!ok) fails++;
      console.log(`${ok ? "PASS" : "FAIL"} ${n} ${tz} ${label} @${iso.slice(11, 16)}Z: server "${server}" (want ${expectUtc}) → hydrated "${hydrated}" (want ${expectZone})`);
    }
    }
    await ctx.close();
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
