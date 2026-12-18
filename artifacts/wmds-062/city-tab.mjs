// After Tab from State, is City fully inside the Edit profile dialog's scrolling body?
// Fills Country and State through the UI (no save), focuses State, presses Tab, then measures
// City's input bottom against the visible bottom of the scrolling body. Local next start on :3157.
// Usage: PW_DIR=<playwright install> node artifacts/wmds-062/city-tab.mjs [chromium|webkit]
import { createRequire } from "node:module";

const require = createRequire(process.env.PW_DIR ? `${process.env.PW_DIR}/package.json` : new URL("../../.cursor/skills/verify-pitchkit/helpers/package.json", import.meta.url));
const pw = require("playwright");
const BASE = "http://localhost:3157";
const engines = process.argv[2] ? [process.argv[2]] : ["chromium", "webkit"];
const sizes = [
  { width: 1440, height: 900 },
  { width: 1440, height: 760 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 390, height: 664 },
];

const measure = (page) =>
  page.evaluate(() => {
    const city = document.querySelector('[role="dialog"] input[aria-label="City"], [role="dialog"] [role="combobox"][id]');
    const all = [...document.querySelectorAll('[role="dialog"] [role="combobox"]')];
    const input = all.find((el) => document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim() === "City") ?? city;
    let body = input.parentElement;
    while (body && !["auto", "scroll"].includes(getComputedStyle(body).overflowY)) body = body.parentElement;
    const shell = input.closest("div[class*='rounded'], div") ?? input;
    const r = input.getBoundingClientRect();
    const s = shell.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    const visibleBottom = b.top + body.clientHeight;
    return {
      focused: document.activeElement === input,
      inputBottom: Math.round(r.bottom * 10) / 10,
      shellBottom: Math.round(s.bottom * 10) / 10,
      bodyBottom: Math.round(visibleBottom * 10) / 10,
      past: Math.round((s.bottom - visibleBottom) * 10) / 10,
      scrollTop: Math.round(body.scrollTop),
      maxScroll: body.scrollHeight - body.clientHeight,
    };
  });

for (const engine of engines) {
  const browser = await pw[engine].launch();
  for (const size of sizes) {
    const phone = size.width < 768;
    const ctx = await browser.newContext({ viewport: size, hasTouch: phone, isMobile: phone && engine === "chromium" });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: "Continue with Instagram" }).click();
    await page.waitForURL(/insights/);
    await page.goto(`${BASE}/insights?view=edit`);
    await page.getByRole("button", { name: /^Profile/ }).click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(600);
    const country = page.getByRole("combobox", { name: "Country" });
    await country.click();
    await country.pressSequentially("united states", { delay: 20 });
    await page.getByRole("option", { name: /^United States/ }).first().click();
    const state = page.getByRole("combobox", { name: "State" });
    await state.click();
    await state.pressSequentially("texas", { delay: 20 });
    await page.getByRole("option", { name: /^Texas/ }).first().click();
    await page.waitForTimeout(300);
    // Start from the top of the body each time, then Tab from State to City (the clear button is out of the tab order).
    await page.evaluate(() => {
      const el = document.querySelector('[role="dialog"] input');
      let body = el.parentElement;
      while (body && !["auto", "scroll"].includes(getComputedStyle(body).overflowY)) body = body.parentElement;
      body.scrollTop = 0;
    });
    await state.focus();
    await page.waitForTimeout(300);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(600);
    const m = await measure(page);
    console.log(`${m.past > 0.5 ? "PAST" : "OK  "} ${engine}-${size.width}x${size.height} City focused=${m.focused} shell bottom ${m.shellBottom} input bottom ${m.inputBottom} body visible bottom ${m.bodyBottom} → past by ${m.past}px (scrollTop ${m.scrollTop}/${m.maxScroll})`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/city-tab-${engine}-${size.width}x${size.height}.png` });
    await ctx.close();
  }
  await browser.close();
}
