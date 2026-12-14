// Discard confirmation on X, Escape (field and body) and the scrim, for Profile, Rates, New pitch and
// Edit pitch. Usage: node discard.mjs <base> [chromium|webkit] [width]
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3113", engineName = "chromium", w = "1440"] = process.argv.slice(2);
const width = Number(w);
const b = await (engineName === "webkit" ? webkit : chromium).launch();
const page = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
let fails = 0;
const ok = async (name, pass) => {
  if (!pass) {
    fails++;
    console.log("  open:", await page.evaluate(() => [...document.querySelectorAll("[role=dialog],[role=alertdialog]")].map((d) => d.getAttribute("role") + ":" + (d.textContent || "").slice(0, 30))));
  }
  console.log(pass ? "PASS" : "FAIL", name);
};
const dialog = () => page.getByRole("dialog").first();
const confirm = () => page.getByRole("alertdialog", { name: /Discard your changes/ });
const gone = (loc) => loc.waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false);
const shown = (loc) => loc.waitFor({ state: "visible", timeout: 3000 }).then(() => true, () => false);
await page.goto(`${base}/signin`); await page.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await page.waitForURL(/insights/);

// Make sure there is a pitch to edit.
await page.goto(`${base}/insights?view=pitches`); await page.waitForLoadState("networkidle");
if ((await page.locator("[data-pitch-row]").count()) === 0) {
  await page.getByRole("button", { name: /^New pitch$/ }).click();
  await dialog().getByRole("textbox", { name: "Brand", exact: true }).fill("Discard check");
  await dialog().getByRole("button", { name: /Create/ }).click();
  await page.waitForTimeout(800);
}

const DIALOGS = [
  { name: "Edit profile", path: "/insights?view=edit", opener: () => page.getByRole("button", { name: /^Profile/ }).filter({ visible: true }).first(), field: () => dialog().getByLabel("City") },
  { name: "Edit profile from the notice", path: "/insights?view=edit&contact=offer", opener: () => page.getByRole("button", { name: "Use a different email" }), field: () => dialog().getByLabel("City") },
  { name: "Rates", path: "/insights?view=edit", opener: () => page.getByRole("button", { name: /^Rates/ }).filter({ visible: true }).first(), field: () => dialog().getByLabel(/price \(USD\)/).first() },
  { name: "New pitch", path: "/insights?view=pitches", opener: () => page.getByRole("button", { name: /^New pitch$/ }), field: () => dialog().getByRole("textbox", { name: "Brand", exact: true }) },
  { name: "Edit pitch", path: "/insights?view=pitches", opener: () => page.locator("[data-pitch-row]").getByRole("button", { name: "Edit", exact: true }).first(), field: () => dialog().getByRole("textbox", { name: "Brand", exact: true }) },
];
// Open from the keyboard (focus the opener, Enter): WebKit doesn't focus a clicked button, so focus
// return is a keyboard matter there.
for (const d of DIALOGS) d.open = async () => { await d.opener().focus(); await page.keyboard.press("Enter"); };
const onOpener = (d) => d.opener().evaluate((el) => el === document.activeElement).catch(() => false);
const WAYS = [
  ["X", async () => dialog().getByRole("button", { name: "Close" }).click(), "close"],
  ["Escape in a field", async (f) => { await f.focus(); await page.keyboard.press("Escape"); }, true],
  ["Escape from the body", async () => { await dialog().getByRole("heading").first().click(); await page.keyboard.press("Escape"); }, false],
  ...(width >= 768 ? [["scrim", async () => page.mouse.click(8, 450), false]] : []),
];

