import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { KIT_PREVIEW_HEADERS, KIT_PREVIEW_PATH } from "./lib/kit-preview-frame";
import { SIGN_IN_QUERY_KEYS, STATIC_LANDING_PATH } from "./lib/landing-route";

/** Same name as `SESSION_COOKIE` in lib/session.ts (lib/landing-route.test.ts checks). */
const SESSION_COOKIE_NAME = "pitchkit_session";

const nextConfig: NextConfig = {
  transpilePackages: ["@thewhatmatters/wmds"],
  serverExternalPackages: ["postgres"],
  agentRules: false,
  // Dev only: let LAN previews (http://Bos-Mac-mini.local:<port>) load next dev's scripts so pages hydrate.
  allowedDevOrigins: ["Bos-Mac-mini.local"],
  /**
   * Signed-out `/` (no session cookie, no query `/signin` needs) is served from the prerendered
   * `/landing` page, so it never touches KV or SQL and can be cached. Everything else falls through to
   * `app/page.tsx`, which resolves the session and redirects exactly as before (or renders the same
   * landing dynamically for a stale cookie).
   */
  /**
   * `/landing` is only the rewrite target; reached directly it is a duplicate of `/`. Headers match the
   * request's own path (OpenNext: `event.rawPath`), so the rewritten `/` doesn't get this.
   */
  async headers() {
    return [
      { source: STATIC_LANDING_PATH, headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      // The owner's Kit page frame: never indexed or cached, framed only by this origin.
      { source: KIT_PREVIEW_PATH, headers: KIT_PREVIEW_HEADERS.map((h) => ({ ...h })) },
      { source: `${KIT_PREVIEW_PATH}/:path*`, headers: KIT_PREVIEW_HEADERS.map((h) => ({ ...h })) },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          missing: [
            { type: "cookie", key: SESSION_COOKIE_NAME },
            // `value: ".+"`, not a bare key: OpenNext's matcher (@opennextjs/aws core/routing/matcher.js,
            // routeHasMatcher) tests a value-less query condition as `new RegExp("").test(...)`, which is
            // true even when the key is absent, so a bare `missing` query key never rewrites on Workers.
            ...SIGN_IN_QUERY_KEYS.map((key) => ({ type: "query" as const, key, value: ".+" })),
          ],
          destination: STATIC_LANDING_PATH,
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

// Dev-only: the platform proxy needs a local Postgres for the bound Hyperdrive
// (CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE). `next build` must not start it.
export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) initOpenNextCloudflareForDev();
  return nextConfig;
}
