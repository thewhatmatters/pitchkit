// Signed-in saves through each dialog on the local preview (demo session). Usage: node saves.mjs <base> <outDir> [chromium|webkit] [width]
import { chromium, webkit } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const [base = "http://Bos-Mac-mini.local:3113", out = "out", engineName = "chromium", w = "1440"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const width = Number(w);
const browser = await (engineName === "webkit" ? webkit : chromium).launch();
const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
const log = [];
const ok = (name, pass, extra = "") => { log.push({ name, pass, extra }); console.log(pass ? "PASS" : "FAIL", name, extra); };
const shot = (n) => page.screenshot({ path: `${out}/save-${n}-${width}-${engineName}.png` });
const toast = (re) => page.getByText(re).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
const dialog = () => page.getByRole("dialog").first();

await page.goto(`${base}/signin`);
await page.getByRole("button", { name: /Continue with Instagram/i }).first().click();
await page.waitForURL(/insights/);

// Edit profile: one Save for profile + contact.
await page.goto(`${base}/insights?view=edit`);
await page.getByRole("button", { name: /^Profile/ }).filter({ visible: true }).first().click();
await dialog().waitFor(); await page.waitForTimeout(300);
console.log("focused:", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
ok("profile: focus on About you", await page.evaluate(() => document.activeElement?.tagName === "TEXTAREA"));
const city = `Austin ${Date.now() % 1000}`;
await dialog().getByLabel("City").fill(city);
await dialog().getByLabel(/Contact email/).fill("hello@example.com");
await shot("profile-filled");
await dialog().getByRole("button", { name: /^Save$/ }).click();
ok("profile: saved toast", await toast(/Profile saved/));
await page.reload(); await page.waitForLoadState("networkidle");
await page.getByRole("button", { name: /^Profile/ }).filter({ visible: true }).first().click();
ok("profile: city persisted after reload", (await dialog().getByLabel("City").inputValue()) === city);
// Discard confirmation on close with changes.
await dialog().getByLabel("City").fill(city + "x");
await dialog().getByRole("button", { name: "Close" }).click();
ok("profile: discard confirm on close with changes", await page.getByText("Discard your changes?").isVisible());
await shot("discard");
await page.getByRole("button", { name: "Discard" }).click();
await page.waitForTimeout(300);

// Rates.
await page.getByRole("button", { name: /^Rates/ }).filter({ visible: true }).first().click();
await dialog().waitFor();
const price = dialog().getByLabel(/price \(USD\)/).first();
await price.fill(String(300 + (Date.now() % 50)));
await shot("rates");
await dialog().getByRole("button", { name: "Save rates" }).click();
ok("rates: saved toast", await toast(/Rates saved/));
await page.keyboard.press("Escape"); await page.waitForTimeout(300);
if (await dialog().isVisible().catch(() => false)) await dialog().getByRole("button", { name: "Close" }).click().catch(() => {});
await page.waitForTimeout(300);

// Past brands.
await page.getByRole("button", { name: /^Past brands/ }).filter({ visible: true }).first().click();
await dialog().waitFor();
// The demo keeps up to 8 brands: make room first when it is full.
if (!(await dialog().getByRole("button", { name: /^(Add|Add brands you've worked with)$/ }).count())) {
  await dialog().getByRole("button", { name: /^Manage / }).first().click();
  await page.getByRole("menuitem", { name: /Remove/ }).click();
  await page.waitForTimeout(500);
}
await page.getByRole("button", { name: /^(Add|Add brands you've worked with)$/ }).first().click();
await page.getByLabel("Brand name").fill(`Brand ${Date.now() % 1000}`);
await page.getByRole("button", { name: /^Add$/ }).last().click();
ok("past brands: saved toast", await toast(/saved/i));
await shot("brands");
await page.reload(); await page.waitForLoadState("networkidle");

// Posts: Hide (confirm) → toast with Undo → restored.
await page.goto(`${base}/insights?view=edit`); await page.waitForLoadState("networkidle");
await page.getByRole("button", { name: /^Posts/ }).filter({ visible: true }).first().click();
await dialog().waitFor();
await dialog().getByRole("button", { name: "Hide" }).first().click();
await page.getByRole("button", { name: "Hide from kit" }).click();
ok("posts: hidden toast", await toast(/Post hidden from kit/));
ok("posts: shows in Hidden with Restore", await dialog().getByRole("button", { name: "Restore" }).first().isVisible());
await shot("posts-hidden");
await dialog().getByRole("button", { name: "Undo" }).click();
ok("posts: Undo restores", await toast(/Post restored to kit/));
await dialog().getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(300);

// Contact notice: "Use a different email" opens Edit profile with focus on Contact email.
await page.goto(`${base}/insights?view=edit&contact=offer`); await page.waitForLoadState("networkidle");
await page.getByRole("button", { name: "Use a different email" }).click();
await dialog().waitFor(); await page.waitForTimeout(300);
ok("contact: focus on Contact email", await page.evaluate(() => document.activeElement?.getAttribute("type") === "email"));
await dialog().getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(300);

// New pitch: action disabled while Brand empty; spaces-only error on field + focus; create.
await page.goto(`${base}/insights?view=pitches`); await page.waitForLoadState("networkidle");
await page.getByRole("button", { name: /^New pitch$/ }).click();
await dialog().waitFor();
const create = dialog().getByRole("button", { name: /Create( and copy)? link/ });
ok("new pitch: action disabled while Brand empty", await create.isDisabled());
await page.waitForTimeout(300); console.log("focused:", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
ok("new pitch: focus on Brand", await page.evaluate(() => document.activeElement?.getAttribute("type") !== "date" && document.activeElement?.tagName === "INPUT"));
await dialog().getByRole("textbox", { name: "Brand", exact: true }).fill("   ");
await create.click();
ok("new pitch: spaces-only shows error", await dialog().getByText("Add the brand’s name").isVisible());
ok("new pitch: focus moves to Brand", await page.evaluate(() => document.activeElement?.getAttribute("aria-invalid") === "true"));
ok("new pitch: dialog stays open", await dialog().isVisible());
await shot("pitch-error");
const brand = `Acme ${Date.now() % 1000}`;
await dialog().getByRole("textbox", { name: "Brand", exact: true }).fill(brand);
await create.click();
await page.waitForTimeout(800);
ok("new pitch: dialog closed", !(await page.getByRole("dialog").isVisible().catch(() => false)));
ok("new pitch: row added", await page.getByRole("heading", { name: brand }).isVisible());
ok("new pitch: focus on new row", await page.evaluate((b) => document.activeElement?.textContent === b, brand));
await shot("pitch-created");

// Edit pitch.
const row = page.locator("li", { has: page.getByRole("heading", { name: brand }) });
await row.getByRole("button", { name: "Edit" }).click();
await dialog().waitFor();
ok("edit pitch: title", await dialog().getByText(`Edit the ${brand} pitch`).isVisible());
await dialog().getByLabel("Note").fill("For the spring launch");
await shot("pitch-edit");
await dialog().getByRole("button", { name: /^Save$/ }).click();
ok("edit pitch: saved toast", await toast(/Pitch saved/));

await browser.close();
writeFileSync(`${out}/saves-${width}-${engineName}.json`, JSON.stringify(log, null, 2));
