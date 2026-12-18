import { chromium, webkit } from "playwright";
const BASE = "http://localhost:3521";
const OUT = process.argv[2];
const WHITE = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#ffffff"/></svg>`;
const lum = ([r, g, b]) => { const c = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
for (const n of ["chromium", "webkit"]) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 1024, 390, 320]) {
    const ctx = await b.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, deviceScaleFactor: 1, timezoneId: "America/Chicago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: /Continue with Instagram/i }).click();
    await page.waitForURL(/insights/, { timeout: 60000 });
    await page.route(/\/demo\/post-/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: WHITE }));
    await page.goto(`${BASE}/insights?view=insights&state=full&range=30d`, { waitUntil: "networkidle", timeout: 120000 });
    await page.addStyleTag({ content: ".sticky{position:relative!important}" });
    const sec = page.locator("[aria-labelledby='posts-work']");
    await sec.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await sec.screenshot({ path: `${OUT}/posts-white-picture-${width}-${n}.png` });
    // Background only: hide the text, then read the pixel just inside the top of each text box (the lightest point behind it).
    const boxes = await page.evaluate(() => [...document.querySelectorAll("[data-tile-foot]")].map((f) => {
      const [num, det] = f.querySelectorAll("p");
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left + 6), y: Math.round(b.top + 1), y2: Math.round(b.bottom - 1) }; };
      return { num: r(num), det: det ? r(det) : null };
    }));
    await page.addStyleTag({ content: "[data-tile-foot] p{color:transparent!important}" });
    await page.waitForTimeout(100);
    const shot = await page.screenshot();
    const px = await page.evaluate(async ({ data, pts }) => {
      const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      return pts.map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3)));
    }, { data: shot.toString("base64"), pts: boxes.flatMap((bx) => [[bx.num.x, bx.num.y], bx.det ? [bx.det.x, bx.det.y] : [bx.num.x, bx.num.y2]]) });
    const white = [255, 255, 255];
    const rows = boxes.map((bx, i) => ({ tile: i + 1, numberTopBg: px[2 * i], numberTop: +ratio(white, px[2 * i]).toFixed(2), detailTopBg: bx.det ? px[2 * i + 1] : null, detailTop: bx.det ? +ratio(white, px[2 * i + 1]).toFixed(2) : null }));
    const minN = Math.min(...rows.map((r) => r.numberTop)), minD = Math.min(...rows.filter((r) => r.detailTop != null).map((r) => r.detailTop));
    console.log(n, width, `number-top min ${minN} (need 3)`, `detail-top min ${minD} (need 4.5)`, JSON.stringify(rows));
    await ctx.close();
  }
  await b.close();
}
