import { chromium, webkit } from "playwright";
const [base, out, eng = "chromium", only] = process.argv.slice(2);
const states = [["normal", "view=kit"], ["edit", "view=edit"], ["first-sync", "view=kit&grid=pulling"], ["offline", "view=kit&state=offline"], ["sample", "view=kit&sample=kit"]];
for (const n of eng.split(",")) {
  const b = await { chromium, webkit }[n].launch();
  for (const w of [1440, 1024, 390, 320]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto(base + "/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
    for (const [name, q] of states) {
      if (only && name !== only) continue;
      await p.goto(`${base}/insights?${q}`); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
      const info = await p.evaluate(() => {
        const f = document.querySelector("iframe[data-kit-frame]");
        const doc = f?.contentDocument;
        return {
          sideScroll: document.documentElement.scrollWidth > window.innerWidth,
          frame: f ? `${Math.round(f.getBoundingClientRect().width)}x${Math.round(f.getBoundingClientRect().height)}` : "none",
          inner: doc ? `${doc.documentElement.clientWidth}` : null,
          ready: !!doc?.querySelector("[data-kit-preview]"),
          focusableInside: doc ? [...doc.querySelectorAll("a[href],button")].filter((e) => !e.inert).length : null,
          failed: document.body.innerText.includes("The preview didn"),
        };
      });
      console.log(n, w, name, JSON.stringify(info));
      await p.screenshot({ path: `${out}/${name}-${n}-${w}.png`, fullPage: w < 1024 });
    }
    await ctx.close();
  }
  await b.close();
}
