// Pixel diff of two screenshot folders (same file names), in a headless Chromium canvas.
// Prints each file: size match, differing pixels, and the bounding box of the differences;
// writes a red-overlay PNG for any file that differs.
// Usage: PW_DIR=<playwright install> node artifacts/wmds-062/diff.mjs <beforeDir> <afterDir> <outDir>
import { createRequire } from "node:module";
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const require = createRequire(process.env.PW_DIR ? `${process.env.PW_DIR}/package.json` : new URL("../../.cursor/skills/verify-pitchkit/helpers/package.json", import.meta.url));
const { chromium } = require("playwright");
const [before, after, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
let same = 0;
for (const name of readdirSync(before).filter((f) => f.endsWith(".png")).sort()) {
  if (!existsSync(`${after}/${name}`)) {
    console.log(`MISSING ${name}`);
    continue;
  }
  const a = readFileSync(`${before}/${name}`).toString("base64");
  const b = readFileSync(`${after}/${name}`).toString("base64");
  const r = await page.evaluate(
    async ([a, b]) => {
      const load = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${src}`; });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
      const ctx = (img) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x; };
      const da = ctx(ia).getImageData(0, 0, w, h).data, db = ctx(ib).getImageData(0, 0, w, h).data;
      const oc = document.createElement("canvas"); oc.width = w; oc.height = h; const ox = oc.getContext("2d"); ox.globalAlpha = 0.35; ox.drawImage(ib, 0, 0); ox.globalAlpha = 1;
      const od = ox.getImageData(0, 0, w, h);
      let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let i = 0; i < da.length; i += 4) {
        if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) + Math.abs(da[i + 3] - db[i + 3]) > 0) {
          n++; const p = i / 4, x = p % w, y = (p / w) | 0;
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          od.data[i] = 255; od.data[i + 1] = 0; od.data[i + 2] = 0; od.data[i + 3] = 255;
        }
      }
      ox.putImageData(od, 0, 0);
      return { sizeA: `${ia.width}x${ia.height}`, sizeB: `${ib.width}x${ib.height}`, n, box: n ? [x0, y0, x1, y1] : null, png: n ? oc.toDataURL("image/png").split(",")[1] : null };
    },
    [a, b],
  );
  if (r.n === 0 && r.sizeA === r.sizeB) { same++; console.log(`SAME    ${name}`); continue; }
  console.log(`DIFF    ${name} size ${r.sizeA} → ${r.sizeB}, ${r.n} px, box ${r.box?.join(",")}`);
  if (r.png) writeFileSync(`${out}/${name}`, Buffer.from(r.png, "base64"));
}
console.log(`${same} identical`);
await browser.close();
