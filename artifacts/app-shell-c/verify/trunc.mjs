// No label in a SegmentedControl, Tab, Button or Badge is cut off, at every width, every screen, both engines.
// Any other truncated text fails too, unless marked data-allow-truncate (listed as INFO with counts).
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3113", engines = "chromium,webkit", widthsArg = "320,340,359,360,375,390,414,430,768,1023,1024,1440", filter = ""] = process.argv.slice(2);
const SCREENS = [
  ["Today", "/insights?history=sample"], ["Today first", "/insights?state=first&history=sample"], ["Today long", "/insights?state=long&history=sample"],
  ["Insights 30d", "/insights?view=insights&history=sample"], ["Insights 90d", "/insights?view=insights&range=90d&history=sample"], ["Insights year", "/insights?view=insights&range=year&history=sample"],
  ["Insights 7d", "/insights?view=insights&range=7d&history=sample"], ["History empty", "/insights?view=insights&history=empty"],
  ["Pitches", "/insights?view=pitches"], ["Account", "/insights?view=account"], ["Account refusal", "/insights?view=account&error=oauth_account_connected&handle=x"],
  ["Edit", "/insights?view=edit"], ["Empty", "/insights?grid=pulling"], ["Offline", "/insights?state=offline&history=sample"], ["Menu", "/insights?menu=open&history=sample"],
  ["Share", "/insights?history=sample", "share"],
];
let fails = 0, infos = new Map();
for (const name of engines.split(",")) {
  const engine = name === "webkit" ? webkit : chromium;
  const b = await engine.launch();
  for (const w of widthsArg.split(",").map(Number)) {
    const p = await (await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 } })).newPage();
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    for (const [screen, path, action] of SCREENS) {
      if (filter && !screen.includes(filter)) continue;
      await p.goto(base + path); await p.waitForLoadState("networkidle"); await p.waitForTimeout(250);
      if (action === "share") await p.getByRole("button", { name: /^Share$/ }).filter({ visible: true }).first().click().then(() => p.waitForTimeout(300)).catch(() => {});
      const found = await p.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll("body *")) {
          if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || !el.getClientRects().length) continue;
          const cs = getComputedStyle(el);
          const clips = cs.textOverflow === "ellipsis" || cs.overflowX === "hidden" || cs.overflowX === "clip";
          // Visually hidden text (sr-only, 1px boxes) is meant to be clipped.
          if (!clips || !el.textContent.trim() || el.clientWidth <= 1 || el.closest(".sr-only")) continue;
          if (el.scrollWidth <= el.clientWidth + 1) continue;
          const control = el.closest('button, [role="tab"], [role="radio"], a, [class*="rounded-full"], [data-badge]');
          const kind = el.closest('[role="radio"]') ? "SegmentedControl" : el.closest('[role="tab"]') ? "Tab" : el.closest("button, a") ? "Button" : /rounded-full/.test(String(control?.className)) ? "Badge" : "text";
          const allowed = !!el.closest("[data-allow-truncate]");
          out.push({ kind, allowed, text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 40), over: el.scrollWidth - el.clientWidth });
        }
        return out;
      });
      for (const f of found) {
        const key = `${name} ${w} ${screen}: ${f.kind} "${f.text}" +${f.over}px`;
        // Any truncated text fails unless marked data-allow-truncate (spec'd Long content truncation).
        if (!f.allowed) { fails++; console.log("FAIL " + key); }
        else infos.set(`${f.kind}${f.allowed ? " (allowed)" : ""} "${f.text}"`, (infos.get(`${f.kind}${f.allowed ? " (allowed)" : ""} "${f.text}"`) || 0) + 1);
      }
    }
    await p.context().close();
  }
  await b.close();
}
for (const [k, v] of infos) console.log(`INFO ${k} ×${v}`);
console.log(fails ? `${fails} FAIL` : "ALL PASS");
