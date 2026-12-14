import { chromium, webkit } from "playwright";
const [url] = process.argv.slice(2);
const names = ["WWWWWWWWWWW WWWWWWWWWWWW".slice(0,23), "Mmmmmmmmmmm Mmmmmmmmmmmm".slice(0,23), "Wolfgang Amadeus Mozarts", "Ab Cdefghij Klmnopq Rstu", "MMMMMMMMMMM-MMMMMMMMMMMM".slice(0,23), "Christopher Wellington", "Christopher"];
for (const [en, eng] of [["chromium", chromium], ["webkit", webkit]]) {
  const b = await eng.launch(); const p = await b.newPage({ viewport: { width: 320, height: 640 } });
  await p.goto(url, { waitUntil: "networkidle" });
  const out = await p.evaluate((names) => {
    const a = document.querySelector("main a[href^='/k/']");
    const label = [...a.querySelectorAll("*")].concat([a]).find((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.includes("kit")));
    const lh = parseFloat(getComputedStyle(label).lineHeight) || 20;
    return names.map((n) => { const t = [...label.childNodes].find((x) => x.nodeType === 3 && x.textContent.includes("kit")); t.textContent = `See ${n}’s kit`; const r = document.createRange(); r.selectNodeContents(t); const lines = new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size; return `${n} (${n.length}): ${lines} lines, button ${Math.round(a.getBoundingClientRect().height)}px`; });
  }, names);
  console.log(en + "\n" + out.join("\n")); await b.close();
}
