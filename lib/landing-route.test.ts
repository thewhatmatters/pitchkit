import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { forwardsToSignIn, SIGN_IN_QUERY_KEYS, STATIC_LANDING_PATH } from "./landing-route";
import { SESSION_COOKIE } from "./session";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("/ shows the landing to signed-out visitors", () => {
  it("old /?error=… /?step=… /?deleted=1 /?preview=… links still forward to /signin", () => {
    for (const key of ["error", "step", "deleted", "token_hash", "preview", "state", "disconnected", "returning", "handle"]) {
      assert.ok(forwardsToSignIn({ [key]: "x" }), key);
    }
    assert.ok(forwardsToSignIn({ error: "oauth_state", utm_source: "x" }));
  });

  it("no query, or only tracking params, shows the landing", () => {
    assert.equal(forwardsToSignIn({}), false);
    assert.equal(forwardsToSignIn({ utm_source: "newsletter", fbclid: "1" }), false);
    // Auth-provider callback params forward too (Supabase error redirect, PKCE code).
    assert.ok(forwardsToSignIn({ code: "abc" }));
    assert.ok(forwardsToSignIn({ error_code: "otp_expired" }));
  });

  it("every query key /signin reads is in SIGN_IN_QUERY_KEYS", () => {
    const page = read("app/signin/page.tsx");
    const block = page.slice(page.indexOf("searchParams: Promise<{"), page.indexOf("}>;", page.indexOf("searchParams: Promise<{")));
    for (const [, key] of block.matchAll(/^\s+(\w+)\?:/gm)) {
      assert.ok((SIGN_IN_QUERY_KEYS as readonly string[]).includes(key), `${key} missing from SIGN_IN_QUERY_KEYS`);
    }
  });

  it("next.config rewrites a cookie-less, query-less / to the static landing", () => {
    const config = read("next.config.ts");
    assert.match(config, new RegExp(`SESSION_COOKIE_NAME = "${SESSION_COOKIE}"`));
    assert.match(config, /source: "\/",\s*missing: \[/);
    assert.match(config, /key, value: "\.\+" \}/);
    assert.match(config, /destination: STATIC_LANDING_PATH/);
    assert.equal(STATIC_LANDING_PATH, "/landing");
    // Direct /landing is a duplicate of /: noindex by header (matches the request path, so / never gets it).
    assert.match(config, /source: STATIC_LANDING_PATH, headers: \[\{ key: "X-Robots-Tag", value: "noindex" \}\]/);
    assert.match(read("app/landing/page.tsx"), /export const dynamic = "force-static";/);
  });

  it("the landing keeps one h1, a skip link, and its copy in lib/copy.ts", () => {
    const landing = read("components/landing-page.tsx");
    assert.equal(landing.match(/<h1\b/g)?.length, 1);
    assert.match(landing, /<SkipLink target="main">/);
    assert.match(landing, /<main id="main"/);
    assert.doesNotMatch(landing, /noor\.jpg/);
    // Hero visual A is a swappable slot: the hero takes it as `visual`, and it owns no hero copy.
    assert.match(landing, /<Hero visual=\{<HeroVisualA \/>\} \/>/);
    assert.doesNotMatch(read("components/landing/hero-visual-a.tsx"), /LANDING_HERO|<h1|<Button/);
    const copy = read("lib/copy.ts");
    assert.doesNotMatch(copy, /See which pitches are waiting on you/);
    assert.doesNotMatch(copy, /engagement and saves/);
  });
});
