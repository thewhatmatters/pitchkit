import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { oauthLandingPath } from "./oauth-finish";
import { signedInPath } from "./email-signin";
import { SIGN_IN_PATH, signInForwardPath } from "./session";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("sign-in lives at /signin; / forwards there", () => {
  it("SIGN_IN_PATH is /signin", () => {
    assert.equal(SIGN_IN_PATH, "/signin");
  });

  it("/ keeps the query so old links and emails still land", () => {
    assert.equal(signInForwardPath({}), "/signin");
    assert.equal(signInForwardPath({ error: "oauth_state" }), "/signin?error=oauth_state");
    assert.equal(signInForwardPath({ step: "code" }), "/signin?step=code");
    assert.equal(signInForwardPath({ deleted: "1" }), "/signin?deleted=1");
    assert.equal(
      signInForwardPath({ step: "confirm", token_hash: "abc 123&x" }),
      "/signin?step=confirm&token_hash=abc+123%26x",
    );
    assert.equal(signInForwardPath({ a: ["1", "2"], b: undefined }), "/signin?a=1&a=2");
  });

  it("/ sends a kit owner to /insights, an email account or a sign-in query to /signin, everyone else to the landing", () => {
    const root = read("app/page.tsx");
    assert.match(root, /if \(insightsGate\(session\)\) redirect\("\/insights"\);/);
    assert.match(root, /forwardsToSignIn\(params\) \|\| \(cookie && \(await resolveAccountSession\(cookie, "page"\)\)\)/);
    assert.match(root, /redirect\(signInForwardPath\(params\)\);/);
    assert.match(root, /return <LandingPage \/>;/);
    assert.doesNotMatch(root, /SignInLayout|ConnectInstagramScreen/);
  });

  it("/signin owns the sign-in and Connect Instagram screens; a kit owner goes to /insights", () => {
    const page = read("app/signin/page.tsx");
    assert.match(page, /<SignInLayout/);
    assert.match(page, /<ConnectInstagramScreen/);
    assert.match(page, /if \(insightsGate\(session\)\) \{[\s\S]*?redirect\("\/insights"\);\s*\}/);
    // A refused second Instagram goes to Account settings, not /insights (the reason would be dropped).
    assert.match(page, /params\.error === "oauth_account_connected"\) \{\s*redirect\(oauthLandingPath\("oauth_account_connected", refusedHandle\)\);/);
    assert.match(page, /params\.preview === "signin"/);
    assert.match(page, /params\.preview === "connect"/);
    // "Use a different email" is a real link to /signin (in place with JS).
    const flow = read("components/email-sign-in.tsx");
    assert.match(flow, /const SIGN_IN_PATH = "\/signin";/);
    assert.match(flow, /<a\s+href=\{SIGN_IN_PATH\}[^>]*>\s*\{CODE_STEP_CHANGE_EMAIL\}/);
    assert.match(read("lib/copy.ts"), /CODE_STEP_CHANGE_EMAIL = "Use a different email"/);
  });

  it("every moved redirect targets /signin, never /?…", () => {
    assert.equal(oauthLandingPath("oauth_state"), "/signin?error=oauth_state");
    assert.equal(signedInPath({ handle: null, disconnectedAt: null }), "/signin");
    assert.equal(signedInPath({ handle: "noor", disconnectedAt: null }), "/insights");
    for (const file of [
      "lib/email-signin.ts",
      "lib/session.ts",
      "lib/oauth-finish.ts",
      "app/auth/instagram/route.ts",
      "app/insights/page.tsx",
      "app/settings/page.tsx",
    ]) {
      const src = read(file);
      assert.doesNotMatch(src, /"\/\?(error|step|deleted)|`\/\?error=\$\{/, `${file} still redirects to /?…`);
      assert.doesNotMatch(src, /redirect(WithCookies)?\((request, )?"\/"/, `${file} still redirects to /`);
    }
    const instagram = read("app/auth/instagram/route.ts");
    assert.equal(instagram.match(/redirectWithCookies\(request, SIGN_IN_PATH, \[\]\)/g)?.length, 2);
    assert.match(instagram, /oauthLandingPath\("personal"\) : SIGN_IN_PATH/);
    assert.match(read("lib/session.ts"), /signOutResponse\(request, "\/signin\?deleted=1"\)/);
    assert.match(read("components/deleted-toast.tsx"), /replaceState\(null, "", "\/signin"\)/);
  });

  it("Make your own kit on public kits opens /signin", () => {
    assert.match(read("components/kit-profile.tsx"), /<TextLink href="\/signin">\{MAKE_YOUR_OWN_KIT\}<\/TextLink>/);
  });
});
