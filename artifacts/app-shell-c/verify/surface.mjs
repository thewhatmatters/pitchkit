// (a) Under 1024 the shell's page surface runs edge to edge (no outer margin, no radius).
// (b) No grey ground behind the Pitches heading, the New pitch form card or the Edit preview notice:
//     every painted ancestor between the element and the page surface has the surface colour.
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [320, 390, 768, 1023, 1440]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 844 } })).newPage();
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    await p.goto(base + "/insights?history=sample"); await p.waitForLoadState("networkidle");
    if (w < 1024) {
      const r = await p.evaluate(() => {
        const main = document.querySelector("main"); let surface = main;
        while (surface && !/rounded/.test(String(surface.className)) && !/bg-surface/.test(String(surface.className))) surface = surface.parentElement;
        surface = surface || main.parentElement;
        const b = surface.getBoundingClientRect(); const cs = getComputedStyle(surface);
        return { left: Math.round(b.left), right: Math.round(innerWidth - b.right), radius: cs.borderTopLeftRadius };
      });
      check(`${n} ${w} surface edge to edge`, r.left === 0 && r.right === 0 && (r.radius === "0px" || r.radius === ""), `left ${r.left}px right ${r.right}px radius ${r.radius}`);
    }
    for (const [label, path, find] of [
      ["Pitches heading", "/insights?view=pitches", 'p:has-text("One link per brand")'],
      ["Pitches form card", "/insights?view=pitches", 'section[aria-labelledby="new-pitch"]'],
      ["Edit preview notice", "/insights?view=edit", 'div[data-theme="light"]:has(:text("Brands can’t reach you yet"))'],
    ]) {
      await p.goto(base + path); await p.waitForLoadState("networkidle");
      const el = p.locator(find).filter({ visible: true }).first();
      if (!(await el.count())) { console.log(`SKIP ${n} ${w} ${label} (not on page)`); continue; }
      const r = await el.evaluate((node) => {
        const probe = document.createElement("div"); probe.className = "bg-surface"; document.body.appendChild(probe);
        const surface = getComputedStyle(probe).backgroundColor; probe.remove();
        const bad = [];
        for (let a = node; a && a.tagName !== "MAIN" && a !== document.body; a = a.parentElement) {
          const bg = getComputedStyle(a).backgroundColor;
          if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent" && bg !== surface) bad.push(`${a.tagName.toLowerCase()}.${String(a.className).slice(0, 40)} ${bg}`);
        }
        return { surface, bad };
      });
      check(`${n} ${w} no grey behind ${label}`, r.bad.length === 0, r.bad.length ? r.bad.join(" | ") : `surface ${r.surface}`);
    }
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
