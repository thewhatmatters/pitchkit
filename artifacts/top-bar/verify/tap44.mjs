// 44px hit areas on phones, measured with elementFromPoint (touch context, 390).
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
await p.goto(`${base}/signin`); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
async function measure(label, loc) {
  const els = await loc.all();
  for (const [i, el] of els.entries()) {
    const r = await el.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      // Largest square around the centre where every edge point still hits this control.
      let size = 0;
      for (let half = 10; half <= 30; half += 1) {
        const pts = [[cx - half + 0.5, cy], [cx + half - 0.5, cy], [cx, cy - half + 0.5], [cx, cy + half - 0.5]];
        if (pts.every(([x, y]) => { const hit = document.elementFromPoint(x, y); return hit && (hit === node || node.contains(hit) || hit.contains(node) && hit.closest("button,a,[role=tab],[role=menuitem]") === node); })) size = half * 2; else break;
      }
      return { drawn: `${Math.round(box.width)}x${Math.round(box.height)}`, hit: size };
    });
    console.log(r.hit >= 44 ? "OK  " : "LOW ", label, i, "drawn", r.drawn, "hit", r.hit);
  }
}
await p.goto(`${base}/insights?view=kit`); await p.waitForLoadState("networkidle");
await measure("tab", p.locator("header [role=tab]"));
await measure("share", p.locator("header").getByRole("button", { name: "Share kit" }).filter({ visible: true }));
await measure("avatar", p.getByRole("button", { name: "Account menu" }));
await p.getByRole("button", { name: "Account menu" }).click(); await p.waitForTimeout(300);
await measure("menu row", p.getByRole("menuitem"));
await p.keyboard.press("Escape");
await p.goto(`${base}/insights?view=edit`); await p.waitForLoadState("networkidle");
await p.getByRole("button", { name: /^Past brands/ }).filter({ visible: true }).first().click(); await p.waitForTimeout(500);
const dlg = p.getByRole("dialog").first();
await measure("brands add", dlg.getByRole("button", { name: /^Add/ }));
await measure("brands move", dlg.getByRole("button", { name: /^Move / }));
await measure("brands manage", dlg.getByRole("button", { name: /^Manage / }));
await b.close();
