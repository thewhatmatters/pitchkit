// Size breakdown of the OpenNext server bundle from its esbuild metafile.
// Usage: node artifacts/worker-size/breakdown.mjs [.open-next/server-functions/default/handler.mjs.meta.json]
import { readFileSync } from "node:fs";
const path = process.argv[2] ?? ".open-next/server-functions/default/handler.mjs.meta.json";
const meta = JSON.parse(readFileSync(path, "utf8"));
const out = Object.values(meta.outputs)[0];
const rows = Object.entries(out.inputs).map(([file, v]) => ({ file, bytes: v.bytesInOutput }));
const group = (f) => {
  let m = f.match(/node_modules\/next\/dist\/compiled\/([^/]+)\/([^/]+)/);
  if (m) return `next/compiled/${m[1]}/${m[2]}`;
  m = f.match(/\.next\/server\/chunks\/ssr\/([^/]+)/);
  if (m) return `.next/server/chunks/ssr/${m[1]}`;
  m = f.match(/\.next\/server\/(app|chunks)\/(.+)/);
  if (m) return `.next/server/${m[1]}/${m[2].split("/").slice(0, 2).join("/")}`;
  m = f.match(/node_modules\/next\/dist\/(.+?)\//);
  if (m) return `next/dist/${m[1]}/*`;
  m = f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (m) return m[1];
  return f;
};
const by = new Map();
for (const r of rows) by.set(group(r.file), (by.get(group(r.file)) ?? 0) + r.bytes);
const total = rows.reduce((a, r) => a + r.bytes, 0);
console.log(`total bytesInOutput ${(total / 1024).toFixed(0)} KiB across ${rows.length} inputs`);
for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.TOP ?? 60)))
  console.log(`${(v / 1024).toFixed(1).padStart(9)} KiB  ${k}`);
