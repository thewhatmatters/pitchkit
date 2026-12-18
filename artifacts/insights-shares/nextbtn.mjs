import { chromium, webkit } from "playwright";
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const [width, touch] of [[1440, false], [390, false], [390, true]]) {
    if (touch && n === "webkit") continue;
    const ctx = await b.newContext({ viewport: { width, height: 844 }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:3521/signin?preview=connect`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const nav = page.locator("[data-connect-carousel]").filter({ visible: true }).first().locator("[data-carousel-nav] button");
    const read = async (label) => console.log(n, width, touch ? "touch" : "mouse", label, JSON.stringify(await nav.evaluateAll((els) => els.map((el) => { const cs = getComputedStyle(el); return { name: el.getAttribute("aria-label"), bg: cs.backgroundColor, color: cs.color, border: cs.borderColor, op: cs.opacity, dis: el.getAttribute("aria-disabled"), focus: document.activeElement === el, cls: el.className.slice(0, 400) }; }))));
    await read("slide1 rest");
    if (touch) await nav.nth(1).tap(); else await nav.nth(1).click();
    await page.waitForTimeout(900);
    await read("slide2 pointer on Next");
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    await read("slide2 pointer away");
    await ctx.close();
  }
  await b.close();
}
