// Effective tap height of each range radio under a touch (coarse) pointer: elementFromPoint probes above
// and below the visible box until the hit stops being that radio.
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
let fails = 0;
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [320, 390, 768, 1023]) {
    const opts = { viewport: { width: w, height: 844 }, hasTouch: true };
    if (n === "chromium") opts.isMobile = true;
    const p = await (await b.newContext(opts)).newPage();
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    await p.goto(base + "/insights?view=insights&history=sample"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const coarse = matchMedia("(pointer: coarse)").matches;
      const radios = [...document.querySelectorAll('[aria-label="Insights range"] [role="radio"]')].filter((x) => x.getClientRects().length);
      return { coarse, items: radios.map((el) => {
        const b = el.getBoundingClientRect(); const x = b.left + b.width / 2;
        let top = b.top, bottom = b.bottom;
        while (el.contains(document.elementFromPoint(x, top - 0.5))) top -= 0.5;
        while (el.contains(document.elementFromPoint(x, bottom + 0.5))) bottom += 0.5;
        return { box: Math.round(b.height), tap: Math.round((bottom - top) * 2) / 2 };
      }) };
    });
    const ok = r.items.every((i) => i.tap >= 44); if (!ok) fails++;
    console.log(`${ok ? "PASS" : "FAIL"} ${n} ${w} coarse=${r.coarse} ${r.items.map((i) => `box ${i.box} / tap ${i.tap}`).join(", ")}`);
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
