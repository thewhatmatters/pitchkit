import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pw = require("/Users/bojacksondaniel/Development/wmds/node_modules/playwright");
const base = process.env.BASE || "http://localhost:3124";
const measure = (p) => p.evaluate(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 100) / 100).join(","); };
  const canvas = document.querySelector("[data-kit-canvas]");
  const sw = document.querySelector("[role=radiogroup][aria-label='Preview size']");
  const h2 = [...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Your kit link");
  const side = canvas.closest(".grid").children[1];
  const linkCard = [...side.children[0].children].find((c) => c.contains(h2));
  const doNext = document.querySelector("section[aria-label='Do next']");
  const f = document.querySelector("[data-kit-frame]");
  const m = getComputedStyle(f).transform.match(/matrix\(([\d.]+)/);
  const buttons = [...doNext.querySelectorAll("button:not([aria-label])")].map((b) => Math.round(b.getBoundingClientRect().height));
  return { canvas: r(canvas), switch: r(sw), linkCard: r(linkCard), doNext: r(doNext), pageH: document.documentElement.scrollHeight, scrollY: Math.round(scrollY), size: document.querySelector("[data-kit-preview-size]").dataset.kitPreviewSize, scale: m ? +(+m[1]).toFixed(4) : 1, canvasW: Math.round(canvas.getBoundingClientRect().width), doNextBtnH: buttons.join("/") };
});
const keys = ["canvas", "switch", "linkCard", "doNext", "pageH", "scrollY"];
let allSame = true;
for (const engine of ["chromium", "webkit"]) for (const w of [1440, 1280, 1024]) for (const scrolled of [false, true]) {
  const browser = await pw[engine].launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(base + "/auth/instagram"); await p.goto(base + "/insights?view=kit"); await p.waitForTimeout(2500);
  if (scrolled) { await p.evaluate(() => scrollTo(0, 150)); await p.waitForTimeout(300); }
  const a = await measure(p);
  const press = async (name) => { const bx = await p.getByRole("radio", { name }).boundingBox(); await p.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.waitForTimeout(700); };
  await press("Desktop");
  const b = await measure(p);
  await press("Phone");
  const c = await measure(p);
  const diff = keys.filter((k) => a[k] !== b[k] || a[k] !== c[k]);
  if (diff.length) allSame = false;
  console.log(`${engine} ${w} ${scrolled ? "scrolled" : "top"}: ${diff.length ? "DIFF " + diff.map((k) => `${k} ${a[k]} -> ${b[k]} -> ${c[k]}`).join("; ") : "same"} | canvas ${a.canvas} switch ${a.switch} link ${a.linkCard} doNext ${a.doNext} pageH ${a.pageH} scrollY ${a.scrollY} | ${a.size}->${b.size}->${c.size} desktop scale ${b.scale} (canvas ${b.canvasW}/1280=${(b.canvasW / 1280).toFixed(4)}) doNext btn h ${a.doNextBtnH}`);
  await browser.close();
}
console.log("ALL SAME:", allSame);
