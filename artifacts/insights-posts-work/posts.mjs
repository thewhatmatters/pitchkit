import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2];
const read = (page) => page.evaluate(() => {
  const s = document.querySelector("[aria-labelledby='posts-work']");
  if (!s) return { section: false, scrollX: document.documentElement.scrollWidth > innerWidth };
  const tiles = [...s.querySelectorAll("li")];
  return {
    section: true,
    title: s.querySelector("#posts-work")?.textContent,
    line: s.querySelector("#posts-work")?.nextElementSibling?.textContent ?? null,
    tiles: tiles.map((li) => li.innerText.replace(/\s+/g, " ").slice(0, 90)),
    imgs: tiles.map((li) => (li.querySelector("img")?.complete && li.querySelector("img")?.naturalWidth > 0) ? "img" : li.querySelector("svg") ? "fallback" : "none"),
    cols: tiles.length ? new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().top))).size : 0,
    tileW: tiles[0] ? Math.round(tiles[0].getBoundingClientRect().width) : 0,
    scrollX: document.documentElement.scrollWidth > innerWidth,
  };
});
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 1024, 390, 320]) {
    const ctx = await b.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, timezoneId: "America/Chicago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: /Continue with Instagram/i }).click();
    await page.waitForURL(/insights/, { timeout: 60000 });
    for (const q of ["state=full&range=7d", "state=full&range=30d", "state=full&range=90d", "state=full&range=year", "state=randy&at=early&range=30d", "state=randy&at=late&range=90d", "state=randy-complete&at=late&range=year"]) {
      await page.goto(`${BASE}/insights?view=insights&${q}`, { waitUntil: "networkidle", timeout: 120000 });
      await page.waitForTimeout(300);
      for (const sort of ["Reach", "Saves", "Shares"]) {
        const seg = page.locator("[aria-labelledby='posts-work']").getByRole("radio", { name: sort });
        if (await seg.count()) { await seg.click(); await page.waitForTimeout(150); }
        console.log(n, width, q, sort, JSON.stringify(await read(page)));
        if ((q === "state=full&range=30d" || q === "state=randy&at=late&range=90d") && (sort === "Shares" || width >= 1024 && sort === "Reach")) {
          const sec = page.locator("[aria-labelledby='posts-work']");
          if (await sec.count()) { await page.addStyleTag({ content: ".sticky{position:relative!important}" }); } if (await sec.count()) await sec.screenshot({ path: `${OUT}/posts-${q.startsWith("state=full") ? "full" : "randy"}-${sort.toLowerCase()}-${width}-${n}.png` });
        }
        if (!(await seg.count())) break;
      }
    }
    // picture-failed: every post picture request fails
    await page.route(/\/demo\/post-|cdninstagram|fbcdn/, (r) => r.request().resourceType() === "image" ? r.abort() : r.continue());
    await page.goto(`${BASE}/insights?view=insights&state=full&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
    await page.waitForTimeout(500);
    console.log(n, width, "picture-failed", JSON.stringify(await read(page)));
    const sec = page.locator("[aria-labelledby='posts-work']");
    if (await sec.count()) { await page.addStyleTag({ content: ".sticky{position:relative!important}" }); } if (await sec.count()) await sec.screenshot({ path: `${OUT}/posts-picture-failed-${width}-${n}.png` });
    await ctx.close();
  }
  await b.close();
}
