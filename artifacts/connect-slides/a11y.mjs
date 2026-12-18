import { chromium, webkit } from "playwright";
for (const [n, e] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await e.launch();
  for (const width of [1440, 390]) for (const rm of ["no-preference", "reduce"]) {
    const ctx = await b.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: rm });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:3521/signin?preview=connect`, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    const car = page.locator("[data-connect-carousel]").filter({ visible: true }).first();
    const tab = n === "webkit" ? "Alt+Tab" : "Tab";
    // Tab through the dialog, record stops; none may be inside hidden slide content
    const stops = [];
    for (let i = 0; i < 14; i++) { await page.keyboard.press(tab); stops.push(await page.evaluate(() => { const a = document.activeElement; return (a.getAttribute("aria-label") || a.textContent || a.tagName).trim().slice(0, 24) + (a.closest('[data-slide-content="hidden"]') ? "!HIDDEN" : ""); })); }
    // keyboard Next
    const next = car.getByRole("button", { name: "Next" });
    await next.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(rm === "reduce" ? 300 : 900);
    const counter1 = await car.locator("[data-carousel-counter]").textContent();
    const trans = await car.evaluate((r) => getComputedStyle(r.querySelector("[data-slide-content]")).transitionDuration);
    const snap = await car.locator("[data-carousel-viewport]").ariaSnapshot();
    await page.keyboard.press("Enter"); await page.waitForTimeout(rm === "reduce" ? 300 : 900);
    const counter2 = await car.locator("[data-carousel-counter]").textContent();
    const nextDisabled = await next.getAttribute("aria-disabled");
    const focusOnNext = await next.evaluate((el) => el === document.activeElement);
    const prev = car.getByRole("button", { name: "Previous" });
    await prev.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(rm === "reduce" ? 300 : 900);
    const counter3 = await car.locator("[data-carousel-counter]").textContent();
    // arrow keys in the row
    await car.locator("[data-carousel-viewport]").focus(); await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(rm === "reduce" ? 300 : 900);
    const counter4 = await car.locator("[data-carousel-counter]").textContent();
    const shown = await car.evaluate((r) => [...r.querySelectorAll("[data-carousel-item]")].map((i) => i.querySelector("[data-slide-content]").dataset.slideContent[0]).join(""));
    console.log(JSON.stringify({ n, width, rm, stops: stops.filter((s) => s.includes("HIDDEN")).length ? stops : "no hidden stops", counters: [counter1, counter2, counter3, counter4], nextDisabledAtEnd: nextDisabled, focusOnNext, trans, shownAfterArrowLeft: shown }));
    if (width === 390 && rm === "reduce") console.log(snap);
    await ctx.close();
  }
  await b.close();
}
