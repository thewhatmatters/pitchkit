import { chromium } from "playwright";
const [base, path, out] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const log = [];
p.on("response", (r) => { if (r.url().includes(path.split("/").pop())) log.push(`${r.request().method()} ${r.status()} ${r.headers()["content-type"]} rsc=${r.request().headers()["rsc"] ?? "-"} prefetch=${r.request().headers()["next-router-prefetch"] ?? "-"} ${r.url().replace(base, "")}`); });
p.on("console", (m) => m.type() === "error" && log.push("console error: " + m.text()));
p.on("pageerror", (e) => log.push("pageerror: " + e.message));
await p.goto(base + "/k/demo", { waitUntil: "networkidle" });
const hasRouter = await p.evaluate(() => typeof window.next?.router?.push);
log.push("window.next.router.push: " + hasRouter);
// Prefetch, then a client-side navigation, as a <Link> would do.
await p.evaluate((u) => window.next.router.prefetch(u), path);
await p.waitForTimeout(1500);
const docBefore = await p.evaluate(() => performance.getEntriesByType("navigation").length + ":" + document.title);
await p.evaluate((u) => window.next.router.push(u), path);
await p.waitForTimeout(3000);
const after = await p.evaluate(() => ({ url: location.pathname, title: document.title, h1: document.querySelector("h1")?.textContent, navType: performance.getEntriesByType("navigation")[0]?.type, theme: document.querySelector("[data-theme]")?.getAttribute("data-theme") }));
log.push("before push: " + docBefore);
log.push("after push: " + JSON.stringify(after));
await p.screenshot({ path: out });
// Back to the kit, then the button on the expired page.
await p.click("text=See Demo Creator’s kit"); await p.waitForLoadState("networkidle");
log.push("after button: " + p.url().replace(base, "") + " " + (await p.title()));
console.log(log.join("\n")); await b.close();
