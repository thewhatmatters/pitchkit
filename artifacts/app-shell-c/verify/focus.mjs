// QA round 1: focus checks (Edit kit open/close/preview, Account refusal, cancelled note) + hydration errors.
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const w of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 } });
    const p = await ctx.newPage();
    const errors = [];
    p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 120)));
    p.on("pageerror", (x) => errors.push(String(x).slice(0, 120)));
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    const active = () => p.evaluate(() => { const a = document.activeElement; return a === document.body || !a ? "body" : `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 30)}"`; });
    const tag = `${n} ${w}`;
    // 2. Edit kit focus
    await p.goto(base + "/insights"); await p.waitForLoadState("networkidle");
    if (w >= 1024) {
      await p.locator("[data-edit-trigger]").filter({ visible: true }).first().focus();
      await p.keyboard.press("Enter"); await p.waitForTimeout(400);
      let a = await active(); check(`${tag} edit open`, a !== "body", a);
      await p.getByRole("button", { name: "Preview" }).filter({ visible: true }).first().click(); await p.waitForTimeout(300);
      await p.getByRole("button", { name: "Back to editing" }).filter({ visible: true }).first().focus();
      await p.keyboard.press("Enter"); await p.waitForTimeout(400);
      a = await active(); check(`${tag} back to editing`, a !== "body", a);
      await p.getByRole("button", { name: "Done" }).filter({ visible: true }).first().focus();
      await p.keyboard.press("Enter"); await p.waitForTimeout(400);
      a = await active(); check(`${tag} done → Edit`, /Edit/.test(a), a);
    } else {
      await p.getByRole("button", { name: "Kit menu" }).click(); await p.waitForTimeout(300);
      await p.getByRole("button", { name: /Edit kit/ }).focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(500);
      let a = await active(); check(`${tag} edit open`, a !== "body", a);
      await p.getByRole("button", { name: /^Preview$/ }).filter({ visible: true }).first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(400);
      a = await active(); check(`${tag} preview (bottom bar unmounts)`, a !== "body", a);
      await p.keyboard.press("Enter"); await p.waitForTimeout(400);
      a = await active(); check(`${tag} back to editing`, a !== "body", a);
      await p.getByRole("button", { name: "Done" }).filter({ visible: true }).first().focus(); await p.keyboard.press("Enter"); await p.waitForTimeout(500);
      a = await active(); check(`${tag} done → kit menu`, /Kit menu/.test(a), a);
    }
    // 3. Account refusal focused; cancelled note announced (role=status)
    await p.goto(base + "/settings?error=oauth_account_connected&handle=x"); await p.waitForURL(/view=account/); await p.waitForTimeout(800);
    let a = await active(); check(`${tag} AS-3 refusal focused`, /connected|Instagram/i.test(a) && a.startsWith("div"), a);
    await p.goto(base + "/settings?error=oauth_cancelled"); await p.waitForURL(/view=account/); await p.waitForTimeout(800);
    const st = await p.evaluate(() => [...document.querySelectorAll('[role="status"]')].map((s) => s.textContent.trim()).filter(Boolean).join(" | "));
    check(`${tag} AS-3 cancelled note in role=status`, /cancelled/i.test(st), st.slice(0, 80));
    // 4. hydration
    errors.length = 0;
    await p.goto(base + "/insights?menu=open"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(500);
    check(`${tag} ?menu=open no console errors`, errors.length === 0, errors.join(" || "));
    await ctx.close();
  }
  await b.close();
}
console.log(fails ? `${fails} FAIL` : "ALL PASS");
