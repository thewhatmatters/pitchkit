// Other overlays after the WMDS 4bdc632 pin: AlertDialogs (archive a pitch, hide a post) don't close on a
// scrim click (dismissOnBackdrop defaults to false there); Share kit popover and the All cities sheet
// close on an outside click and Escape as before; nothing closes on a click inside.
import { chromium, webkit } from "playwright";
const [base = "http://Bos-Mac-mini.local:3113", engineName = "chromium", w = "1440"] = process.argv.slice(2);
const width = Number(w);
const b = await (engineName === "webkit" ? webkit : chromium).launch();
const page = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
let fails = 0;
const ok = (n, p) => { if (!p) fails++; console.log(p ? "PASS" : "FAIL", n); };
const gone = (l) => l.waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false);
await page.goto(`${base}/signin`); await page.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await page.waitForURL(/insights/);

// Archive confirm.
await page.goto(`${base}/insights?view=pitches`); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
await page.locator("[data-pitch-row]").getByRole("button", { name: "Archive", exact: true }).first().click();
const archive = page.getByRole("alertdialog");
await archive.waitFor();
await page.mouse.click(30, 450); await page.waitForTimeout(500);
ok("archive AlertDialog stays on a scrim click", await archive.isVisible());
const ab = await archive.boundingBox();
await page.mouse.click(ab.x + 8, ab.y + ab.height / 2); await page.waitForTimeout(300);
ok("archive AlertDialog stays on a click inside", await archive.isVisible());
await archive.getByRole("button", { name: "Keep pitch" }).click();
ok("archive AlertDialog Keep pitch closes", await gone(archive));

// Hide-post confirm inside the Posts dialog.
await page.goto(`${base}/insights?view=edit`); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
await page.getByRole("button", { name: /^Posts/ }).filter({ visible: true }).first().click();
await page.getByRole("dialog").first().waitFor(); await page.waitForTimeout(300);
await page.getByRole("dialog").first().getByRole("button", { name: "Hide" }).first().click();
const hide = page.getByRole("alertdialog");
await hide.waitFor();
await page.mouse.click(30, 450); await page.waitForTimeout(500);
ok("hide-post AlertDialog stays on a scrim click", await hide.isVisible());
ok("Posts dialog still open under it", await page.getByRole("dialog").first().isVisible());
await hide.getByRole("button", { name: "Keep post" }).click();
ok("hide-post Keep post closes only the confirm", (await gone(hide)) && (await page.getByRole("dialog").first().isVisible()));

// Share kit popover.
await page.goto(`${base}/insights?view=kit`); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
const share = page.locator("header").getByRole("button", { name: "Share kit" }).filter({ visible: true }).first();
await share.click(); await page.waitForTimeout(400);
const pop = page.getByRole("dialog").first();
ok("Share kit opens", await pop.isVisible());
const pb = await pop.boundingBox();
await page.mouse.click(pb.x + 8, pb.y + pb.height - 8); await page.waitForTimeout(300);
ok("Share kit stays on a click inside", await pop.isVisible());
await page.mouse.click(30, 600);
ok("Share kit closes on an outside click", await gone(pop));
await share.click(); await page.waitForTimeout(400);
await page.keyboard.press("Escape");
ok("Share kit closes on Escape", await gone(page.getByRole("dialog").first()));

// All cities sheet.
await page.goto(`${base}/insights?state=full`); await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
await page.getByRole("button", { name: "All cities" }).click();
const sheet = page.getByRole("dialog").first();
await sheet.waitFor(); await page.waitForTimeout(400);
const sb = await sheet.locator(":scope > *").first().boundingBox();
await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height - 20); await page.waitForTimeout(300);
ok("All cities sheet stays on a click inside", await sheet.isVisible());
await page.mouse.click(30, 450);
ok("All cities sheet closes on an outside click", await gone(sheet));
console.log(engineName, width, "fails", fails);
await b.close();
