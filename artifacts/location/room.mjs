// QA round 2 on #121 (2026-12-18): (A) leaving a field with typed text, (B) scroll room on focus,
// (C) city-state labels. Local next dev on a Postgres with GeoNames loaded (no search delay needed).
// Usage: node room.mjs <outDir> [chromium|webkit]
import { chromium, webkit } from "playwright";

const BASE = "http://localhost:3157";
const out = process.argv[2];
const log = (l) => console.log(l);
const check = (tag, name, ok, detail = "") => log(`${ok ? "PASS" : "FAIL"} ${tag} ${name}${detail ? ` — ${detail}` : ""}`);
const note = (tag, name, detail) => log(`NOTE ${tag} ${name} — ${detail}`);

async function session(browser, size, phone) {
  const ctx = await browser.newContext({ viewport: size, hasTouch: phone, isMobile: phone && browser.browserType().name() === "chromium", deviceScaleFactor: phone ? 2 : 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${BASE}/signin`);
  await page.getByRole("button", { name: "Continue with Instagram" }).click();
  await page.waitForURL(/insights/);
  return { ctx, page };
}

async function openProfile(page, details) {
  await page.evaluate((d) => fetch("/api/kit/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ details: d }) }), details);
  await page.goto(`${BASE}/insights?view=edit`);
  await page.getByRole("button", { name: /^Profile/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(600);
}

const metrics = (page) =>
  page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const spacer = dialog.querySelector("[data-location-spacer]");
    let body = spacer.parentElement;
    while (body && !["auto", "scroll"].includes(getComputedStyle(body).overflowY)) body = body.parentElement;
    // The visible menu: the listbox clipped by its scrolling container (240px max).
    const lb = document.querySelector('[role="listbox"]');
    let clip = lb;
    while (clip && !["auto", "scroll"].includes(getComputedStyle(clip).overflowY)) clip = clip.parentElement;
    const list = lb ? (clip && clip.contains(lb) ? clip : lb) : null;
    const header = dialog.querySelector("h2")?.closest("header, div");
    return {
      spacer: Math.round(parseFloat(spacer.style.height) || 0),
      scrollTop: Math.round(body.scrollTop),
      maxScroll: Math.round(body.scrollHeight - body.clientHeight),
      bodyTop: Math.round(body.getBoundingClientRect().top),
      bodyBottom: Math.round(body.getBoundingClientRect().bottom),
      list: list ? [Math.round(list.getBoundingClientRect().top), Math.round(list.getBoundingClientRect().bottom)] : null,
      email: Math.round(document.querySelector('input[type="email"]').getBoundingClientRect().top),
      replyBottom: Math.round([...dialog.querySelectorAll("input")].at(-1).getBoundingClientRect().bottom),
      coarse: matchMedia("(pointer: coarse)").matches,
    };
  });

async function roomCheck(browser, engine, size, phone) {
  const tag = `${engine}-${size.width}x${size.height}`;
  const { ctx, page } = await session(browser, size, phone);
  await openProfile(page, { city: null, place: { country_code: "US", admin1_id: "US.TX", city_geoname_id: null } });
  const city = page.getByRole("combobox", { name: "City" });
  const start = await city.evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  await city.focus();
  await page.waitForTimeout(250);
  await city.pressSequentially("sa", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  const m = await metrics(page);
  await page.screenshot({ path: `${out}/19-room-list-${tag}.png` });
  const listOk = m.list && m.list[0] >= m.bodyTop && m.list[1] <= (phone ? 508 : size.height);
  check(tag, "(B) list fully visible", Boolean(listOk) && (!phone || m.list[0] < 508), `list ${m.list?.join("–")}, body top ${m.bodyTop}, spacer ${m.spacer}px, coarse=${m.coarse}`);
  check(tag, "(B) spacer never a full window", m.spacer < size.height * 0.6, `spacer ${m.spacer}px of ${size.height}`);
  const fitsBelow = start + 264 <= size.height;
  if (!phone) check(tag, "(B) mouse: no spacer when the list fits below; else only what is missing", fitsBelow ? m.spacer === 0 : m.spacer <= start + 264 - size.height, `City bottom ${start}, list fits below: ${fitsBelow}, spacer ${m.spacer}`);
  // Scroll end: is the body blank?
  const end = await page.evaluate(() => {
    const spacer = document.querySelector("[data-location-spacer]");
    let body = spacer.parentElement;
    while (body && !["auto", "scroll"].includes(getComputedStyle(body).overflowY)) body = body.parentElement;
    body.scrollTop = body.scrollHeight;
    const inputs = [...document.querySelectorAll('[role="dialog"] input')];
    return { blank: Math.round(body.getBoundingClientRect().bottom - inputs.at(-1).getBoundingClientRect().bottom), height: body.clientHeight };
  });
  check(tag, "(B) no blank body at the scroll end", end.blank < end.height * 0.6, `blank ${end.blank}px of ${end.height}`);
  await page.evaluate(() => {
    const spacer = document.querySelector("[data-location-spacer]");
    let body = spacer.parentElement;
    while (body && !["auto", "scroll"].includes(getComputedStyle(body).overflowY)) body = body.parentElement;
    body.scrollTop = body.scrollTop; // stay
  });
  // Back to City, close the list, Tab to Contact email: no jump.
  await city.focus();
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  const before = await metrics(page);
  await page.keyboard.press("Escape"); // clears the text so leaving commits nothing
  await page.keyboard.press("Tab");
  await page.waitForTimeout(400);
  const after = await metrics(page);
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("type"));
  const visibleBefore = before.email >= before.bodyTop && before.email + 44 <= before.bodyBottom;
  const moved = Math.abs(after.email - before.email);
  check(
    tag,
    "(B) Tab to Contact email: no jump",
    focused === "email" && after.email >= after.bodyTop && after.email + 44 <= after.bodyBottom && (!visibleBefore || moved <= 1),
    `email top ${before.email} → ${after.email} (visible before: ${visibleBefore}), spacer ${before.spacer} → ${after.spacer}`,
  );
  await page.screenshot({ path: `${out}/20-room-after-tab-${tag}.png` });
  await ctx.close();
}

async function blurCheck(browser, engine) {
  const tag = `${engine}-1440`;
  const { ctx, page } = await session(browser, { width: 1440, height: 1000 }, false);
  const country = page.getByRole("combobox", { name: "Country" });
  const city = page.getByRole("combobox", { name: "City" });
  for (const [typed, label] of [["york", "exact label"], ["yor", "not a label"]]) {
    await openProfile(page, { city: null, place: { country_code: "US", admin1_id: null, city_geoname_id: null } });
    await city.click();
    await city.pressSequentially(typed, { delay: 30 });
    await page.getByRole("option").first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(300);
    const state = await page.getByRole("combobox", { name: "State" }).inputValue();
    note(tag, `(A) City "${typed}" (${label}) + Tab`, `City="${await city.inputValue()}" State="${state}"`);
  }
  for (const [typed, label] of [["canada", "exact label"], ["canad", "not a label"]]) {
    await openProfile(page, { city: null, place: null });
    await country.click();
    await country.pressSequentially(typed, { delay: 30 });
    await page.waitForTimeout(300);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(300);
    note(tag, `(A) Country "${typed}" (${label}) + Tab`, `Country="${await country.inputValue()}"`);
  }
  // (C) Monaco + city Monaco: the help line names it once.
  await openProfile(page, { city: null, place: null });
  await country.click();
  await country.pressSequentially("monaco", { delay: 30 });
  await page.getByRole("option", { name: "Monaco" }).click();
  await page.waitForTimeout(500);
  await city.click();
  await city.pressSequentially("monaco", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 10000 });
  await page.getByRole("option").first().click();
  await page.waitForTimeout(300);
  const help = await page.locator('[role="dialog"] fieldset p').first().textContent();
  await page.locator('[role="dialog"] fieldset').evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${out}/21-monaco-once-${tag}.png` });
  check(tag, "(C) help line names Monaco once", help === "Shown on your kit as “Monaco”. Clear the fields to hide it.", help ?? "");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.waitForTimeout(2500);
  const line = await page.frameLocator("iframe[title='Preview of your kit']").locator("[data-kit-identity] p").first().innerText();
  check(tag, "(C) kit line names Monaco once", line === "@demo · Monaco", line);
  await ctx.close();
}

for (const engine of process.argv[3] ? [process.argv[3]] : ["chromium", "webkit"]) {
  const browser = await { chromium, webkit }[engine].launch();
  try {
    await roomCheck(browser, engine, { width: 390, height: 844 }, true);
    await roomCheck(browser, engine, { width: 1440, height: 760 }, false);
    await roomCheck(browser, engine, { width: 1440, height: 1000 }, false);
    await blurCheck(browser, engine);
  } catch (err) {
    log(`ERROR ${engine} ${err.message.split("\n").slice(0, 4).join(" | ")}`);
  }
  await browser.close();
}
process.exit(0);
