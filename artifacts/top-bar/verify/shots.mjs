// Usage: node shots.mjs <baseUrl> <outDir> [engine=chromium|webkit] [filter]
import { chromium, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const [base = "http://localhost:3113", out = "out", engineName = "chromium", filter = ""] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const engine = engineName === "webkit" ? webkit : chromium;
const WIDTHS = [1440, 1024, 390, 320];
// Inside pages have no dark theme (nothing sets data-theme="dark" or reads prefers-color-scheme there),
// so there is one scheme: light. The old DARK=1 run shot the light theme twice.
const SCHEME = "light";

// name → [query, action?]  (top bar frame: Insights, Kit, Pitches, Account, Edit kit, and each dialog)
const SCREENS = [
  ["Insights", "/insights?view=insights&history=sample"],
  ["Insights full", "/insights?state=full"],
  ["Insights full 7 days", "/insights?state=full&range=7d"],
  ["Insights full Year", "/insights?state=full&range=year"],
  ["Insights 90 days", "/insights?view=insights&range=90d&history=sample", "weeks"],
  ["Insights empty history", "/insights?view=insights&history=empty"],
  ["Kit", "/insights?view=kit&history=sample"],
  ["Kit first run", "/insights?view=kit&state=first&history=sample"],
  ["Kit offline", "/insights?state=offline&history=sample"],
  ["Kit long", "/insights?view=kit&state=long&history=sample"],
  ["Kit first sync", "/insights?grid=pulling"],
  ["Pitches", "/insights?view=pitches"],
  ["Account", "/insights?view=account"],
  ["Account refusal", "/insights?view=account&error=oauth_account_connected&handle=other.handle"],
  ["Edit kit", "/insights?view=edit"],
  ["Dialog Edit profile", "/insights?view=edit", "dialog:Profile"],
  ["Dialog Rates", "/insights?view=edit", "dialog:Rates"],
  ["Dialog Past brands", "/insights?view=edit", "dialog:Past brands"],
  ["Dialog Posts", "/insights?view=edit", "dialog:Posts"],
  ["Dialog New pitch", "/insights?view=pitches", "dialog:New pitch"],
  ["All cities sheet", "/insights?state=full", "dialog:All cities"],
  ["Share popover", "/insights?view=kit", "share"],
  ["Account menu", "/insights?view=kit", "menu"],
  ["Old History link", "/insights?view=history&history=sample"],
  ["Old Settings link", "/settings"],
];

/**
 * The ONE axe exception, WebKit only: rule `aria-command-name` on `[data-base-ui-focus-guard][role=button]`.
 * Base UI gives its Popover focus guards role=button on Apple WebKit so VoiceOver's cursor triggers the
 * focus trap; its maintainers advise excluding the guards from axe (https://github.com/mui/base-ui/issues/5237;
 * decision 2026-12-13). Every other rule and element stays on; Chromium runs with no exception.
 */
function withoutWebKitFocusGuards(violations) {
  const isGuard = (node) => /data-base-ui-focus-guard/.test(node.html) && /role="button"/.test(node.html);
  return violations
    .map((v) => (v.id === "aria-command-name" ? { ...v, nodes: v.nodes.filter((n) => !isGuard(n)) } : v))
    .filter((v) => v.nodes.length > 0);
}

const results = [];
const browser = await engine.launch();
for (const width of WIDTHS) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    ...(phone && engineName === "chromium" ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    reducedMotion: process.env.REDUCED ? "reduce" : "no-preference",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  // Demo session: Continue with Instagram with no live secrets.
  await page.goto(`${base}/signin`);
  await page.getByRole("button", { name: /Continue with Instagram/i }).first().click();
  await page.waitForURL(/insights/);
  for (const [name, path, action] of SCREENS) {
    if (filter && !name.includes(filter)) continue;
    errors.length = 0;
    await page.goto(`${base}${path}`);
    await page.waitForLoadState("networkidle");
    if (action === "share") {
      await page.getByRole("button", { name: /^Share kit$/ }).filter({ visible: true }).first().click();
    } else if (action === "menu") {
      await page.getByRole("button", { name: "Account menu" }).click();
    } else if (action?.startsWith("dialog:")) {
      const label = action.slice(7);
      await page.getByRole("button", { name: new RegExp(`^${label}`) }).filter({ visible: true }).first().click();
      await page.getByRole("dialog").first().waitFor();
    } else if (action === "weeks") {
      await page.locator("#weeks-title").scrollIntoViewIfNeeded();
    }
    await page.waitForTimeout(400);
    const file = `${name.replace(/[^A-Za-z0-9]+/g, "-").replace(/-$/, "")}-${width}-${SCHEME}-${engineName}.png`;
    await page.screenshot({ path: `${out}/${file}` });
    if (!action) {
      // The page scrolls inside AppShell's main (or the document below lg): capture the end too.
      await page.evaluate(() => {
        const main = document.querySelector("main");
        if (main && main.scrollHeight > main.clientHeight) main.scrollTop = main.scrollHeight;
        window.scrollTo(0, document.documentElement.scrollHeight);
        document.querySelectorAll("*").forEach((el) => { if (el.scrollHeight > el.clientHeight + 40 && getComputedStyle(el).overflowY === "auto" && el.tagName !== "ASIDE") el.scrollTop = el.scrollHeight; });
      });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${out}/${file.replace(".png", "-end.png")}` });
    }
    // Sideways overflow on EVERY scroll container, not only the document: AppShell's page scrolls inside
    // its own scroller below lg, so a document-only probe missed the 320px range control (QA round 1).
    // Reported as the worst offender in px (0 = none).
    const overflow = await page.evaluate(() => {
      let worst = 0;
      for (const el of [document.documentElement, ...document.querySelectorAll("body *")]) {
        const cs = getComputedStyle(el);
        if (el !== document.documentElement && !/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) continue;
        if (el.clientWidth === 0) continue;
        worst = Math.max(worst, el.scrollWidth - el.clientWidth);
      }
      return worst;
    });
    // Frame checks: three tabs fully on screen, and the support footer on the page (not behind a dialog).
    const frame = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('[role="tab"]')].filter((t) => t.closest("header"));
      const vw = document.documentElement.clientWidth;
      const tabsOk = tabs.length >= 2 && tabs.every((t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= vw && r.width > 0; });
      const footer = [...document.querySelectorAll("a")].some((a) => a.textContent?.trim() === "Support");
      return { tabs: tabs.length, tabsOk, footer };
    });
    let axe = null;
    {
      const a = await new AxeBuilder({ page }).options({ rules: { "label-content-name-mismatch": { enabled: true } } }).analyze();
      if (engineName === "webkit") a.violations = withoutWebKitFocusGuards(a.violations);
      axe = a.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes[0]?.target}`);
    }
    results.push({ name, width, scheme: SCHEME, url: page.url(), overflow, frame, axe, errors: [...errors] });
    console.log(width, name, "overflow", overflow, "tabs", frame.tabs, frame.tabsOk ? "ok" : "CLIPPED", "footer", frame.footer, "axe", axe?.length ?? "-", "errors", errors.length);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/results-${SCHEME}-${engineName}.json`, JSON.stringify(results, null, 2));
