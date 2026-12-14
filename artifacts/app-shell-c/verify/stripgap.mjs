// Phone strip: gap between the avatar and the start of the name text (want 12px).
import { chromium, webkit } from "playwright";
let fails = 0;
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [320, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 844 } })).newPage();
    await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    await p.goto("http://Bos-Mac-mini.local:3113/insights?history=sample"); await p.waitForLoadState("networkidle");
    for (const state of ["resting", "collapsed"]) {
      if (state === "collapsed") { await p.goto("http://Bos-Mac-mini.local:3113/insights?view=insights&history=sample"); await p.waitForLoadState("networkidle"); }
      const gap = await p.evaluate(() => {
        const btn = [...document.querySelectorAll("[data-allow-truncate]")].find((x) => x.tagName === "BUTTON" && x.getClientRects().length && x.getBoundingClientRect().height > 0);
        if (!btn) return null;
        const avatar = btn.previousElementSibling; const text = [...btn.querySelectorAll("span")].find((s) => s.children.length === 0 && s.textContent.trim());
        return Math.round(text.getBoundingClientRect().left - avatar.getBoundingClientRect().right);
      });
      const ok = gap === 12; if (!ok) fails++;
      console.log(`${ok ? "PASS" : "FAIL"} ${n} ${w} ${state} avatar→name ${gap}px`);
    }
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
