import { chromium } from "playwright";
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 320, height: 844 } })).newPage();
await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
await p.goto("http://Bos-Mac-mini.local:3113/insights?grid=pulling"); await p.waitForLoadState("networkidle");
const pr = p.getByRole("progressbar").first(); await pr.evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
const bb = await pr.boundingBox();
await p.screenshot({ path: process.argv[2], clip: { x: 0, y: bb.y - 40, width: 320, height: 90 } });
console.log(await pr.getAttribute("aria-valuetext"), "|", await pr.getAttribute("aria-label"));
await b.close();
