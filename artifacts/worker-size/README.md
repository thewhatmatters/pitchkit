# Worker size (free plan, 3 MB gzip)

Measured 2026-12-13 on `origin/main` 5335397 with `npx wrangler deploy --dry-run` (OpenNext 1.20.6, Next 16.3.4 Turbopack, wrangler 4.128.0).

| | raw | gzip (wrangler) |
|---|---|---|
| Before | 12,053.84 KiB | **3,025.42 KiB** (47 KiB under the limit) |
| After | 9,454.50 KiB | **2,365.41 KiB** (707 KiB under) |

Per upload module (`gzip -9`, `dry-run-sizes.txt`):

| module | before | after |
|---|---|---|
| worker.js | 2,398 KiB | 1,744 KiB |
| resvg.wasm (share card) | 515 KiB | 515 KiB |
| Geist-Regular.ttf (next/og default font) | 57 KiB | 57 KiB |
| yoga.wasm (share card) | 28 KiB | 28 KiB |

Inside worker.js by input (`breakdown-before.txt` / `breakdown-after.txt`, raw bytes from OpenNext's esbuild metafile `handler.mjs.meta.json`; regenerate with `node artifacts/worker-size/breakdown.mjs`): 7,105 → 5,288 KiB.

## The cut: identical Turbopack server chunks

Turbopack writes a copy of each shared server chunk for every route group that uses it. The copies differ only in their last line, `//# sourceMappingURL=<own name>.map`. OpenNext bundles every copy. On main that was 31 extra copies, 1,698 KiB raw: the WMDS/React SSR chunk ×4 (280 KiB each), a route-handler chunk ×9 (56 KiB), WMDS dist chunks ×6 (35 KiB), and others ×2.

`scripts/dedupe-server-chunks.mjs` runs after `next build` (`npm run build`, which `opennextjs-cloudflare build` calls). It turns each copy into `module.exports=require("./<first copy>")`, in `.next/server` and in `.next/standalone/.next/server`, the copy OpenNext reads. It only touches files that start with `module.exports=[`. It fails the build if neither directory exists.

Why it is safe: a Turbopack chunk is data, `[id, factory, …]`. The runtime's `loadRuntimeChunkPath` requires the chunk and installs each factory only for ids that don't have one yet. It records loaded chunks by path. Returning the same array for two paths installs the same factories once, which is what already happened when the second identical copy loaded. `lib/dedupe-server-chunks.test.ts` covers the rewrite, the untouched runtimes and the shared `require` result.

The same workaround is used in other OpenNext projects (gap-app-v2 #2247, xecret #103, ishortn #863). OpenNext has no option for this. Its docs only point at the metafile and the bundle analyzer. Upstream PR #1498 dedupes inline CSS only.

## Proof of no behaviour change

In workerd (`opennextjs-cloudflare preview --var PITCHKIT_LOCAL_PREVIEW:1 --test-scheduled`, empty local KV each run), `capture.sh` sent 50 requests. They cover: landing, signin (+ code step, error), the `/?error=` forward, legal pages, a stale cookie, session clear, the email form POST, stub Instagram connect, /insights (all views), /settings, /k/demo (anon, owner, sample kit, sample pitch), /k/demo/og.png, 404s (kit, pitch, page, og), API routes (hide/restore, pitches, profile, beacon, Meta deletion, cross-origin 403, anon 401), the cron (`/__scheduled`) and sign out.

- `routes-before.txt` = `routes-after.txt`: status, Location, Content-Type and body length are identical for all 50.
- Bodies are byte-identical once the build id and timestamps are masked. `routes-normalized-diff.txt` holds the only differences, which are ETags (they hash the build id). The og.png bytes are identical.
- The Playwright flows (`flows.sh` on the verify-pitchkit harness: landing, signin, connect, Insights, PitchKit tab, settings, public kit, sample kit, 404) passed 15 of 15 steps on both builds. The ARIA snapshots in `flows/before` and `flows/after` are identical, and the Insights and kit screenshots are byte-identical.

**Workers preview vs production.** Workers Builds passed on the PR. `capture.sh` was then run against the PR's Workers preview (live secrets, real KV) and against pitchkit.app, which runs main 5335397. All 50 statuses match (`routes-pr-preview.txt` / `routes-prod-main.txt`). Once the host, build id and timestamps are masked, 48 of 48 bodies are byte-identical, and og.png is byte-identical. With live secrets, connect redirects to Instagram, so the signed-in pages were covered in workerd only.

Not covered locally: a real pitch page with data. Pitches need SQL; the local preview is KV-only, so `/api/pitches` answers 503 on both builds and the pitch layout was checked through `?sample=pitch`. Also not covered: live Instagram OAuth and Hyperdrive.

## Checked and not taken

- **react-dom server variants, `app-page-turbo-experimental`**: neither is in the bundle. Only `react-dom-server.edge` (190 KiB raw) is bundled, and OpenNext already defines `__NEXT_EXPERIMENTAL_REACT=false`. The variants exist on disk in `.next/standalone/node_modules` but esbuild never pulls them in.
- **`next/dist/compiled/jsonwebtoken`** (124 KiB raw, about 30 KiB gzip): required only by draft/preview mode once the `__prerender_bypass` cookie matches the build's secret `previewModeId`. The app never enables draft mode. **Next test mode + `@mswjs/interceptors`** (about 70 KiB raw): loaded only with `experimentalTestProxy`. Both are unreachable, but OpenNext offers no hook to alias them. Taking them means patching `node_modules` (patch-package) for about 45 KiB gzip. Not worth it now.
- **`pages-turbo.runtime`** (132 KiB raw): Next can still route through `pages/_error`, so not provably dead.

## Share card (`/k/[handle]/og.png`): options only, unchanged here

Its cost is about 790 KiB gzip: `@vercel/og` JS ~125, resvg.wasm 515, yoga.wasm 28, next/og's default Geist TTF 57, and our embedded Geist + Geist Serif (`lib/og-fonts.ts`) 63.

| option | Worker saving | trade-off |
|---|---|---|
| Separate small Worker on route `pitchkit.app/k/*/og.png` | ~790 KiB | Second deploy and Worker. It needs its own KV/Hyperdrive bindings and the kit load code (`loadPublicKit`); keep the routes in sync. |
| Lighter renderer | little | satori → SVG alone drops resvg (515 KiB), but social crawlers want PNG/JPEG. Other PNG renderers also ship a wasm rasteriser. |
| Static card (one branded PNG in `public/`) | ~790 KiB | No per-kit name or stats in unfurls. |
| Workers Paid ($5/mo, 10 MB) | none needed | Keeps everything as is. |
