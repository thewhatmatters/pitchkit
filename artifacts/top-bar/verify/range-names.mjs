import { chromium, webkit } from "playwright";
for (const e of [chromium, webkit]) { const b = await e.launch();
 for (const w of [1440, 390]) { const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
  await p.goto("http://Bos-Mac-mini.local:3113/signin"); await p.getByRole("button", { name: /Continue with Instagram/i }).first().click(); await p.waitForURL(/insights/);
  await p.goto("http://Bos-Mac-mini.local:3113/insights?view=insights"); await p.waitForLoadState("networkidle");
  const snap = await p.locator("body").ariaSnapshot();
  console.log(e.name(), w, [...new Set(snap.split("\n").filter(l => l.includes("radio")).map(l => l.trim()))].join(" | "));
 } await b.close(); }
