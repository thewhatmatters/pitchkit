// Share popover by keyboard, Chromium and WebKit (WebKit moves focus between controls with Option+Tab).
import { chromium, webkit } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
const lines = [];
for (const [name, engine] of [["chromium", chromium], ["webkit", webkit]]) {
  const TAB = name === "webkit" ? "Alt+Tab" : "Tab";
  const SHIFT_TAB = name === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab";
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(base + "/signin");
  await p.getByRole("button", { name: /Continue with Instagram/i }).first().click();
  await p.waitForURL(/insights/);
  await p.waitForLoadState("networkidle");
  const active = () =>
    p.evaluate(() => {
      const a = document.activeElement;
      const label = (a?.getAttribute("aria-label") || a?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 36);
      return `${a?.tagName.toLowerCase()} "${label}"`;
    });
  const open = () => p.evaluate(() => !!document.querySelector('[role="dialog"]'));
  const trigger = p.getByRole("button", { name: /^Share$/ }).filter({ visible: true }).first();
  const step = async (label, key) => {
    if (key) await p.keyboard.press(key);
    await p.waitForTimeout(250);
    lines.push(`${name} ${label}: focus=${await active()} open=${await open()}`);
  };
  await trigger.focus();
  await step("Enter on Share", "Enter");
  for (let i = 1; i <= 6; i++) await step(`${TAB} #${i}`, TAB);
  // Reopen; Shift+Tab from the first control returns to the trigger.
  await trigger.focus();
  await step("Enter again", "Enter");
  await step(`${SHIFT_TAB} from the first control`, SHIFT_TAB);
  await step("Escape (closes what Shift+Tab left open)", "Escape");
  // Open; move inside; Escape closes and returns focus to Share.
  await step("Enter on Share", "Enter");
  await step(TAB, TAB);
  await step(TAB, TAB);
  await step("Escape", "Escape");
  await b.close();
}
console.log(lines.join("\n"));
