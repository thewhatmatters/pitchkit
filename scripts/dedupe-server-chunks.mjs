/**
 * Turbopack writes a byte-identical copy of a shared server chunk for every route group that uses it
 * (only the trailing `//# sourceMappingURL=<own name>.map` comment differs). OpenNext bundles every
 * copy into the Worker, so the same WMDS / React code shipped up to nine times. Runs after `next build`
 * (`npm run build`, which `opennextjs-cloudflare build` calls): each duplicate becomes
 * `module.exports=require("./<first copy>")`.
 *
 * Safe because a Turbopack chunk is only data: `module.exports=[id, factory, id, factory, …]`. The
 * runtime (`loadRuntimeChunkPath` in `[turbopack]_runtime.js`) requires it, installs each factory
 * under its module id only if the id has none yet, and remembers the chunk by its own path. Getting
 * the same array back for two paths installs the same factories once — what already happens when the
 * second identical copy loads. Only files that start with `module.exports=[` are touched; the
 * runtimes and every other file stay as Next wrote them.
 *
 * Processes `.next/server` and the standalone copy OpenNext reads (`.next/standalone/.next/server`).
 * Fails the build if neither exists, so an output layout change cannot silently ship the fat Worker.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const CHUNK_PREFIX = "module.exports=[";
/** The only line Turbopack varies between copies. */
const SOURCE_MAP_TAIL = /\n\/\/# sourceMappingURL=[^\n]*\n?$/;
const POINTER = /^module\.exports=require\("[^"]+"\);\n$/;

function* jsFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* jsFiles(full);
    else if (entry.isFile() && entry.name.endsWith(".js")) yield full;
  }
}

export function dedupe(serverDir) {
  const groups = new Map();
  for (const file of jsFiles(serverDir)) {
    const code = readFileSync(file, "utf8");
    if (!code.startsWith(CHUNK_PREFIX) || POINTER.test(code)) continue;
    const key = createHash("sha256").update(code.replace(SOURCE_MAP_TAIL, "")).digest("hex");
    const list = groups.get(key) ?? [];
    list.push({ file, bytes: Buffer.byteLength(code) });
    groups.set(key, list);
  }
  let files = 0;
  let bytes = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.file < b.file ? -1 : 1));
    const [first, ...copies] = list;
    for (const copy of copies) {
      let rel = path.relative(path.dirname(copy.file), first.file).split(path.sep).join("/");
      if (!rel.startsWith(".")) rel = `./${rel}`;
      writeFileSync(copy.file, `module.exports=require(${JSON.stringify(rel)});\n`);
      files += 1;
      bytes += copy.bytes;
    }
  }
  return { files, bytes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const dirs = [".next/server", ".next/standalone/.next/server"].map((d) => path.join(root, d));
  const present = dirs.filter((d) => existsSync(d));
  if (present.length === 0) {
    console.error("dedupe-server-chunks: no .next/server output found; run after `next build`.");
    process.exit(1);
  }
  for (const dir of present) {
    const { files, bytes } = dedupe(dir);
    console.log(
      `dedupe-server-chunks: ${path.relative(root, dir)}: ${files} duplicate chunks → pointers (${(bytes / 1024).toFixed(0)} KiB)`,
    );
  }
}
