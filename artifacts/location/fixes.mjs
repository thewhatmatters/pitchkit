// QA follow-ups on #121 (2026-12-18): iPhone list room, country ranking, single-admin1 countries,
// Laredo ordering, help copy. Runs against local next dev (PITCHKIT_DEV_PLACES_DELAY_MS=1200) on a
// Postgres with GeoNames loaded. Usage: node fixes.mjs <outDir> [chromium|webkit]
import { chromium, webkit } from "playwright";

const BASE = "http://localhost:3157";
const out = process.argv[2];
const results = [];
const check = (tag, name, ok, detail = "") => {
  const line = `${ok ? "PASS" : "FAIL"} ${tag} ${name}${detail ? ` — ${detail}` : ""}`;
  results.push(line);
  console.log(line);
};

async function signIn(page) {
  await page.goto(`${BASE}/signin`);
  await page.getByRole("button", { name: "Continue with Instagram" }).click();
  await page.waitForURL(/insights/);
}

async function openProfile(page, details) {
  if (details) {
    await page.evaluate((d) => fetch("/api/kit/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ details: d }) }), details);
  }
  await page.goto(`${BASE}/insights?view=edit`);
  await page.getByRole("button", { name: /^Profile/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(1600);
}

async function run(engineName) {
  const engine = { chromium, webkit }[engineName];
  const browser = await engine.launch();

  // Phone, 390×844, no resize: City rises so the list starts above y=508 (iOS keyboard ≈ 336px).
  {
    const tag = `${engineName}-390`;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engineName === "chromium", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await signIn(page);
    await openProfile(page, { city: null, place: { country_code: "US", admin1_id: "US.TX", city_geoname_id: null } });
    const city = page.getByRole("combobox", { name: "City" });
    const before = await city.evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
    await city.focus();
    await page.waitForTimeout(300);
    await city.pressSequentially("sa", { delay: 40 });
    await page.getByRole("option").first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    const fieldBottom = await city.evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
    const list = await page.getByRole("listbox").evaluate((lb) => {
      let clip = lb;
      while (clip && !["auto", "scroll"].includes(getComputedStyle(clip).overflowY)) clip = clip.parentElement;
      const r = (clip && clip.contains(lb) ? clip : lb).getBoundingClientRect();
      return [Math.round(r.top), Math.round(r.bottom)];
    });
    await page.screenshot({ path: `${out}/14-phone-city-list-${tag}.png` });
    // WMDS 0.6.1 places the list (below, or above when there is no room); the keyboard case is
    // placement.mjs at 390x508.
    check(tag, "(1) City list fully visible, field not covered", list[0] >= 0 && list[1] <= 844 && (list[1] <= fieldBottom - 44 || list[0] >= fieldBottom), `field bottom ${before} → ${fieldBottom}, list ${list.join("–")}`);
    // Laredo after every visible-name match (Texas + "san").
    await city.fill("");
    await city.pressSequentially("san", { delay: 40 });
    await page.waitForTimeout(1800);
    const rows = await page.getByRole("option").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
    const laredo = rows.findIndex((r) => r.startsWith("Laredo"));
    const lastVisible = rows.map((r, i) => (/\bsan/i.test(r.replace(/Texas$/, "")) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    await page.screenshot({ path: `${out}/15-texas-san-${tag}.png` });
    check(tag, "(8) Laredo after every row whose shown name has 'san' (last tier)", laredo === -1 || laredo > lastVisible, `Laredo at ${laredo}, last shown-name match at ${lastVisible} of ${rows.length}`);
    await ctx.close();
  }

  // Desktop: country ranking, Monaco, help copy.
  {
    const tag = `${engineName}-1440`;
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await signIn(page);
    await openProfile(page, { city: null, place: null });
    const country = page.getByRole("combobox", { name: "Country" });
    for (const [q, want, file] of [["uk", "United Kingdom", "16-country-uk"], ["america", "United States", "17-country-america"], ["uni", "United Arab Emirates", null]]) {
      await country.click();
      await country.fill("");
      await country.pressSequentially(q, { delay: 40 });
      await page.waitForTimeout(300);
      const first = await page.getByRole("option").first().textContent();
      if (file) await page.screenshot({ path: `${out}/${file}-${tag}.png` });
      check(tag, `(2) "${q}" lists ${want} first`, first?.trim() === want, `first: ${first}`);
      await country.press("Escape");
    }
    await country.fill("");
    await country.pressSequentially("monaco", { delay: 40 });
    await page.getByRole("option", { name: "Monaco" }).click();
    await page.waitForTimeout(1600);
    const stateCount = await page.getByRole("combobox", { name: /State|Province|Region/ }).count();
    const help = await page.locator("[role=dialog] fieldset p").first().textContent();
    await page.locator("[role=dialog] fieldset").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `${out}/18-monaco-no-state-${tag}.png` });
    check(tag, "(3) Monaco: no state field", stateCount === 0, `state fields: ${stateCount}`);
    check(tag, "(7) help line", help === "Shown on your kit as “Monaco”. Clear the fields to hide it.", help ?? "");
    await ctx.close();
  }
  await browser.close();
}

for (const e of process.argv[3] ? [process.argv[3]] : ["chromium", "webkit"]) {
  try {
    await run(e);
  } catch (err) {
    console.log(`ERROR ${e} ${err.message.split("\n").slice(0, 3).join(" | ")}`);
  }
}
process.exit(0);
