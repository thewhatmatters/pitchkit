// WMDS 0.6.1 → 0.6.2 rename: before/after screenshots of the main screens on a local build.
// Main server: `next start` on :3157 with a local Postgres (places loaded), demo session.
// Pitch server: `PITCHKIT_DEV_MEMORY_PITCHES=1 next dev` on :3158 (no Hyperdrive), for a pitch row + page.
// Usage: node artifacts/wmds-062/shots.mjs <outDir> [chromium|webkit] [1440|390]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

// Playwright from PW_DIR (any install whose browsers are present), else the verify-pitchkit helper.
const require = createRequire(process.env.PW_DIR ? `${process.env.PW_DIR}/package.json` : new URL("../../.cursor/skills/verify-pitchkit/helpers/package.json", import.meta.url));
const { chromium, webkit } = require("playwright");

const MAIN = "http://localhost:3157";
const PITCH = "http://localhost:3158";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const engines = process.argv[3] ? [process.argv[3]] : ["chromium", "webkit"];
const widths = process.argv[4] ? [Number(process.argv[4])] : [1440, 390];

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
}

async function shot(page, name, tag, full = true) {
  await settle(page);
  await page.screenshot({ path: `${out}/${name}-${tag}.png`, fullPage: full, animations: "disabled", caret: "hide" });
}

async function signIn(page, base) {
  await page.goto(`${base}/signin`);
  await page.getByRole("button", { name: "Continue with Instagram" }).click();
  await page.waitForURL(/insights/);
}

async function run(engineName, width) {
  const phone = width < 768;
  const browser = await { chromium, webkit }[engineName].launch();
  const opts = {
    viewport: { width, height: phone ? 844 : 900 },
    hasTouch: phone,
    isMobile: phone && engineName === "chromium",
    deviceScaleFactor: 1,
  };
  const tag = `${engineName}-${width}`;
  const errors = [];

  // Signed out.
  const anon = await browser.newContext(opts);
  const a = await anon.newPage();
  a.on("pageerror", (e) => errors.push(`${tag} ${e}`));
  for (const [name, path] of [
    ["01-landing", "/"],
    ["02-signin", "/signin"],
    ["03-public-kit", "/k/demo"],
    ["04-privacy", "/privacy"],
    ["05-terms", "/terms"],
  ]) {
    await a.goto(MAIN + path);
    await shot(a, name, tag);
  }
  await anon.close();

  // Signed in (demo), main server.
  const owner = await browser.newContext(opts);
  const o = await owner.newPage();
  o.on("pageerror", (e) => errors.push(`${tag} ${e}`));
  await signIn(o, MAIN);
  await o.goto(`${MAIN}/insights`);
  await shot(o, "06-insights", tag);
  await o.goto(`${MAIN}/insights?view=kit`);
  await o.waitForTimeout(1500);
  await shot(o, "07-kit", tag);
  await o.goto(`${MAIN}/insights?view=edit`);
  await o.waitForTimeout(1500);
  await shot(o, "08-edit-kit", tag);
  await o.getByRole("button", { name: /^Profile/ }).click();
  await o.getByRole("dialog").waitFor();
  await shot(o, "09-edit-profile", tag, false);
  await o.getByRole("combobox", { name: "Country" }).scrollIntoViewIfNeeded();
  await shot(o, "10-edit-profile-location", tag, false);
  await owner.close();

  // Pitches (in-memory store on next dev).
  const pctx = await browser.newContext(opts);
  const p = await pctx.newPage();
  p.on("pageerror", (e) => errors.push(`${tag} ${e}`));
  await signIn(p, PITCH);
  let { pitches } = await p.evaluate(() => fetch("/api/pitches").then((r) => r.json()));
  if (!pitches.length) {
    await p.evaluate(() =>
      fetch("/api/pitches", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brand_name: "Acme Outdoors", note: "Spring hiking line: one reel and three stories.", valid_until: "2027-06-30" }),
      }),
    );
    ({ pitches } = await p.evaluate(() => fetch("/api/pitches").then((r) => r.json())));
  }
  await p.goto(`${PITCH}/insights?view=pitches`);
  await shot(p, "11-pitches", tag);
  await pctx.close();
  // The pitch page as a brand sees it (signed out).
  const brand = await browser.newContext(opts);
  const b = await brand.newPage();
  await b.goto(`${PITCH}/k/demo/${pitches[0].slug}`);
  await shot(b, "12-pitch-page", tag);
  await brand.close();

  await browser.close();
  for (const e of errors) console.log("PAGEERROR", e);
  console.log("done", tag);
}

for (const e of engines) for (const w of widths) await run(e, w);
