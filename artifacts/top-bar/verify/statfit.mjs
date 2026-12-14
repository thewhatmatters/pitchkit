// Kit card stat labels: each line of text must end inside the tile's padding (right edge of the text
// ≤ the tile's inner edge), three across. Uses Range rects so the measured edge is the glyphs, not the box.
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
let bad = 0;
for (const engine of [chromium, webkit]) {
  const b = await engine.launch();
  for (const width of [320, 340, 360, 375, 383, 384, 390, 414, 1024, 1440]) {
    const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
    await p.goto(`${base}/signin`); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    await p.goto(`${base}/insights?view=kit&state=full`); await p.waitForLoadState("networkidle"); await p.waitForTimeout(400);
    const rows = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll("[data-kit-card] article")].filter((a) => a.getBoundingClientRect().width > 0);
      const tops = new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().top)));
      return { across: tiles.length === 3 && tops.size === 1, items: tiles.map((t) => {
        const cs = getComputedStyle(t);
        const box = t.getBoundingClientRect();
        const inner = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
        const label = t.querySelector("span");
        const range = document.createRange(); range.selectNodeContents(label);
        const right = Math.max(...[...range.getClientRects()].map((r) => r.right));
        return { label: label.textContent.replace(/­/g, ""), over: Math.round((right - inner) * 10) / 10 };
      }) };
    });
    for (const it of rows.items) {
      const fail = it.over > 0.5;
      if (fail) bad++;
      console.log(fail ? "OVER" : "ok  ", engine.name(), width, it.label, "text end vs inner edge", it.over);
    }
    if (!rows.across) { bad++; console.log("NOT THREE ACROSS", engine.name(), width); }
  }
  await b.close();
}
console.log("bad", bad);
