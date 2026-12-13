// QA round 1 alignment and size checks. Each line: PASS/FAIL name numbers.
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [1440, 1024, 390, 320]) {
    const p = await (await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, hasTouch: w < 600 })).newPage();
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    const t = `${n} ${w}`;
    for (const path of ["/insights?history=sample", "/insights?view=insights&history=sample"]) {
      await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const vis = (el) => el && el.getClientRects().length > 0;
        const box = (el) => el.getBoundingClientRect();
        const out = {};
        // 5. stat labels share a top / baseline
        const stats = [...document.querySelectorAll("article")].filter((a) => vis(a) && a.closest("[data-numbers-row]"));
        const rows = new Map();
        for (const a of stats) { const k = Math.round(box(a).top / 10); (rows.get(k) || rows.set(k, []).get(k)).push(a); }
        let lab = 0, val = 0;
        for (const row of rows.values()) {
          const l = row.map((a) => [...a.querySelectorAll("*")].find((x) => x.children.length === 0 && /^(Reach|Typical reach|Followers|Engagement rate|Posts this week|New followers)/.test(x.textContent.trim()))).filter(Boolean).map((x) => Math.round(box(x).top));
          const v = row.map((a) => [...a.querySelectorAll("*")].filter((x) => x.children.length === 0 && x.textContent.trim()).sort((x, y) => parseFloat(getComputedStyle(y).fontSize) - parseFloat(getComputedStyle(x).fontSize))[0]).filter(Boolean).map((x) => Math.round(box(x).bottom));
          if (l.length > 1) lab = Math.max(lab, Math.max(...l) - Math.min(...l));
          if (v.length > 1) val = Math.max(val, Math.max(...v) - Math.min(...v));
        }
        out.labels = stats.length ? lab : null; out.values = stats.length ? val : null;
        // 6. tab row: Refreshed centre vs tab centre
        const tab = [...document.querySelectorAll('[role="tab"]')].find(vis);
        const refreshed = [...document.querySelectorAll("p")].find((x) => vis(x) && /^Refreshed/.test(x.textContent));
        out.refreshed = tab && refreshed ? Math.round((box(refreshed).top + box(refreshed).bottom) / 2 - (box(tab).top + box(tab).bottom) / 2) : null;
        // 7. rail head: Live chip centre vs name line centre
        const rail = [...document.querySelectorAll("aside")].find((a) => vis(a) && a.offsetWidth > 300);
        if (rail) {
          const name = rail.querySelector("p.truncate");
          const chip = [...rail.querySelectorAll("span,div")].find((x) => x.children.length <= 2 && /^Live$|^Reading$|^Offline$/.test(x.textContent.trim()) && box(x).height < 40);
          out.chip = name && chip ? Math.round((box(chip).top + box(chip).bottom) / 2 - (box(name).top + box(name).bottom) / 2) : null;
        }
        // 8. "See what drove it" text left vs h1/sentence left
        const sentence = [...document.querySelectorAll("p")].find((x) => vis(x) && /^(Your posts|You’re|Tuesday|Monday|Wednesday|Thursday|Friday|Saturday|Sunday|Your kit)/.test(x.textContent));
        const see = [...document.querySelectorAll("a,button")].find((x) => vis(x) && /See what drove it/.test(x.textContent));
        if (see && sentence) {
          const range = document.createRange(); const tn = [...see.querySelectorAll("*")].concat(see).map((x) => [...x.childNodes].find((c) => c.nodeType === 3 && c.textContent.trim())).find(Boolean);
          if (tn) { range.selectNodeContents(tn); out.see = Math.round(range.getBoundingClientRect().left - box(sentence).left); }
        }
        // 11. empty band: consecutive horizontal rules with nothing between (gap 20–60px, no content)
        out.emptyBand = null;
        const numbers = document.querySelector("[data-numbers-row]");
        const doNext = [...document.querySelectorAll("section")].find((s) => vis(s) && /Do next/i.test(s.getAttribute("aria-label") || ""));
        // Two rules (the last Do next row's bottom border and the numbers' top border) with nothing between.
        if (numbers && doNext && vis(numbers)) { const last = [...doNext.querySelectorAll("li")].pop(); out.emptyBand = last ? parseFloat(getComputedStyle(last).borderBottomWidth) : 0; }
        // 10. strip Copy kit link: one line, 44px
        const copy = [...document.querySelectorAll('button[data-sticky-key="copy"]')].find((x) => vis(x) && /Copy/.test(x.textContent));
        if (copy) { const txt = [...copy.querySelectorAll("span")].filter((x) => vis(x) && x.children.length === 0 && x.textContent.trim()).map((x) => Math.round(box(x).height)); out.copy = `${Math.round(box(copy).height)}h textLineHeights=${txt.join(",")}`; }
        return out;
      });
      if (r.labels != null) check(`${t} ${path} stat labels share a line (item 5)`, r.labels <= 1, `Δ${r.labels}px`);
      if (r.values != null) check(`${t} ${path} stat values share a line (item 5)`, r.values <= 1, `Δ${r.values}px`);
      if (r.refreshed != null) check(`${t} ${path} Refreshed centred on tabs (item 6)`, Math.abs(r.refreshed) <= 1, `Δ${r.refreshed}px`);
      if (r.chip != null) check(`${t} ${path} Live chip centred on name (item 7)`, Math.abs(r.chip) <= 1, `Δ${r.chip}px`);
      if (r.see != null) check(`${t} ${path} See what drove it on the column edge (item 8)`, Math.abs(r.see) <= 1, `Δ${r.see}px`);
      if (r.emptyBand != null) check(`${t} ${path} no empty band under Do next (item 11)`, r.emptyBand === 0, `last Do next row border-bottom ${r.emptyBand}px`);
      if (r.copy) check(`${t} ${path} Copy kit link one line (item 10)`, /^4[4-8]h/.test(r.copy) && r.copy.split("=")[1].split(",").every((h) => Number(h) < 30), r.copy);
    }
    // 12. offline Delete my data target
    await p.goto(base + "/insights?state=offline&history=sample"); await p.waitForLoadState("networkidle");
    const del = p.getByRole("button", { name: "Delete my data" }).filter({ visible: true }).first();
    const bb = await del.boundingBox();
    if (bb) check(`${t} offline Delete my data target (item 12)`, bb.height >= (w < 600 ? 44 : 24), `${Math.round(bb.width)}x${Math.round(bb.height)}`);
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
