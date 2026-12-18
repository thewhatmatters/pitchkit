// WMDS 0.6.2 Combobox fixes, in Edit profile → Location (local next start on :3157, places loaded):
// (1) City: Enter while the search is loading keeps the typed text and picks nothing; Enter after the
//     results arrive picks the active row. The city route is held back 1.5 s with page.route.
// (2) Touch (390, hasTouch): the clear control's hit area is 44 × 44 and a tap at the end of the text
//     does not clear the field (probed with elementFromPoint).
// Usage: PW_DIR=<playwright install> node artifacts/wmds-062/combobox.mjs [chromium|webkit]
import { createRequire } from "node:module";

const require = createRequire(process.env.PW_DIR ? `${process.env.PW_DIR}/package.json` : new URL("../../.cursor/skills/verify-pitchkit/helpers/package.json", import.meta.url));
const pw = require("playwright");
const BASE = "http://localhost:3157";
const engines = process.argv[2] ? [process.argv[2]] : ["chromium", "webkit"];
const check = (tag, name, ok, detail = "") => console.log(`${ok ? "PASS" : "FAIL"} ${tag} ${name}${detail ? ` — ${detail}` : ""}`);

async function open(browser, engine, size) {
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
  return { ctx, page };
}

for (const engine of engines) {
  const browser = await pw[engine].launch();

  // (1) Enter while loading.
  {
    const size = { width: 1440, height: 900 };
    const tag = `${engine}-1440`;
    const { ctx, page } = await open(browser, engine, size);
    await page.route("**/api/places/cities**", async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    const city = page.getByRole("combobox", { name: "City" });
    await city.click();
    await city.pressSequentially("york", { delay: 20 });
    await page.waitForTimeout(400); // debounce passed, request held: loading
    const busy = await city.getAttribute("aria-busy").catch(() => null);
    const listBusy = await page.locator('[role="listbox"][aria-busy="true"], [aria-busy="true"]').count();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    const text = await city.inputValue();
    check(tag, "Enter while loading keeps the typed text", text === "york", `field "${text}" (busy markers: ${busy ?? "-"} / ${listBusy})`);
    await page.getByRole("option").first().waitFor({ timeout: 10000 });
    const stillText = await city.inputValue();
    const first = await page.getByRole("option").first().textContent();
    check(tag, "nothing picked during the search", stillText === "york", `field "${stillText}" once results arrived (first row "${first?.trim()}")`);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const picked = await city.inputValue();
    const state = await page.getByRole("combobox", { name: "State" }).inputValue();
    check(tag, "Enter after the results picks the active row", picked !== "york" && picked.length > 0, `City "${picked}", State "${state}"`);
    await page.screenshot({ path: `${process.env.SHOTS ?? "/tmp"}/enter-loading-${tag}.png` });
    await ctx.close();
  }

  // (2) Clear tap area on touch.
  {
    const size = { width: 390, height: 844 };
    const tag = `${engine}-390`;
    const { ctx, page } = await open(browser, engine, size);
    const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
    const country = page.getByRole("combobox", { name: "Country" });
    await country.scrollIntoViewIfNeeded();
    const clear = page.getByRole("button", { name: /clear country/i });
    const area = await clear.evaluate((btn) => {
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hits = (x, y) => { const el = document.elementFromPoint(x, y); return !!el && (el === btn || btn.contains(el)); };
      let left = 0, right = 0, up = 0, down = 0;
      while (hits(cx - left - 0.5, cy) && left < 60) left += 0.5;
      while (hits(cx + right + 0.5, cy) && right < 60) right += 0.5;
      while (hits(cx, cy - up - 0.5) && up < 60) up += 0.5;
      while (hits(cx, cy + down + 0.5) && down < 60) down += 0.5;
      const input = btn.closest("div")?.parentElement?.querySelector("input") ?? document.querySelector('input[role="combobox"]');
      // Where the typed text ends: measure "United States" in the input's font.
      const cs = getComputedStyle(input);
      const c = document.createElement("canvas").getContext("2d");
      c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const ir = input.getBoundingClientRect();
      const textEnd = ir.left + parseFloat(cs.paddingLeft) + c.measureText(input.value).width;
      return { w: left + right + 1, h: up + down + 1, hitLeft: cx - left, textEnd, circle: [Math.round(r.width), Math.round(r.height)] };
    });
    check(tag, `clear hit area 44 × 44 on touch (pointer: coarse = ${coarse})`, area.w >= 43.5 && area.w <= 45 && area.h >= 43.5 && area.h <= 45, `hit ${area.w} × ${area.h}, drawn ${area.circle.join(" × ")}`);
    check(tag, "hit area stops where the text ends", area.hitLeft >= area.textEnd - 0.5, `hit starts x=${area.hitLeft.toFixed(1)}, text ends x=${area.textEnd.toFixed(1)}`);
    // Tap the last letters of the text: the field keeps its value.
    const box = await country.boundingBox();
    await page.touchscreen.tap(Math.min(area.textEnd - 3, area.hitLeft - 2), box.y + box.height / 2);
    await page.waitForTimeout(200);
    check(tag, "tap on the end of the text does not clear", (await country.inputValue()) === "United States", `field "${await country.inputValue()}"`);
    await clear.tap();
    await page.waitForTimeout(200);
    check(tag, "tap on the clear control clears", (await country.inputValue()) === "", `field "${await country.inputValue()}"`);
    await ctx.close();
  }
  await browser.close();
}
