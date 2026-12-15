// WMDS #166 (b): one-step viewport jump 320 → 1440; "More" must never appear in the top bar.
// Based on QA's rep.mjs (resize-only mode, delay 0), but samples every animation frame (rAF) plus every
// mutation and resize event. Usage: node more-flash.mjs <base> [chromium|webkit] [tries per page]
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3241", engineName = "chromium", n = "30"] = process.argv.slice(2);
const N = Number(n);
const b = await (engineName === "webkit" ? webkit : chromium).launch();
const c = await b.newContext({ viewport: { width: 320, height: 900 } });
await c.addInitScript(() => {
  window.__hist = []; window.__frames = 0;
  const check = (src) => {
    const h = document.querySelector("header"); if (!h) return;
    const more = [...h.querySelectorAll("button")].some((x) => /^more/i.test((x.getAttribute("aria-label") ?? x.textContent ?? "").trim()) && x.getBoundingClientRect().width > 0);
    const tabs = [...h.querySelectorAll('[role="tab"]')].filter((x) => x.getBoundingClientRect().width > 0).length;
    const s = `${tabs}${more ? "+More" : ""}@${innerWidth}`;
    const last = window.__hist.at(-1); if (!last || last.s !== s) window.__hist.push({ t: Math.round(performance.now()), s, src });
  };
  const frame = () => { window.__frames++; check("raf"); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  new MutationObserver(() => check("mut")).observe(document, { subtree: true, childList: true, attributes: true });
  addEventListener("resize", () => check("resize"));
});
const p = await c.newPage();
await p.goto(`${base}/signin`); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
const pages = { Kit: "/insights?view=kit", Insights: "/insights?view=insights", Pitches: "/insights?view=pitches" };
let totalBad = 0;
for (const [name, path] of Object.entries(pages)) {
  let flash = 0, stuck = 0, frames = 0;
  for (let i = 0; i < N; i++) {
    await p.setViewportSize({ width: 320, height: 900 });
    await p.goto(base + path, { waitUntil: "load" }); await p.waitForTimeout(700);
    await p.evaluate(() => { window.__hist = []; window.__frames = 0; });
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.waitForTimeout(1200);
    const r = await p.evaluate(() => ({ hist: window.__hist, frames: window.__frames }));
    frames += r.frames;
    const at1440 = r.hist.filter((h) => h.s.endsWith("@1440"));
    const last = r.hist.at(-1)?.s ?? "";
    const isStuck = /More/.test(last) || !last.startsWith("3");
    const isFlash = at1440.some((h) => /More/.test(h.s));
    if (isStuck) stuck++; else if (isFlash) flash++;
    if (isStuck || isFlash) console.log("BAD", name, i, JSON.stringify(r.hist));
  }
  totalBad += flash + stuck;
  console.log(`${engineName} ${name}: ${N} tries, More flash ${flash}, stuck ${stuck}, frames sampled ${frames}`);
}
console.log(engineName, "total bad", totalBad);
await b.close();
