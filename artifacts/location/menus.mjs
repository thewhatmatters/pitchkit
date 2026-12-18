// WMDS 0.6.1 one-active-row check outside Location: the Logo Select (Edit kit → Past brands → Add)
// and the account MoreMenu (top bar avatar). Keyboard: ↓ moves the active row. Hover: the row under
// the pointer becomes the one active row. Never two filled rows. Local next dev, demo session.
// Usage: node menus.mjs <outDir> [chromium|webkit]
import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3157";
const out = process.argv[2];
const check = (tag, name, ok, detail = "") => console.log(`${ok ? "PASS" : "FAIL"} ${tag} ${name}${detail ? ` — ${detail}` : ""}`);
const state = (page, listSelector) =>
  page.evaluate((sel) => {
    const list = document.querySelector(sel);
    if (!list) return null;
    const rows = [...list.querySelectorAll('[role="option"], [role="menuitem"]')];
    const active = rows.filter((r) => r.hasAttribute("data-active")).map((r) => r.textContent.trim());
    // Filled rows: a background other than transparent.
    const filled = rows.filter((r) => {
      const bg = getComputedStyle(r).backgroundColor;
      return bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
    }).map((r) => r.textContent.trim());
    return { active, filled, rows: rows.map((r) => r.textContent.trim()) };
  }, listSelector);

for (const engine of process.argv[3] ? [process.argv[3]] : ["chromium", "webkit"]) {
  const browser = await { chromium, webkit }[engine].launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(15000);
  const tag = `${engine}-1440`;
  try {
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: "Continue with Instagram" }).click();
    await page.waitForURL(/insights/);

    // MoreMenu: account menu.
    await page.goto(`${BASE}/insights`);
    const trigger = page.getByRole("button", { name: /Account menu/i });
    await trigger.click();
    await page.getByRole("menu").waitFor();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(450); // rows fade their fill over ~300ms
    const k = await state(page, '[role="menu"]');
    check(tag, "MoreMenu keyboard: one active row, one fill", k.active.length === 1 && k.filled.length <= 1, `active ${JSON.stringify(k.active)}, filled ${JSON.stringify(k.filled)}`);
    const items = page.getByRole("menuitem");
    const last = items.last();
    await last.hover();
    await page.waitForTimeout(450); // rows fade their fill over ~300ms
    const h = await state(page, '[role="menu"]');
    const lastText = (await last.textContent()).trim();
    check(tag, "MoreMenu hover: the hovered row is the one active row", h.active.length === 1 && h.active[0] === lastText && h.filled.length <= 1, `active ${JSON.stringify(h.active)}, filled ${JSON.stringify(h.filled)}`);
    await page.screenshot({ path: `${out}/23-moremenu-${tag}.png` });
    await page.keyboard.press("Escape");

    // Select: Logo in the past brand dialog.
    await page.goto(`${BASE}/insights?view=edit`);
    await page.getByRole("button", { name: /^Past brands/ }).click();
    await page.getByRole("dialog").waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
    const select = page.getByRole("combobox", { name: "Logo" });
    // Keyboard path: focus the trigger and open with Enter (WebKit does not focus a clicked button, so a
    // click-opened Select there leaves the arrow keys on the page body; that predates 0.6.1).
    await select.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("listbox").waitFor();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(450); // rows fade their fill over ~300ms
    const sk = await state(page, '[role="listbox"]');
    check(tag, "Select keyboard: one active row, one fill", sk.active.length === 1 && sk.filled.length <= 1, `active ${JSON.stringify(sk.active)}, filled ${JSON.stringify(sk.filled)}`);
    const opt = page.getByRole("option").nth(4);
    await opt.hover();
    await page.waitForTimeout(450); // rows fade their fill over ~300ms
    const sh = await state(page, '[role="listbox"]');
    const optText = (await opt.textContent()).trim();
    check(tag, "Select hover: the hovered row is the one active row", sh.active.length === 1 && sh.active[0] === optText && sh.filled.length <= 1, `active ${JSON.stringify(sh.active)}, filled ${JSON.stringify(sh.filled)}`);
    await page.screenshot({ path: `${out}/24-select-${tag}.png` });
    // Keyboard after hover with the pointer still: the keyboard row wins.
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(450); // rows fade their fill over ~300ms
    const sk2 = await state(page, '[role="listbox"]');
    check(tag, "Select ↓ after hover (pointer still): keyboard row active, one fill", sk2.active.length === 1 && sk2.active[0] !== optText && sk2.filled.length <= 1, `active ${JSON.stringify(sk2.active)}`);
    await page.keyboard.press("Escape");
  } catch (e) {
    console.log(`ERROR ${tag} ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  }
  await browser.close();
}
process.exit(0);
