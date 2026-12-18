// Piece 5 probe: the shares line and the Who saw card in every fixture, range and date state.
// Demo session on local `next dev` (PITCHKIT_DEV_CONNECT_PREVIEW=1), viewer in America/Chicago.
import { chromium, webkit } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:3521";
const OUT = process.argv[2] ?? "artifacts/insights-shares";
const STATES = ["state=full", "state=full-pending", "state=randy&at=early", "state=randy&at=late", "state=randy-gap&at=early", "state=randy-complete&at=late", "state=offline", "state=full&grid=retrieving"];
const RANGES = ["7d", "30d", "90d", "year"];
const engines = (process.env.ENG ?? "chromium,webkit").split(",");
for (const n of engines) {
  const b = await (n === "chromium" ? chromium : webkit).launch();
  for (const width of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: "America/Chicago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/signin`);
    await page.getByRole("button", { name: /Continue with Instagram/i }).click();
    await page.waitForURL(/insights/, { timeout: 60000 });
    for (const state of STATES) {
      for (const range of RANGES) {
        await page.goto(`${BASE}/insights?view=insights&range=${range}&${state}`, { waitUntil: "networkidle", timeout: 120000 });
        await page.waitForTimeout(300);
        const r = await page.evaluate(() => {
          const line = document.querySelector("[data-spread-line]");
          const who = [...document.querySelectorAll("section")].find((s) => s.getAttribute("aria-label") === "Who saw your content");
          const p = line?.querySelector("p");
          const sentence = document.querySelector("[data-insights-sentence]");
          return {
            line: p?.textContent ?? null,
            lineTag: p?.tagName ?? null,
            lineSize: p ? getComputedStyle(p).fontSize : null,
            lineOpacity: line ? getComputedStyle(line).opacity : null,
            badgeHidden: line?.firstElementChild?.getAttribute("aria-hidden") ?? null,
            belowSentence: line && sentence ? Math.round(line.getBoundingClientRect().top - sentence.getBoundingClientRect().bottom) : null,
            who: who ? who.innerText.replace(/\s+/g, " ") : null,
            scrollX: document.documentElement.scrollWidth > innerWidth,
          };
        });
        console.log(n, width, state, range, JSON.stringify(r));
        if (range === "30d" && ["state=full", "state=randy&at=early"].includes(state)) {
          const tag = state === "state=full" ? "full" : "randy";
          await page.screenshot({ path: `${OUT}/insights-${tag}-${width}-${n}.png`, fullPage: true });
        }
      }
    }
    await ctx.close();
  }
  await b.close();
}
