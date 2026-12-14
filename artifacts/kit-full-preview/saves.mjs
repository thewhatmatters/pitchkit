// Drives a save through each Edit kit dialog and checks the frame reloads and scrolls to what changed.
import { chromium } from "playwright";
const [base, out, w = "1440"] = process.argv.slice(2);
const width = Number(w);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
await p.goto(base + "/insights?view=edit"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
const src = () => p.evaluate(() => document.querySelector("iframe[data-kit-frame]").getAttribute("src"));
async function afterSave(label, anchor, before, closeFirst = false) {
  await p.waitForFunction((s) => document.querySelector("iframe[data-kit-frame]")?.getAttribute("src") !== s, before, { timeout: 15000 });
  await p.waitForTimeout(2500);
  // Past brands and Posts save while their dialog stays open: the scroll waits for it to close.
  if (closeFirst) { await p.keyboard.press("Escape"); await p.waitForTimeout(2000); }
  const r = await p.evaluate((a) => {
    const f = document.querySelector("iframe[data-kit-frame]");
    const el = a ? f.contentDocument.getElementById(a) : null;
    const fr = f.getBoundingClientRect();
    const sc = f.contentDocument.scrollingElement;
    return { atEnd: Math.abs(sc.scrollTop + sc.clientHeight - sc.scrollHeight) <= 2, src: f.getAttribute("src"), innerScrollY: Math.round(f.contentWindow.scrollY), targetTopInFrame: el ? Math.round(el.getBoundingClientRect().top) : null, targetTopInWindow: el ? Math.round(fr.top + el.getBoundingClientRect().top) : null, pageScrollY: Math.round(window.scrollY) };
  }, anchor);
  const desktop = width >= 1024;
  const ok = anchor == null ? (desktop ? r.innerScrollY === 0 : true) : desktop ? Math.abs(r.targetTopInFrame - 16) <= 4 || (r.atEnd && r.targetTopInFrame >= 0 && r.targetTopInFrame < 300) : r.targetTopInWindow >= 0 && r.targetTopInWindow < 200;
  console.log(`${ok ? "PASS" : "FAIL"} ${width} ${label} → ${anchor ?? "top"} ${JSON.stringify(r)}`);
  await p.screenshot({ path: `${out}/save-${label}-${width}.png` });
}
async function closeDialogs() { for (let i = 0; i < 3; i++) { if (await p.getByRole("dialog").count()) { await p.keyboard.press("Escape"); await p.waitForTimeout(300); } } }

// Profile: change City, save; then put it back.
await p.getByRole("button", { name: /^Profile/ }).click(); await p.waitForTimeout(400);
const city = p.getByRole("dialog").getByLabel("City");
const cityBefore = await city.inputValue();
await city.fill(cityBefore + " QA"); let before = await src(); await p.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
await afterSave("profile", null, before); await closeDialogs();
await p.getByRole("button", { name: /^Profile/ }).click(); await p.waitForTimeout(400);
await p.getByRole("dialog").getByLabel("City").fill(cityBefore); await p.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click(); await p.waitForTimeout(1500); await closeDialogs();

// Rates: change "Prices valid for (days)", save; then put it back.
await p.getByRole("button", { name: /^Rates/ }).click(); await p.waitForTimeout(600);
const days = p.getByRole("dialog").getByLabel("Prices valid for (days)");
const daysBefore = await days.inputValue();
// A rate must be on the kit for the rates card to exist: show the first format with a price if none is set.
const price = p.getByRole("dialog").getByLabel(/price \(USD\)/).first();
const priceBefore = await price.inputValue();
if (!priceBefore) await price.fill("400");
await days.fill(String(Number(daysBefore || "30") === 30 ? 31 : 30));
before = await src();
await p.getByRole("dialog").getByRole("button", { name: "Save rates" }).click();
await afterSave("rates", "rates-phone", before); await closeDialogs();
await p.getByRole("button", { name: /^Rates/ }).click(); await p.waitForTimeout(600);
await p.getByRole("dialog").getByLabel("Prices valid for (days)").fill(daysBefore || "30");
if (!priceBefore) await p.getByRole("dialog").getByLabel(/price \(USD\)/).first().fill("");
await p.getByRole("dialog").getByRole("button", { name: "Save rates" }).click(); await p.waitForTimeout(1500); await closeDialogs();

// Past brands: move the first brand down (a save), then back up.
await p.getByRole("button", { name: /^Past brands/ }).click(); await p.waitForTimeout(500);
const down = p.getByRole("dialog").getByRole("button", { name: /^Move .* down$/ }).first();
const name = (await down.getAttribute("aria-label")).replace(/^Move | down$/g, "");
before = await src();
await down.click();
await afterSave("brands", "brands", before, true);
await p.getByRole("button", { name: /^Past brands/ }).click(); await p.waitForTimeout(500);
await p.getByRole("dialog").getByRole("button", { name: `Move ${name} up` }).click(); await p.waitForTimeout(1500); await closeDialogs();
await b.close();
