// Drives Edit profile → Location in Chromium and WebKit at 1440 and 390 against local next dev.
// Usage: node location.mjs <outDir> [engine] [width]
import { chromium, webkit } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3157";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const engines = { chromium, webkit };
const pickEngines = process.argv[3] ? [process.argv[3]] : ["chromium", "webkit"];
const widths = process.argv[4] ? [Number(process.argv[4])] : [1440, 390];
const log = { push: (l) => console.log(l) };

async function run(engineName, width) {
  const phone = width < 768;
  const browser = await engines[engineName].launch();
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    hasTouch: phone,
    isMobile: phone && engineName === "chromium",
    deviceScaleFactor: phone ? 2 : 1,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const tag = `${engineName}-${width}`;
  const shot = async (name) => {
    const dialog = page.getByRole("dialog");
    await page.screenshot({ path: `${out}/${name}-${tag}.png` });
    log.push(`${tag} ${name}`);
    return dialog;
  };
  const country = () => page.getByRole("combobox", { name: "Country" });
  const city = () => page.getByRole("combobox", { name: "City" });

  await page.goto(`${BASE}/signin`);
  await page.getByRole("button", { name: "Continue with Instagram" }).click();
  await page.waitForURL(/insights/);
  // Old free text, no place.
  const reset = await page.evaluate(() =>
    fetch("/api/kit/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ details: { city: "Austin, TX", place: null } }) }).then((r) => r.status),
  );
  if (reset !== 200) throw new Error(`reset ${reset}`);

  // App still looks right after the bump: Insights, Account + an AlertDialog.
  await page.goto(`${BASE}/insights`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/app-insights-${tag}.png` });
  await page.goto(`${BASE}/insights?view=account`);
  await page.getByRole("button", { name: /Disconnect Instagram/ }).first().click();
  await page.getByRole("alertdialog").waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/app-alertdialog-${tag}.png` });
  const btns = await page.getByRole("alertdialog").getByRole("button").evaluateAll((els) => els.map((e) => [e.textContent?.trim(), Math.round(e.getBoundingClientRect().height)]));
  log.push(`${tag} alertdialog buttons ${JSON.stringify(btns)}`);
  await page.keyboard.press("Escape");

  await page.goto(`${BASE}/insights?view=edit`);
  await page.getByRole("button", { name: /^Profile/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.locator("[role=dialog] fieldset").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);
  await shot("01-default-had-text");
  const stateDisabled = page.getByRole("combobox", { name: "State or province" });
  log.push(`${tag} disabled state describedby: ${await stateDisabled.evaluate((el) => (el.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent).join(" | "))}`);

  await country().click();
  await country().pressSequentially("uni", { delay: 40 });
  await page.waitForTimeout(400);
  await shot("02-country-typing");
  await page.getByRole("option", { name: /^United States$/ }).click();
  await page.getByRole("combobox", { name: "State" }).waitFor();

  await city().click();
  await city().pressSequentially("s", { delay: 40 });
  await page.waitForTimeout(500);
  log.push(`${tag} under-2 expanded=${await city().getAttribute("aria-expanded")}`);
  await shot("03-city-under-2");
  await city().pressSequentially("pring", { delay: 40 });
  await page.waitForTimeout(650);
  await shot("04-city-searching");
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  await shot("05-city-results");
  log.push(`${tag} live: ${await page.locator("[role=dialog] [role=status]").allTextContents().then((t) => t.filter(Boolean).join(" | "))}`);
  await page.getByRole("option", { name: /Springfield.*Illinois/ }).first().click();
  await page.waitForTimeout(300);
  await shot("06-selected");
  log.push(`${tag} state after pick: ${await page.getByRole("combobox", { name: "State" }).inputValue()}`);

  // No match inside the state.
  await page.getByRole("button", { name: "Clear city" }).click();
  await city().pressSequentially("Bartonvile", { delay: 30 });
  await page.waitForTimeout(1900);
  await shot("07-city-no-match");
  // Leaving with unpicked text: last pick is gone (cleared) so the field empties.
  await page.keyboard.press("Escape");

  // Failed search.
  await page.route("**/api/places/cities**", (route) => route.fulfill({ status: 500, body: "{}" }));
  await city().fill("");
  await city().pressSequentially("aus", { delay: 30 });
  await page.waitForTimeout(800);
  await shot("08-city-failed");
  await page.unroute("**/api/places/cities**");

  // Pick again and save.
  await city().fill("");
  await city().pressSequentially("springfi", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  try {
    await page.getByRole("option", { name: /Springfield/ }).first().click({ timeout: 8000 });
  } catch (e) {
    await page.screenshot({ path: `${out}/../fail-${tag}.png` });
    const info = await page.getByRole("option", { name: /Springfield/ }).first().evaluate((el) => { const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return JSON.stringify({ r: [r.x, r.y, r.width, r.height], vv: [visualViewport.height, innerHeight], hit: h?.outerHTML.slice(0, 100) }); });
    log.push(`${tag} option click failed ${info}`);
    throw e;
  }
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: 10000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/09-kit-after-save-${tag}.png` });
  log.push(`${tag} saved`);

  // Singapore: no State field.
  await page.getByRole("button", { name: /^Profile/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "Clear country" }).click();
  await country().pressSequentially("singap", { delay: 40 });
  await page.getByRole("option", { name: "Singapore" }).click();
  await page.waitForTimeout(1600);
  await page.locator("[role=dialog] fieldset").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot("10-no-admin1");
  log.push(`${tag} singapore state fields: ${await page.getByRole("combobox").count()} comboboxes`);

  if (phone) {
    // Phone: the city list with the keyboard area (list clamps above the visual viewport).
    await city().click();
    await city().pressSequentially("si", { delay: 40 });
    await page.waitForTimeout(1800);
    await shot("11-phone-city-list");
  }
  log.push(`${tag} errors: ${errors.filter((e) => !/Download the React DevTools/.test(e)).length} ${errors.slice(0, 3).join(" || ")}`);
  await browser.close();
}

for (const e of pickEngines) for (const w of widths) {
  try {
    await run(e, w);
  } catch (err) {
    log.push(`${e}-${w} FAILED ${err.message.split("\n")[0]}`);
  }
}

