// Past brands move / Posts hide save while the dialog is open; then close it (Escape or the Close
// button) and check: focus is back on the opening row, and the changed part is in view.
import { chromium, webkit } from "playwright";
const [base] = process.argv.slice(2);
let fails = 0;
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [390, 320]) {
    for (const how of ["keyboard", "touch"]) {
      for (const which of ["brands", "posts"]) {
        const opts = { viewport: { width: w, height: 844 }, hasTouch: how === "touch" };
        if (n === "chromium" && how === "touch") opts.isMobile = true;
        const ctx = await b.newContext(opts);
        const p = await ctx.newPage();
        await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
        await p.goto(base + "/insights?view=edit"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
        const row = p.getByRole("button", { name: which === "brands" ? /^Past brands/ : /^Posts/ });
        const act = (l) => (how === "touch" ? l.tap() : l.focus().then(() => p.keyboard.press("Enter")));
        await act(row); await p.waitForTimeout(600);
        const before = await p.evaluate(() => document.querySelector("iframe[data-kit-frame]").getAttribute("src"));
        if (which === "brands") {
          const down = p.getByRole("dialog").getByRole("button", { name: /^Move .* down$/ }).first();
          await act(down);
        } else {
          await act(p.getByRole("dialog").getByRole("button", { name: "Hide" }).first()); await p.waitForTimeout(400);
          await act(p.getByRole("alertdialog").getByRole("button", { name: /Hide/ }).last());
        }
        await p.waitForFunction((s) => document.querySelector("iframe[data-kit-frame]").getAttribute("src") !== s, before, { timeout: 15000 });
        await p.waitForTimeout(2000);
        const whileOpen = await p.evaluate(() => Math.round(window.scrollY));
        if (how === "touch") await p.getByRole("dialog").getByRole("button", { name: /close/i }).first().tap();
        else await p.keyboard.press("Escape");
        await p.waitForTimeout(2500);
        const r = await p.evaluate((which) => {
          const f = document.querySelector("iframe[data-kit-frame]");
          const id = which === "brands" ? "brands" : "posts";
          const el = f.contentDocument.getElementById(id);
          const top = Math.round(f.getBoundingClientRect().top + el.getBoundingClientRect().top);
          const a = document.activeElement;
          return { scrollY: Math.round(window.scrollY), targetTop: top, focus: (a?.textContent || a?.tagName || "").trim().slice(0, 30) };
        }, which);
        const ok = r.targetTop >= 0 && r.targetTop < 300 && r.focus.startsWith(which === "brands" ? "Past brands" : "Posts");
        if (!ok) fails++;
        console.log(`${ok ? "PASS" : "FAIL"} ${n} ${w} ${how} ${which}: scrollY while open ${whileOpen} → after close ${r.scrollY}, target top ${r.targetTop}, focus "${r.focus}"`);
        // Undo so the demo stays as it was.
        await act(row); await p.waitForTimeout(600);
        if (which === "brands") {
          const up = p.getByRole("dialog").getByRole("button", { name: /^Move .* up$/ }).nth(1);
          await act(up); await p.waitForTimeout(1200);
        } else {
          const restore = p.getByRole("dialog").getByRole("button", { name: "Restore" });
          if (await restore.count()) { await act(restore.first()); await p.waitForTimeout(1200); }
        }
        await ctx.close();
      }
    }
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
