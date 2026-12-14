// Tab row at phone widths: all three tabs visible (no More), and what in the row takes room from the tab list.
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
let fails = 0;
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [320, 340, 360, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 844 } })).newPage();
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    for (const path of ["/insights?history=sample", "/insights?view=insights&history=sample", "/insights?view=pitches"]) {
      await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.waitForTimeout(300);
      const r = await p.evaluate(() => {
        const list = [...document.querySelectorAll('[role="tablist"]')].find((x) => x.getClientRects().length && x.getAttribute("aria-label") === "Your Pitchkit");
        if (!list) return { err: "no tablist" };
        const row = list.parentElement; while (row && !(getComputedStyle(row).display === "flex" && row.children.length > 1)) { if (row.parentElement) {} ; break; }
        const shell = list.closest(".flex.min-w-0.items-center") || list.parentElement;
        const tabs = [...list.querySelectorAll('[role="tab"]')].filter((t) => t.getClientRects().length && t.getBoundingClientRect().width > 0).map((t) => t.textContent.trim().replace(/\s+/g, " "));
        const more = [...shell.querySelectorAll("button")].some((x) => x.getClientRects().length && /^More/.test(x.textContent.trim()));
        const cs = getComputedStyle(shell);
        const siblings = [...shell.children].map((c) => `${c.getAttribute("role") || c.tagName.toLowerCase()}:${Math.round(c.getBoundingClientRect().width)}`);
        return { row: Math.round(shell.getBoundingClientRect().width), list: Math.round(list.getBoundingClientRect().width), gap: cs.columnGap, padding: cs.paddingLeft + "/" + cs.paddingRight, siblings: siblings.join(" "), tabs, more };
      });
      const ok = !r.err && !r.more && r.tabs.length === 3; if (!ok) fails++;
      console.log(`${ok ? "PASS" : "FAIL"} ${n} ${w} ${path} row ${r.row} list ${r.list} gap ${r.gap} pad ${r.padding} children [${r.siblings}] tabs ${JSON.stringify(r.tabs)} more=${r.more}`);
    }
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
