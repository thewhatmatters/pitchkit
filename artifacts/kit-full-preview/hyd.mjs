import { chromium } from "playwright";
const base = process.argv[2];
const b = await chromium.launch();
for (const rm of ["reduce", "no-preference"]) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: rm })).newPage();
  await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
  for (const q of ["view=kit", "view=edit", "view=kit&grid=pulling"]) {
    const msgs = [];
    p.removeAllListeners("console"); p.removeAllListeners("pageerror"); p.on("pageerror", (e) => msgs.push("pageerror: " + e.message.slice(0, 300)));
    p.on("console", (m) => { const t = m.text(); if (m.type() === "error" || /hydrat/i.test(t)) msgs.push(m.type() + ": " + t.slice(0, 300)); });
    await p.goto(`${base}/insights?${q}`); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1200);
    console.log(rm, q, msgs.length ? "HYDRATION: " + msgs[0].replace(/\s+/g, " ").slice(0, 260) : "clean");
  }
}
await b.close();
