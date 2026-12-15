// WMDS #166 (a): the Kit page preview skeleton hydrates under prefers-reduced-motion.
// For each of reduce / no-preference and each page: hydration errors, how often /kit-preview is requested, and whether
// the skeleton shimmer band moves (the /kit-preview answer is held 4 s so the skeleton stays up to be sampled).
// Usage: node reduced-motion.mjs <base> [chromium|webkit]
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3241", engineName = "chromium"] = process.argv.slice(2);
const b = await (engineName === "webkit" ? webkit : chromium).launch();
let fails = 0;
for (const rm of ["reduce", "no-preference"]) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: rm });
  const p = await c.newPage();
  await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
  let previews = 0;
  await c.route(/\/kit-preview(\?|$)/, async (r) => { previews++; await new Promise((z) => setTimeout(z, 4000)); await r.continue(); });
  for (const q of ["view=kit", "view=edit", "view=kit&grid=pulling"]) {
    const msgs = [];
    p.removeAllListeners("console"); p.removeAllListeners("pageerror");
    p.on("pageerror", (e) => msgs.push("pageerror: " + e.message.slice(0, 300)));
    p.on("console", (m) => { const t = m.text(); if (m.type() === "error" || /hydrat/i.test(t)) msgs.push(m.type() + ": " + t.slice(0, 300)); });
    previews = 0;
    await p.goto(`${base}/insights?${q}`, { waitUntil: "domcontentloaded" });
    // Sample the shimmer bands for ~3 s while /kit-preview is held.
    const samples = [];
    for (let i = 0; i < 30; i++) {
      samples.push(await p.evaluate(() => [...document.querySelectorAll("[data-skeleton-shimmer]")].map((s) => {
        const cs = getComputedStyle(s); return `${cs.display}|${cs.transform}`;
      })));
      await p.waitForTimeout(100);
    }
    await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
    const bands = Math.max(...samples.map((s) => s.length));
    const visible = samples.some((s) => s.some((x) => !x.startsWith("none|")));
    const moved = bands > 0 && new Set(samples.map((s) => s.join(","))).size > 1;
    const motionOk = rm === "reduce" ? !visible && !moved : bands === 0 || moved;
    const hydOk = msgs.length === 0;
    const reqOk = q.includes("grid=pulling") ? previews <= 1 : previews === 1;
    if (!(hydOk && reqOk && motionOk)) fails++;
    console.log(`${hydOk && reqOk && motionOk ? "PASS" : "FAIL"} ${engineName} ${rm} ${q}: hydration ${hydOk ? "clean" : msgs[0].replace(/\s+/g, " ").slice(0, 200)}; /kit-preview requests ${previews}; shimmer bands ${bands}, visible ${visible}, moving ${moved}`);
  }
  await c.close();
}
console.log(engineName, "fails", fails);
await b.close();
