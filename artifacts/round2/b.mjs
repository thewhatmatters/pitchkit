import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2] ?? "/tmp/pw-r2/shots";
const out = [];
for (const [ename, engine] of [["chromium", chromium], ["webkit", webkit]]) {
  const browser = await engine.launch();
  for (const width of [1440, 390]) {
    const phone = width === 390;
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone && ename === "chromium", timezoneId: "America/Chicago" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    // 5. Too many tries: preview state, then the real flow with 222222 and the clock moved on.
    await page.clock.install();
    await page.goto(`${BASE}/signin?preview=signin&step=code&state=tries`, { waitUntil: "networkidle" });
    const triesPreview = await page.evaluate(() => ({ text: document.querySelector("form")?.innerText.match(/Too many tries[^\n]*/)?.[0], resend: /Resend code|Resend in/.test(document.querySelector("form")?.innerText ?? "") }));
    await page.goto(`${BASE}/signin?preview=signin`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Email me a code/ }).click();
    await page.waitForURL(/step=code/);
    await page.locator("input[autocomplete=one-time-code]").first().fill("222222");
    await page.waitForFunction(() => /Too many tries/.test(document.body.innerText), null, { timeout: 15000 });
    const locked = await page.evaluate(() => ({ text: document.body.innerText.match(/Too many tries[^\n]*/)?.[0], resend: /Resend/.test(document.querySelector("form").innerText) }));
    await page.locator("input[autocomplete=one-time-code]").first().fill("1");
    const afterType = await page.evaluate(() => ({ msg: /Too many tries/.test(document.body.innerText), resend: /Resend/.test(document.querySelector("form").innerText) }));
    if (phone) await page.screenshot({ path: `${OUT}/tries-locked-${width}-${ename}.png` });
    await page.clock.fastForward("13:00");
    await page.waitForTimeout(300);
    const unlocked = await page.evaluate(() => ({ msg: /Too many tries/.test(document.body.innerText), resend: document.querySelector("form").innerText.match(/Resend[^\n]*/)?.[0] ?? null }));
    out.push({ ename, width, triesPreview, locked, afterType, unlocked });
    await ctx.close();
    // 3 + 6 need the demo session (fresh context, real clock).
    const ctx2 = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone && ename === "chromium", timezoneId: "America/Chicago" });
    const p2 = await ctx2.newPage();
    p2.on("pageerror", (e) => errors.push(String(e)));
    await p2.goto(`${BASE}/signin`);
    await p2.getByRole("button", { name: /Continue with Instagram/i }).click();
    await p2.waitForURL(/insights/, { timeout: 60000 });
    await p2.goto(`${BASE}/insights?view=pitches`, { waitUntil: "networkidle" });
    if (!(await p2.locator("[data-pitch-row]").count())) {
      for (const [brand, date] of [["QA live", ""], ["QA expired", "2026-12-01"]]) {
        await p2.getByRole("button", { name: /New pitch/ }).first().click();
        const dlg = p2.getByRole("dialog");
        await dlg.getByLabel("Brand", { exact: true }).fill(brand);
        if (date) await dlg.getByLabel(/Valid until/).fill(date).catch(() => {});
        await dlg.getByRole("button", { name: /Create/ }).click();
        await p2.waitForTimeout(1500);
        await p2.keyboard.press("Escape").catch(() => {});
      }
      await p2.goto(`${BASE}/insights?view=pitches`, { waitUntil: "networkidle" });
    }
    const pitchButtons = await p2.evaluate(() => [...document.querySelectorAll("[data-pitch-row]")].map((row) => [...row.querySelectorAll("a[class*=px-4], button")].filter((b) => b.getClientRects().length).map((b) => `${b.innerText.trim()}:${Math.round(b.getBoundingClientRect().height)}`)));
    await p2.locator("[data-pitch-row]").first().screenshot({ path: `${OUT}/pitch-row-${width}-${ename}.png` });
    // 6. Disconnect Instagram… by mouse, Keep connected → focus back on the trigger.
    await p2.goto(`${BASE}/insights?view=account`, { waitUntil: "networkidle" });
    const trig = p2.locator("[data-disconnect-trigger]").filter({ visible: true }).first();
    await trig.click();
    await p2.getByRole("alertdialog").getByRole("button", { name: /Keep connected/ }).click();
    await p2.waitForTimeout(500);
    const focusBack = await p2.evaluate(() => ({ onTrigger: document.activeElement?.hasAttribute("data-disconnect-trigger") ?? false, active: document.activeElement?.tagName + ":" + (document.activeElement?.innerText ?? "").slice(0, 30) }));
    out.push({ ename, width, pitchButtons, focusBack, errors: errors.slice(0, 3) });
    await ctx2.close();
  }
  await browser.close();
}
console.log(JSON.stringify(out, null, 0).replace(/\},\{"ename/g, '},\n{"ename'));
