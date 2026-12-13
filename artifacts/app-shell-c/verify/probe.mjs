// Every scroll container that scrolls sideways (not only the document).
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3113", engineName = "chromium", path = "/insights?view=insights&history=sample", widths = "320,340,360"] = process.argv.slice(2);
const engine = engineName === "webkit" ? webkit : chromium;
const b = await engine.launch();
for (const w of widths.split(",").map(Number)) {
  const p = await (await b.newContext({ viewport: { width: w, height: 844 } })).newPage();
  await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
  await p.goto(base + path); await p.waitForLoadState("networkidle");
  const r = await p.evaluate(() => {
    const out = [];
    for (const el of [document.documentElement, ...document.querySelectorAll("body *")]) {
      const cs = getComputedStyle(el);
      const scrolls = el === document.documentElement || /(auto|scroll)/.test(cs.overflowX) || /(auto|scroll)/.test(cs.overflowY);
      if (!scrolls) continue;
      const d = el.scrollWidth - el.clientWidth;
      if (d > 0 && el.clientWidth > 0) out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} +${d}`);
    }
    const rc = document.querySelector('[aria-label="Insights range"]');
    return { out, range: rc ? Math.round(rc.getBoundingClientRect().width) + "/" + Math.round(rc.parentElement.getBoundingClientRect().width) : null };
  });
  console.log(engineName, w, JSON.stringify(r));
}
await b.close();
