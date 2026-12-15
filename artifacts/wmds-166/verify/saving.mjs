// WMDS #166 touches the Button loading glyph. Edit profile → Save with the save held 3 s: record what the saving
// button shows and announces (name, aria-busy/disabled, status line text, glyph turning or not) and a screenshot,
// for reduce and no-preference. Run against this branch and main and compare.
// Usage: node saving.mjs <base> <outDir> [chromium|webkit]
import fs from "node:fs";
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3241", out = "out", engineName = "chromium"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await (engineName === "webkit" ? webkit : chromium).launch();
for (const rm of ["no-preference", "reduce"]) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: rm });
  const page = await c.newPage();
  await page.goto(`${base}/signin`); await page.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await page.waitForURL(/insights/);
  await page.goto(`${base}/insights?view=edit`);
  await page.getByRole("button", { name: /^Profile/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog").first(); await dialog.waitFor(); await page.waitForTimeout(300);
  await dialog.getByLabel("City").fill(`Austin ${Date.now() % 1000}`);
  await c.route(/\/api\/kit\/profile/, async (r) => { await new Promise((z) => setTimeout(z, 3000)); await r.continue(); });
  const save = dialog.getByRole("button", { name: /^Save$/ });
  await save.click(); await page.waitForTimeout(400);
  // The Save button as it is now (WMDS may swap the node while it saves): the dialog's button with aria-busy or Saving.
  const handle = await dialog.locator('button[aria-busy="true"], button:has-text("Saving")').first().elementHandle({ timeout: 2000 }).catch(() => null) ?? (await save.elementHandle());
  const read = () => handle.evaluate((el) => {
    const svg = el.querySelector("svg"); const spin = svg?.closest("[style]") ?? svg;
    const live = [...document.querySelectorAll('[role="status"],[aria-live]')].map((n) => (n.textContent || "").trim()).filter(Boolean);
    return { html: el.outerHTML.replace(/ class="[^"]*"/g, "").replace(/ style="[^"]*"/g, "").replace(/<path[^>]*>/g, "").slice(0, 500), text: (el.textContent || "").trim(), ariaBusy: el.getAttribute("aria-busy"), ariaDisabled: el.getAttribute("aria-disabled"), disabled: el.disabled, label: el.getAttribute("aria-label"), transform: spin ? getComputedStyle(spin).transform : null, live };
  });
  const a = await read(); await page.waitForTimeout(250); const bb = await read();
  const box = await handle.boundingBox();
  if (box) await page.screenshot({ path: `${out}/saving-${engineName}-${rm}.png`, clip: { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: box.height + 16 } });
  const snap = await dialog.ariaSnapshot().catch(() => "");
  console.log(engineName, rm, JSON.stringify({ text: a.text, ariaBusy: a.ariaBusy, ariaDisabled: a.ariaDisabled, disabled: a.disabled, label: a.label, live: a.live, glyphTurning: a.transform !== bb.transform, transform: a.transform }));
  console.log("  html:", a.html, "| dialog has Saving:", /Saving/.test(snap));
  await c.close();
}
await b.close();
