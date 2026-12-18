// Psylocke's four conditions for the location fields on WMDS 0.6.0, in Chromium and WebKit.
// Needs next dev with PITCHKIT_DEV_PLACES_DELAY_MS=1200 (slow search) and a loaded local database.
import { chromium, webkit } from "playwright";

const BASE = "http://localhost:3157";
const results = [];
let current = null;
const check = (tag, name, ok, detail = "") => results.push(`${ok ? "PASS" : "FAIL"} ${tag} ${name}${detail ? ` — ${detail}` : ""}`);

async function run(engineName) {
  const browser = await { chromium, webkit }[engineName].launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  page.setDefaultTimeout(15000);
  current = page;
  const tag = engineName;
  const country = page.getByRole("combobox", { name: "Country" });
  const state = () => page.getByRole("combobox", { name: /^(State|State or province)$/ });
  const city = page.getByRole("combobox", { name: "City" });

  await page.goto(`${BASE}/signin`);
  await page.getByRole("button", { name: "Continue with Instagram" }).click();
  await page.waitForURL(/insights/);
  await page.evaluate(() =>
    fetch("/api/kit/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ details: { city: null, place: { country_code: "US", admin1_id: "US.IL", city_geoname_id: 4250542 } } }) }),
  );
  await page.goto(`${BASE}/insights?view=edit`);
  await page.getByRole("button", { name: /^Profile/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(1600); // lists load (slowed)

  // (1) Each clear button is in the accessibility tree with its own name.
  for (const name of ["Clear country", "Clear state", "Clear city"]) {
    const btn = page.getByRole("button", { name, exact: true });
    const n = await btn.count();
    const snap = n ? await btn.first().evaluate((el) => ({ hidden: el.closest("[aria-hidden=true]") != null, tabindex: el.getAttribute("tabindex") })) : null;
    check(tag, `(1) "${name}" button`, n === 1 && !snap.hidden, JSON.stringify(snap));
  }
  const tree = await page.accessibility?.snapshot?.({ root: await page.getByRole("dialog").elementHandle() }).catch(() => null);
  if (tree) {
    const names = [];
    const walk = (n) => { if (n.role === "button" && /^Clear/.test(n.name)) names.push(n.name); (n.children ?? []).forEach(walk); };
    walk(tree);
    check(tag, "(1) a11y tree names", ["Clear country", "Clear state", "Clear city"].every((x) => names.includes(x)), names.join(", "));
  }

  // (2): deleting all text and leaving clears the value and the fields below.
  await city.click();
  await city.fill("");
  await city.pressSequentially("springfi", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  await page.getByRole("option", { name: /Springfield.*Illinois/ }).first().click();
  await page.waitForTimeout(200);
  // City alone.
  await city.fill("");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  check(tag, "(2) City emptied + blur clears city", (await city.inputValue()) === "" && (await state().inputValue()) === "Illinois", `city="${await city.inputValue()}" state="${await state().inputValue()}"`);
  // State: clears itself and City.
  await city.fill("");
  await city.pressSequentially("springfi", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  await page.getByRole("option", { name: /Springfield/ }).first().click();
  await page.waitForTimeout(200);
  await state().fill("");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  check(tag, "(2) State emptied + blur clears state and city", (await state().inputValue()) === "" && (await city.inputValue()) === "", `state="${await state().inputValue()}" city="${await city.inputValue()}"`);
  // Country: clears itself, State and City.
  await country.fill("");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  const cityDisabled = await city.isDisabled();
  check(tag, "(2) Country emptied + blur clears country, state, city", (await country.inputValue()) === "" && cityDisabled && (await page.getByRole("combobox", { name: "State or province" }).isDisabled()), `country="${await country.inputValue()}" cityDisabled=${cityDisabled}`);
  const help = await page.locator("[role=dialog] fieldset p").first().textContent();
  check(tag, "(2) help back to empty", /Leave empty to hide it/.test(help ?? ""), help ?? "");
  // Country back to United States for (3) and (4).
  await country.click();
  await country.pressSequentially("united st", { delay: 30 });
  await page.getByRole("option", { name: /^United States$/ }).click();
  await page.waitForTimeout(1600);
  // (3) Enter after the text changed cannot pick a row from the old results.
  await city.click();
  await city.fill("");
  await city.pressSequentially("spring", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(200);
  await city.press("ArrowDown");
  await city.pressSequentially("x", { delay: 10 }); // "springx": no city; results still on screen while it loads
  const activeAfterType = await city.getAttribute("aria-activedescendant");
  const busy = await page.locator("[role=listbox]").first().getAttribute("aria-busy").catch(() => null);
  await city.press("Enter");
  await page.waitForTimeout(100);
  const typedValue = await city.inputValue();
  check(tag, "(3) no active row once the text changed", !activeAfterType, `aria-activedescendant=${activeAfterType}`);
  check(tag, "(3) Enter during the new search picks nothing", typedValue === "springx", `field="${typedValue}"`);
  // (4) aria-busy while it loads.
  check(tag, "(4) listbox aria-busy while loading", busy === "true", `aria-busy=${busy}`);
  await page.waitForTimeout(1600);
  const busyAfter = await page.locator("[role=listbox], [role=dialog] [aria-busy]").first().getAttribute("aria-busy").catch(() => null);
  check(tag, "(4) aria-busy cleared after results", busyAfter !== "true", `aria-busy=${busyAfter}`);
  await city.press("Escape");
  await city.press("Escape");

  await browser.close();
}

for (const e of process.argv[2] ? [process.argv[2]] : ["chromium", "webkit"]) {
  try {
    await run(e);
  } catch (err) {
    results.push(`ERROR ${e} ${err.message.split("\n").slice(0, 6).join(" | ")}`);
    if (current) {
      await current.screenshot({ path: `cond-fail-${e}.png` }).catch(() => {});
      results.push(await current.evaluate(() => [...document.querySelectorAll("[role=option]")].slice(0, 2).map((o) => { const r = o.getBoundingClientRect(); return `${o.textContent} ${Math.round(r.y)}/${innerHeight}`; }).join(" ; ") + " active=" + document.activeElement?.getAttribute("aria-label") + "/" + document.activeElement?.getAttribute("role")).catch((x) => String(x)));
    }
  }
}
console.log(results.join("\n"));
process.exit(0);
