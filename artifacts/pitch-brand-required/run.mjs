import { chromium, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3520";
const OUT = process.argv[2];
const results = [];
const fail = (m) => { throw new Error(m); };

let TAB = "Tab";
async function tabTo(page, predicate, max = 80, arg = null) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(TAB);
    const ok = await page.evaluate(predicate, arg);
    if (ok) return;
  }
  fail("tabTo: not reached " + predicate);
}

async function axe(page, label) {
  const r = await new AxeBuilder({ page }).analyze();
  return { label, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) })) };
}

async function brandState(page, scope) {
  const input = scope.getByLabel("Brand", { exact: true });
  return input.evaluate((el) => {
    const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    const described = ids.map((id) => document.getElementById(id)?.textContent?.trim()).filter(Boolean);
    return { invalid: el.getAttribute("aria-invalid"), described, focused: document.activeElement === el, value: el.value };
  });
}

for (const [name, type] of [["chromium", chromium], ["webkit", webkit]]) {
  for (const width of [1440, 390]) {
    const browser = await type.launch();
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
    if (name === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    const page = await context.newPage();
    const tag = `${name}-${width}`;
    // WebKit on macOS skips buttons on Tab (Safari's default); Option+Tab is its full keyboard access.
    TAB = name === "webkit" ? "Alt+Tab" : "Tab";
    const runId = Date.now() % 100000;
    const brand = `Glossier ${name} ${width} ${runId}`;
    const rowSel = `[data-pitch-row^='glossier-${name}-${width}-${runId}-']`;
    const run = { tag, checks: [], axe: [] };
    const check = (label, cond, detail) => { run.checks.push({ label, ok: !!cond, detail }); if (!cond) console.error("FAIL", tag, label, JSON.stringify(detail)); };
    // Demo session (no Instagram secrets → seed demo).
    await page.goto(`${BASE}/auth/instagram`);
    await page.goto(`${BASE}/insights?view=pitches`);
    await page.getByRole("heading", { name: "New pitch link" }).waitFor();
    await page.waitForTimeout(800);
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Create and copy link" }) });
    const create = page.getByRole("button", { name: "Create and copy link" });
    check("Create enabled while empty", !(await create.isDisabled()));
    run.axe.push(await axe(page, "initial"));

    // 1. Empty submit, keyboard only.
    await page.locator("body").focus();
    await tabTo(page, () => document.activeElement?.textContent?.trim() === "Create and copy link");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    let s = await brandState(page, form);
    check("empty: aria-invalid + message + focus", s.invalid === "true" && s.described.some((t) => t.includes("Add the brand’s name")) && s.focused, s);
    await page.getByLabel("Brand", { exact: true }).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/${tag}-1-empty-submit.png` });
    run.axe.push(await axe(page, "empty-submit"));

    // 2. Whitespace only, Enter in the field.
    await page.keyboard.type("   ");
    s = await brandState(page, form);
    check("whitespace typed: error stays", s.invalid === "true", s);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    s = await brandState(page, form);
    check("whitespace: blocked, error, focus", s.invalid === "true" && s.described.some((t) => t.includes("Add the brand’s name")) && s.focused, s);
    await page.screenshot({ path: `${OUT}/${tag}-2-whitespace.png` });
    run.axe.push(await axe(page, "whitespace"));

    // 3. A name clears the error; Enter creates.
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(`  ${brand} `);
    s = await brandState(page, form);
    check("typing clears error", s.invalid !== "true" && !s.described.some((t) => t.includes("Add the brand’s name")), s);
    await page.keyboard.press("Enter");
    const row = page.locator(rowSel);
    await row.waitFor();
    check("card heading trimmed", (await row.getByRole("heading").textContent())?.trim() === brand);
    s = await brandState(page, form);
    check("form reset, no error", s.value === "" && s.invalid !== "true", s);
    await page.waitForTimeout(400);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/${tag}-3-valid.png` });
    run.axe.push(await axe(page, "valid"));

    // 4. Edit to empty, keyboard only.
    await page.getByRole("button", { name: "Create and copy link" }).focus();
    await tabTo(page, (sel) => document.activeElement?.textContent?.trim() === "Edit" && !!document.activeElement.closest(sel), 80, rowSel);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Brand", { exact: true }).waitFor();
    await page.waitForTimeout(400);
    check("Edit dialog title", (await dialog.getByRole("heading").first().textContent())?.includes(brand));
    const dlgBrand = dialog.getByLabel("Brand", { exact: true });
    if (!(await dlgBrand.evaluate((el) => document.activeElement === el))) {
      await tabTo(page, () => document.activeElement?.getAttribute("aria-label") === "Brand" || document.activeElement?.labels?.[0]?.textContent?.trim() === "Brand", 20);
    }
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
    check("Save enabled while empty", !(await dialog.getByRole("button", { name: "Save" }).isDisabled()));
    await tabTo(page, () => document.activeElement?.textContent?.trim() === "Save", 60);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    s = await brandState(page, dialog);
    check("edit empty: aria-invalid + message + focus", s.invalid === "true" && s.described.some((t) => t.includes("Add the brand’s name")) && s.focused, s);
    check("edit title falls back", (await dialog.getByRole("heading").first().textContent())?.trim() === "Edit pitch");
    await page.screenshot({ path: `${OUT}/${tag}-4-edit-empty.png` });
    run.axe.push(await axe(page, "edit-empty"));
    await page.keyboard.type(" ");
    await tabTo(page, () => document.activeElement?.textContent?.trim() === "Save", 60);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    s = await brandState(page, dialog);
    check("edit whitespace: blocked + focus", s.invalid === "true" && s.focused, s);
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(`${brand} Co.`);
    s = await brandState(page, dialog);
    check("edit typing clears", s.invalid !== "true", s);
    await tabTo(page, () => document.activeElement?.textContent?.trim() === "Save", 60);
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "hidden" });
    check("edit saved", (await row.getByRole("heading").textContent())?.trim() === `${brand} Co.`);

    // Server: whitespace via the API is refused with the copy.
    const api = await page.evaluate(async () => {
      const r = await fetch("/api/pitches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brand_name: "   " }) });
      return { status: r.status, body: await r.json() };
    });
    check("API whitespace 400 + message", api.status === 400 && api.body.message === "Add the brand’s name", api);

    results.push(run);
    await browser.close();
  }
}
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
const bad = results.flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `${r.tag}: ${c.label}`));
const axeCount = results.flatMap((r) => r.axe.flatMap((a) => a.violations.map((v) => `${r.tag} ${a.label}: ${v.id} ${v.nodes.join(", ")}`)));
console.log("checks failed:", bad.length, bad);
console.log("axe violations:", axeCount.length, axeCount);
