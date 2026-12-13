import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { dedupe } from "../scripts/dedupe-server-chunks.mjs";

const chunk = (body: string, name: string) => `module.exports=[1,a=>{${body}}];\n\n//# sourceMappingURL=${name}.map`;

test("identical Turbopack chunks (but for the source map line) become pointers to the first copy", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "dedupe-"));
  mkdirSync(path.join(dir, "chunks/ssr"), { recursive: true });
  const files = {
    "chunks/ssr/b.js": chunk("shared()", "b.js"),
    "chunks/ssr/a.js": chunk("shared()", "a.js"),
    "chunks/c.js": chunk("shared()", "c.js"),
    "chunks/ssr/own.js": chunk("own()", "own.js"),
    "chunks/ssr/[turbopack]_runtime.js": "var RUNTIME_PUBLIC_PATH = 1;",
    "chunks/[turbopack]_runtime.js": "var RUNTIME_PUBLIC_PATH = 1;",
  };
  for (const [name, code] of Object.entries(files)) writeFileSync(path.join(dir, name), code);

  assert.deepEqual(dedupe(dir), {
    files: 2,
    bytes: Buffer.byteLength(files["chunks/ssr/b.js"]) + Buffer.byteLength(files["chunks/c.js"]),
  });
  const read = (name: string) => readFileSync(path.join(dir, name), "utf8");
  // First copy by path order: chunks/c.js sorts before chunks/ssr/*.
  assert.equal(read("chunks/c.js"), files["chunks/c.js"]);
  assert.equal(read("chunks/ssr/a.js"), 'module.exports=require("../c.js");\n');
  assert.equal(read("chunks/ssr/b.js"), 'module.exports=require("../c.js");\n');
  // Different code and the runtimes (not chunk arrays) stay as written.
  assert.equal(read("chunks/ssr/own.js"), files["chunks/ssr/own.js"]);
  assert.equal(read("chunks/ssr/[turbopack]_runtime.js"), files["chunks/ssr/[turbopack]_runtime.js"]);
  assert.equal(read("chunks/[turbopack]_runtime.js"), files["chunks/[turbopack]_runtime.js"]);

  // The runtime's `require(chunkPath)` gets the very same module array for every copy.
  const req = createRequire(path.join(dir, "x.js"));
  assert.equal(req("./chunks/ssr/a.js"), req("./chunks/c.js"));
  assert.equal(req("./chunks/ssr/b.js"), req("./chunks/c.js"));

  // A second run (OpenNext may build twice) changes nothing.
  assert.deepEqual(dedupe(dir), { files: 0, bytes: 0 });
});
