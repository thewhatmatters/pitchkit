import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pw = require("/Users/bojacksondaniel/Development/wmds/node_modules/playwright");
const base = "http://localhost:3124";
const label = process.argv[2] || "";
const SIZES = [[1440, 900], [1440, 760], [1280, 800], [1024, 768], [1024, 760]];
const measure = (p) => p.evaluate(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 100) / 100).join(","); };
  const canvas = document.querySelector("[data-kit-canvas]");
  const sw = document.querySelector("[role=radiogroup][aria-label='Preview size']");
  const h2 = [...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Your kit link");
  const side = canvas.closest(".grid").children[1];
  const link = [...side.children[0].children].find((c) => c.contains(h2));
  const dn = document.querySelector("section[aria-label='Do next']");
  return { canvas: r(canvas), switch: r(sw), link: r(link), doNext: r(dn), pageH: document.documentElement.scrollHeight, scrollY: Math.round(scrollY * 100) / 100, checked: sw.querySelector("[aria-checked=true]").textContent.trim(), rows: dn.querySelectorAll("h3").length, switchTop: Math.round(sw.getBoundingClientRect().top * 100) / 100 };
});
const keys = ["canvas", "switch", "link", "doNext", "pageH", "scrollY"];
let ok = true;
for (const engine of ["chromium", "webkit"]) {
  const browser = await pw[engine].launch();
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    await p.goto(base + "/auth/instagram"); await p.goto(base + "/insights?view=kit"); await p.waitForTimeout(2200);
    const res = [];
    for (const pos of ["0", "mid", "end"]) {
      await p.evaluate((pos) => { const max = document.documentElement.scrollHeight - innerHeight; scrollTo(0, pos === "0" ? 0 : pos === "mid" ? Math.round(max / 2) : max); }, pos);
      await p.waitForTimeout(300);
      const a = await measure(p);
      const press = async () => { const bx = await p.evaluate(() => { const target = [...document.querySelectorAll("[role=radiogroup][aria-label='Preview size'] [role=radio]")].find((x) => x.getAttribute("aria-checked") !== "true"); const b = target.getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2; return { x, y, hit: target.contains(document.elementFromPoint(x, y)) }; }); await p.mouse.click(bx.x, bx.y); await p.waitForTimeout(600); return bx.hit; };
      const hit1 = await press(); const b = await measure(p);
      const hit2 = await press(); const c = await measure(p);
      const diff = keys.filter((k) => a[k] !== b[k] || a[k] !== c[k]);
      const toggled = a.checked !== b.checked && b.checked !== c.checked;
      const good = !diff.length && toggled && hit1 && hit2 && (pos !== "end" || a.switchTop >= 64);
      if (!good) ok = false;
      res.push(`${pos}: switchTop ${a.switchTop} scrollY ${a.scrollY} toggled ${toggled} hit ${hit1 && hit2} ${diff.length ? "DIFF " + diff.join(",") : "same"}`);
    }
    const m = await measure(p);
    console.log(`${label} ${engine} ${w}x${h} rows ${m.rows} pageH ${m.pageH} canvas ${m.canvas} | ${res.join(" | ")}`);
    await ctx.close();
  }
  await browser.close();
}
console.log(label, "ALL OK:", ok);
