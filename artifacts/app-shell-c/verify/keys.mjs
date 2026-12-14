// Keyboard-only pass + reduced motion strip check.
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://Bos-Mac-mini.local:3113";
const b = await chromium.launch();
const out = [];
for (const width of [1440, 390]) {
  const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  await p.goto(base + "/signin");
  await p.getByRole("button", { name: /Continue with Instagram/i }).first().click();
  await p.waitForURL(/insights/);
  await p.goto(base + "/insights?history=sample");
  await p.waitForLoadState("networkidle");
  const desc = () =>
    p.evaluate(() => {
      const a = document.activeElement;
      return a ? `${a.tagName.toLowerCase()}${a.getAttribute("role") ? `[role=${a.getAttribute("role")}]` : ""} "${(a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 40)}"` : "none";
    });
  const stops = [];
  for (let i = 0; i < 16; i++) {
    await p.keyboard.press("Tab");
    stops.push(await desc());
  }
  out.push(`${width} tab order: ${stops.join(" → ")}`);
  // Skip link: first stop, Enter → focus moves past the rail; the next Tab lands on a tab.
  await p.goto(base + "/insights?history=sample");
  await p.waitForLoadState("networkidle");
  await p.keyboard.press("Tab");
  const first = await desc();
  await p.keyboard.press("Enter");
  await p.keyboard.press("Tab");
  out.push(`${width} skip: first=${first}; after Enter+Tab=${await desc()}`);
  // Arrow keys move between tabs; Enter on Insights shows the Insights panel.
  await p.keyboard.press("ArrowRight");
  out.push(`${width} ArrowRight → ${await desc()}`);
  await p.keyboard.press("Enter");
  await p.waitForTimeout(300);
  out.push(`${width} url after Enter: ${p.url()}`);
  if (width < 600) {
    // Reduced motion: collapse is instant (no transition on the strip parts).
    const t = await p.evaluate(() => {
      const strip = document.querySelectorAll('aside[aria-label="Your kit"]');
      const el = strip[strip.length - 1];
      return [...el.querySelectorAll("*")].map((n) => getComputedStyle(n).transitionDuration).filter((d) => d !== "0s" && !/^0s(, 0s)*$/.test(d)).slice(0, 3);
    });
    out.push(`${width} reduced-motion transitions on strip: ${t.length ? t.join(",") : "none"}`);
  }
  await ctx.close();
}
await b.close();
console.log(out.join("\n"));