for (const d of DIALOGS) {
  await page.goto(base + d.path); await page.waitForLoadState("networkidle"); await page.waitForTimeout(800);
  // Without changes: Escape and (desktop) the scrim close at once.
  await d.open(); await dialog().waitFor(); await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await ok(`${d.name}: no changes, Escape closes`, (await gone(page.getByRole("dialog"))) && !(await confirm().count()));
  await page.waitForTimeout(400);
  await ok(`${d.name}: no changes, focus back on the opener`, await onOpener(d));
  if (width >= 768) {
    await d.open(); await dialog().waitFor(); await page.waitForTimeout(300);
    await page.mouse.click(8, 450);
    await ok(`${d.name}: no changes, scrim closes`, await gone(page.getByRole("dialog")));
  }
  // With changes.
  await d.open(); await dialog().waitFor(); await page.waitForTimeout(300);
  const f = d.field();
  await f.fill(`${(await f.inputValue()) || ""}7`);
  for (const [way, act, focusBack] of WAYS) {
    await f.focus();
    await act(f);
    const open = await shown(confirm());
    await page.waitForTimeout(300);
    await ok(`${d.name}: ${way} asks`, open);
    if (!open) continue;
    await ok(`${d.name}: ${way} focus on Keep editing`, (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Keep editing");
    await confirm().getByRole("button", { name: "Keep editing" }).click();
    await ok(`${d.name}: ${way} Keep editing keeps the dialog`, (await gone(confirm())) && (await dialog().isVisible()));
    await page.waitForTimeout(200);
    // X: Chromium focuses the button on click, WebKit leaves focus in the field; either is "where it was".
    if (focusBack === "close") await ok(`${d.name}: ${way} focus back on X`, (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Close");
    else if (focusBack) await ok(`${d.name}: ${way} focus back on the field`, await f.evaluate((el) => el === document.activeElement));
  }
  await dialog().getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(300);
  await shown(confirm());
  await confirm().getByRole("button", { name: "Discard" }).click();
  await ok(`${d.name}: Discard (after X) closes`, await gone(page.getByRole("dialog")));
  await page.waitForTimeout(400);
  await ok(`${d.name}: Discard (after X) focus back on the opener`, await onOpener(d));
  // Escape then Discard.
  await d.open(); await dialog().waitFor(); await page.waitForTimeout(300);
  await d.field().fill(`${(await d.field().inputValue()) || ""}8`);
  await d.field().focus(); await page.keyboard.press("Escape");
  await shown(confirm());
  await confirm().getByRole("button", { name: "Discard" }).click();
  await ok(`${d.name}: Discard (after Escape) closes`, await gone(page.getByRole("dialog")));
  await page.waitForTimeout(400);
  await ok(`${d.name}: Discard (after Escape) focus back on the opener`, await onOpener(d));
}
// Beside the panel (WMDS 4bdc632: the centring boxes take no presses): real clicks 60px left, right,
// above and below the panel. With changes they ask; without, they close; dialogs with no form close;
// focus returns to the opener; a click inside the panel never dismisses.
async function panelRect() {
  return page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    const r = d.getBoundingClientRect();
    let el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    // Climb to the panel: the last ancestor that takes presses below the pass-through boxes.
    while (el.parentElement && getComputedStyle(el.parentElement).pointerEvents !== "none") el = el.parentElement;
    const p = el.getBoundingClientRect();
    return { left: p.left, right: p.right, top: p.top, bottom: p.bottom, cx: p.left + p.width / 2, cy: p.top + p.height / 2 };
  });
}
async function besidePoints() {
  const p = await panelRect();
  const vh = page.viewportSize().height;
  const pts = [["left", p.left - 60, p.cy], ["right", p.right + 60, p.cy], ["above", p.cx, p.top - 60], ["below", p.cx, p.bottom + 60]];
  return pts.filter(([, x, y]) => x > 0 && x < width && y > 0 && y < vh);
}
if (width >= 1024) {
  const NOFORM = [
    { name: "Past brands", path: "/insights?view=edit", opener: () => page.getByRole("button", { name: /^Past brands/ }).filter({ visible: true }).first() },
    { name: "Posts", path: "/insights?view=edit", opener: () => page.getByRole("button", { name: /^Posts/ }).filter({ visible: true }).first() },
  ];
  for (const d of NOFORM) d.open = async () => { await d.opener().focus(); await page.keyboard.press("Enter"); };
  for (const d of [...DIALOGS, ...NOFORM]) {
    await page.goto(base + d.path); await page.waitForLoadState("networkidle"); await page.waitForTimeout(800);
    await d.open(); await dialog().waitFor(); await page.waitForTimeout(400);
    const pts = await besidePoints();
    // Inside the panel: never dismisses.
    const p = await panelRect();
    await page.mouse.click(p.left + 6, p.cy); await page.waitForTimeout(300);
    await ok(`${d.name}: click inside the panel keeps it`, (await dialog().isVisible()) && !(await confirm().count()));
    let first = true;
    for (const [where, x, y] of pts) {
      if (!first) { await d.open(); await dialog().waitFor(); await page.waitForTimeout(400); }
      first = false;
      await page.mouse.click(x, y);
      await ok(`${d.name}: no changes, click ${where} closes`, await gone(page.getByRole("dialog")));
      await page.waitForTimeout(400);
      await ok(`${d.name}: no changes, click ${where} focus back on the opener`, await onOpener(d));
    }
    if (!d.field) continue;
    await d.open(); await dialog().waitFor(); await page.waitForTimeout(400);
    await d.field().fill(`${(await d.field().inputValue()) || ""}9`);
    for (const [where, x, y] of await besidePoints()) {
      await page.mouse.click(x, y);
      await ok(`${d.name}: with changes, click ${where} asks`, await shown(confirm()));
      await confirm().getByRole("button", { name: "Keep editing" }).click();
      await ok(`${d.name}: with changes, click ${where} Keep editing keeps it`, (await gone(confirm())) && (await dialog().isVisible()));
      await page.waitForTimeout(200);
    }
    const [, x, y] = (await besidePoints())[0];
    await page.mouse.click(x, y); await shown(confirm());
    await confirm().getByRole("button", { name: "Discard" }).click();
    await ok(`${d.name}: with changes, click beside then Discard closes`, await gone(page.getByRole("dialog")));
    await page.waitForTimeout(400);
    await ok(`${d.name}: with changes, Discard focus back on the opener`, await onOpener(d));
  }
}
console.log(engineName, width, "fails", fails);
await b.close();
