// WMDS 0.6.1 list placement with the app's scroll-room workaround on or off: City low in the dialog,
// focus, type "sa"; the list must be fully inside the (visual) viewport and must not cover the field.
// 390x508 stands in for a 390x844 phone with the iOS keyboard up (Playwright cannot shrink only the
// visual viewport). Usage: node placement.mjs <outDir> <label> [chromium|webkit]
import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3157";
const [out, label] = process.argv.slice(2);
const sizes = [
  [{ width: 390, height: 844 }, true],
  [{ width: 390, height: 508 }, true],
  [{ width: 1440, height: 760 }, false],
  [{ width: 1440, height: 1000 }, false],
];
for (const engine of process.argv[4] ? [process.argv[4]] : ["chromium", "webkit"]) {
  const browser = await { chromium, webkit }[engine].launch();
  for (const [size, phone] of sizes) {
    const tag = `${engine}-${size.width}x${size.height}`;
    const ctx = await browser.newContext({ viewport: size, hasTouch: phone, isMobile: phone && engine === "chromium" });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    try {
      await page.goto(`${BASE}/signin`);
      await page.getByRole("button", { name: "Continue with Instagram" }).click();
      await page.waitForURL(/insights/);
      await page.evaluate(() => fetch("/api/kit/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ details: { city: null, place: { country_code: "US", admin1_id: "US.TX", city_geoname_id: null } } }) }));
      await page.goto(`${BASE}/insights?view=edit`);
      await page.getByRole("button", { name: /^Profile/ }).click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(600);
      const city = page.getByRole("combobox", { name: "City" });
      // Put City as low as it naturally sits: body scrolled so City's bottom is near the viewport bottom.
      await city.evaluate((el) => el.scrollIntoView({ block: "end" }));
      await city.focus();
      await page.waitForTimeout(250);
      await city.pressSequentially("sa", { delay: 30 });
      await page.getByRole("option").first().waitFor({ timeout: 10000 });
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const lb = document.querySelector('[role="listbox"]');
        let clip = lb;
        while (clip && !["auto", "scroll"].includes(getComputedStyle(clip).overflowY)) clip = clip.parentElement;
        const r = (clip && clip.contains(lb) ? clip : lb).getBoundingClientRect();
        const f = document.querySelector('[role="dialog"] input[role="combobox"][aria-expanded="true"]').getBoundingClientRect();
        const vv = visualViewport;
        return { list: [Math.round(r.top), Math.round(r.bottom)], field: [Math.round(f.top), Math.round(f.bottom)], vvBottom: Math.round(vv.offsetTop + vv.height), rows: lb.querySelectorAll('[role="option"]').length };
      });
      const inside = m.list[0] >= 0 && m.list[1] <= m.vvBottom;
      const clear = m.list[1] <= m.field[0] || m.list[0] >= m.field[1];
      const dir = m.list[1] <= m.field[0] ? "up" : "down";
      console.log(`${inside && clear ? "PASS" : "FAIL"} ${label} ${tag} list ${m.list.join("–")} (${dir}), field ${m.field.join("–")}, viewport bottom ${m.vvBottom}, height ${m.list[1] - m.list[0]}`);
      await page.screenshot({ path: `${out}/22-placement-${label}-${tag}.png` });
    } catch (e) {
      console.log(`ERROR ${label} ${tag} ${e.message.split("\n")[0]}`);
    }
    await ctx.close();
  }
  await browser.close();
}
process.exit(0);
