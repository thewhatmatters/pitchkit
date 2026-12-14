# 410 on workerd: proofs (2026-12-14)

Three local workerd runs (`opennextjs-cloudflare preview` / `wrangler dev`), each with the in-memory pitch store switched on for the run only (a local edit to `devMemoryPitchesEnabled`, not committed; production keeps SQL pitches):

| Port | Build | Worker entry |
|---|---|---|
| 3523 | this branch | `worker.ts` (with `withResponseStatus`) |
| 3525 | this branch, same `.open-next` output | `worker.ts` without the wrapper (temp file, removed) |
| 3524 | origin/main `57cffff` | main's `worker.ts` |

## a) Archived link: GET and HEAD
`a-get-headers.txt` + `a-get-body.html` (19,977 bytes, full HTML, ends `</body></html>`), `a-head-headers.txt`: both **410 Gone**, `Content-Type: text/html; charset=utf-8`, `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`, same `Vary`, `x-opennext`, `x-powered-by`. Against the same route as a 200 (`a-main-archived-headers.txt`, main's plain kit; `a-qa-live-headers.txt`, a live pitch) the only different header line is `Link`, which lists the kit's preload images. No Set-Cookie with no cookie, a signed-in cookie or a dead cookie (`a-get-signedin-headers.txt`, `a-get-deadcookie-headers.txt`). Unit test: every header, including two Set-Cookie headers, survives the swap.

## b) RSC requests
`b-rsc-*`, `b-prefetch-*`: an `RSC: 1` request first gets Next's 307 to the `?_rsc=` URL, which answers **200** `text/x-component` (Next flushes RSC headers before the page renders; its own `notFound()` is also 200 on RSC, checked on an unknown slug, an unknown handle and `/insights`). The app has no client-side link to a pitch URL (Preview in the Pitches tab is `<a target="_blank">`, a document load). Forced through `window.next.router.prefetch` + `push` from `/k/demo` (`b-client-nav.txt`, `.png`): prefetches and the navigation get 200 RSC, the router renders the expired page (title "This link has expired · Pitchkit", paper theme, no page error), and its button goes back to `/k/demo`.

## c) Ten other routes
`c-routes/` (`nowrap-*`, `after-*`, `before-*` headers), summary in `c-routes-summary.txt`. Date header dropped, slugs masked.
- Same build with and without the wrapper: all ten **identical** (status and every header). Landing, og.png and the POST bodies are byte-identical too.
- origin/main vs this branch: seven identical; three differ only in build hashes from the new page's CSS: landing `ETag`, and the CSS chunk name in `Link` on the 404 and the redirect.

## d) Concurrency
`d-concurrency.txt` (`pairs.mjs`): 50 archived + live pairs, sent two at a time, then all 50 pairs at once (100 in flight). Archived 410 with the expired page and live 200 with the pitch every time; 0 failures. Each request carries its own `cf-connecting-ip`; without it the per-IP slug brake (60 lookups per 10 min) answers 404 to both after about 23 pairs, which is the brake working.

## e) Ordering
No `loading.tsx`, `template.tsx`, `layout.tsx` under `app/k`, or `<Suspense>` in `app/layout.tsx`, the page or `components/pitch-link-expired.tsx`. For an HTML request Next sends the status only once the shell has rendered, and the page is in the shell (the same rule that gives `notFound()` its 404). So `setResponseStatus(410)` runs before `handler.fetch` resolves. A comment in `app/k/[handle]/[slug]/page.tsx` names this, and `lib/pitch-link-expired.test.ts` ("410 ordering guarantee") fails if a loading/template/layout or Suspense is added above the page.
