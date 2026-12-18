import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createMemoryAccountStore, setAccountStoreForTests } from "./account-store";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EMAIL_RATE_FAIL, EMAIL_TRIES_FAIL, landingErrorCopy } from "./copy";
import {
  EMAIL_CONFIRM_AUTOSUBMIT_SCRIPT,
  EMAIL_CONFIRM_FORM_ID,
  EMAIL_CONFIRM_MANUAL_ID,
  EMAIL_CONFIRM_STATUS_ID,
  EMAIL_PENDING_COOKIE,
  handleEmailConfirm,
  handleEmailConfirmGet,
  handleEmailStart,
  handleEmailVerify,
  setEmailFetchForTests,
} from "./email-signin";
import { emptySecrets, setSecretsForTests } from "./env";
import { GRAPH_HOST } from "./graph";
import { EMPTY_AUDIENCE, readGraphSnapshotByHandle, writeGraphSnapshot } from "./graph-store";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import {
  INSTAGRAM_CODE_EXCHANGE_URL,
  INSTAGRAM_LONG_LIVED_URL,
  OAUTH_STATE_COOKIE,
} from "./instagram-oauth";
import { bindOAuthState, consumeOAuthState, LEGACY_STATE_PREFIX } from "./oauth-account";
import { finishLiveOAuth } from "./oauth-finish";
import type { User } from "./schema";
import { setEraseAuthFetchForTests } from "./creator-erase";
import { disconnectOwner, resolveAccountSession, resolveSession, SESSION_COOKIE } from "./session";
import { mintSessionToken, sessionTokenFromSetCookie } from "./session-test-helpers";
import { createMemorySqlStore, resetSqlStoreForTests, setSqlStoreForTests } from "./sql-store";
import { normalizeEmail, normalizeOtpCode } from "./supabase-auth";

const SUPABASE = "https://proj.supabase.co";
const AUTH_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function secrets() {
  return {
    ...emptySecrets(),
    IG_APP_ID: "id",
    IG_APP_SECRET: "secret",
    SUPABASE_URL: SUPABASE,
    SUPABASE_ANON_KEY: "anon",
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

type Call = { url: string; body: Record<string, unknown> };

function supabaseFetch(calls: Call[], verifyOk = true) {
  return async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    assert.equal((init?.headers as Record<string, string>).apikey, "anon");
    if (url.includes("/auth/v1/otp")) return json({});
    if (url.endsWith("/auth/v1/verify")) {
      return verifyOk
        ? json({ access_token: "x", user: { id: AUTH_ID, email: "Creator@Example.com" } })
        : json({ error: "otp_expired" }, 403);
    }
    return json({}, 404);
  };
}

function form(path: string, fields: Record<string, string>, cookie?: string) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: "http://localhost",
      "sec-fetch-site": "same-origin",
      ...(cookie ? { cookie } : {}),
    },
    body: new URLSearchParams(fields).toString(),
  });
}

let accounts: ReturnType<typeof createMemoryAccountStore>;

beforeEach(() => {
  setSecretsForTests(secrets());
  setHiddenKitNamespaceForTests(createMemoryHiddenKit());
  accounts = createMemoryAccountStore();
  setAccountStoreForTests(accounts);
  setSqlStoreForTests(createMemorySqlStore());
  setHasHyperdriveForTests(true);
});

afterEach(() => {
  setSecretsForTests(undefined);
  setHiddenKitNamespaceForTests(undefined);
  setAccountStoreForTests(undefined);
  setEmailFetchForTests(undefined);
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  mock.restoreAll();
});

async function signInByCode(): Promise<string> {
  const calls: Call[] = [];
  setEmailFetchForTests(supabaseFetch(calls));
  const start = await handleEmailStart(form("/auth/email", { email: " Creator@Example.com " }));
  assert.equal(start.headers.get("location"), "http://localhost/signin?step=code");
  const pending = start.headers.get("set-cookie")!;
  assert.match(pending, new RegExp(`^${EMAIL_PENDING_COOKIE}=`));
  assert.match(pending, /HttpOnly/);
  assert.equal(calls[0]!.url, `${SUPABASE}/auth/v1/otp?redirect_to=${encodeURIComponent("http://localhost/auth/email/confirm")}`);
  assert.deepEqual(calls[0]!.body, { email: "creator@example.com", create_user: true });

  const verify = await handleEmailVerify(
    form("/auth/email/verify", { code: "123 456" }, pending.split(";")[0]),
  );
  assert.equal(verify.status, 303);
  assert.equal(verify.headers.get("location"), "http://localhost/signin");
  assert.deepEqual(calls[1]!.body, { type: "email", email: "creator@example.com", token: "123456" });
  const cookies = verify.headers.getSetCookie();
  assert.equal(cookies.length, 1, "single Set-Cookie on the 303");
  const token = sessionTokenFromSetCookie(cookies[0]);
  assert.ok(token);
  return token!;
}

describe("email sign-in (Supabase Auth OTP)", () => {
  it("normalizes email and 6-digit codes", () => {
    assert.equal(normalizeEmail(" A@B.co "), "a@b.co");
    assert.equal(normalizeEmail("nope"), null);
    assert.equal(normalizeOtpCode("123-456"), "123456");
    assert.equal(normalizeOtpCode("12345"), null);
    // Supabase Email OTP length is a dashboard setting; accept 6–8 digits.
    assert.equal(normalizeOtpCode("1234 5678"), "12345678");
    assert.equal(normalizeOtpCode("1234567"), "1234567");
    assert.equal(normalizeOtpCode("123456789"), null);
    assert.equal(normalizeOtpCode("12a456"), null);
  });

  it("an 8-digit code is sent to Supabase verify", async () => {
    const calls: Call[] = [];
    setEmailFetchForTests(supabaseFetch(calls));
    const response = await handleEmailVerify(
      form("/auth/email/verify", { code: "1234 5678" }, `${EMAIL_PENDING_COOKIE}=creator%40example.com`),
    );
    assert.equal(response.headers.get("location"), "http://localhost/signin");
    const verify = calls.find((c) => c.url.endsWith("/auth/v1/verify"));
    assert.equal(verify?.body.token, "12345678");
  });

  it("a failed verify logs route + Supabase status + error code only (no code, token hash, or email)", async () => {
    const lines: string[] = [];
    const original = console.warn;
    console.warn = (...args: unknown[]) => lines.push(args.map(String).join(" "));
    try {
      setEmailFetchForTests(async () =>
        new Response(JSON.stringify({ code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }), {
          status: 403,
        }),
      );
      await handleEmailVerify(form("/auth/email/verify", { code: "654321" }, `${EMAIL_PENDING_COOKIE}=secret%40example.com`));
      await handleEmailConfirm(
        form("/auth/email/confirm", { token_hash: "hashvalue123456" }, `${EMAIL_PENDING_COOKIE}=secret%40example.com`),
      );
    } finally {
      console.warn = original;
    }
    assert.deepEqual(lines, [
      'pitchkit.email_verify_failed {"route":"/auth/email/verify","status":403,"error_code":"otp_expired"}',
      'pitchkit.email_verify_failed {"route":"/auth/email/confirm","status":403,"error_code":"otp_expired"}',
    ]);
    for (const line of lines) assert.doesNotMatch(line, /654321|hashvalue|secret|example\.com/);
  });

  it("is off without Supabase config or SQL", async () => {
    setSecretsForTests({ ...emptySecrets(), IG_APP_ID: "id", IG_APP_SECRET: "s" });
    const response = await handleEmailStart(form("/auth/email", { email: "a@b.co" }));
    assert.equal(response.headers.get("location"), "http://localhost/signin?error=email_off");
    setSecretsForTests(secrets());
    setAccountStoreForTests(null);
    const again = await handleEmailStart(form("/auth/email", { email: "a@b.co" }));
    assert.equal(again.headers.get("location"), "http://localhost/signin?error=email_off");
  });

  it("code → account + opaque session; not a kit owner until Instagram connects", async () => {
    const token = await signInByCode();
    const account = await resolveAccountSession(token, "route");
    assert.equal(account?.email, "creator@example.com");
    assert.equal(account?.handle, null);
    assert.equal(await resolveSession(token, "route"), null, "no kit yet → landing, not /insights");
    // Same Supabase user signs in again → same account.
    const again = await signInByCode();
    assert.equal((await resolveAccountSession(again, "route"))?.userId, account?.userId);
    assert.equal(accounts.accounts.size, 1);
  });

  it("a wrong or expired code does not sign in", async () => {
    setEmailFetchForTests(supabaseFetch([], false));
    const response = await handleEmailVerify(
      form("/auth/email/verify", { code: "000000" }, `${EMAIL_PENDING_COOKIE}=a%40b.co`),
    );
    assert.equal(response.headers.get("location"), "http://localhost/signin?error=email_code");
    assert.equal(response.headers.get("set-cookie"), null);
  });

  it("backup link: GET never verifies (scanners), POST does", async () => {
    const calls: Call[] = [];
    setEmailFetchForTests(supabaseFetch(calls));
    const get = await handleEmailConfirmGet(
      new Request("http://localhost/auth/email/confirm?token_hash=abcdef123456&type=email"),
    );
    assert.equal(get.headers.get("location"), "http://localhost/signin?step=confirm&token_hash=abcdef123456");
    assert.equal(calls.length, 0);
    const post = await handleEmailConfirm(
      form("/auth/email/confirm", { token_hash: "abcdef123456" }, `${EMAIL_PENDING_COOKIE}=creator%40example.com`),
    );
    assert.equal(post.headers.get("location"), "http://localhost/signin");
    assert.deepEqual(calls[0]!.body, { type: "email", token_hash: "abcdef123456" });
    assert.ok(sessionTokenFromSetCookie(post.headers.get("set-cookie")));
  });
});

describe("emailed link goes straight in", () => {
  it("GET never verifies, however often a scanner fetches it", async () => {
    const calls: Call[] = [];
    setEmailFetchForTests(supabaseFetch(calls));
    for (let i = 0; i < 3; i++) {
      const get = await handleEmailConfirmGet(
        new Request("http://localhost/auth/email/confirm?token_hash=abcdef123456&type=magiclink", {
          headers: { cookie: `${EMAIL_PENDING_COOKIE}=creator%40example.com` },
        }),
      );
      assert.equal(get.status, 303);
      assert.equal(get.headers.get("location"), "http://localhost/signin?step=confirm&token_hash=abcdef123456");
      assert.equal(get.headers.get("set-cookie"), null);
    }
    assert.equal(calls.length, 0);
    // A scanner that runs the page's script has no pending cookie: still no verify.
    const scanner = await handleEmailConfirm(form("/auth/email/confirm", { token_hash: "abcdef123456" }));
    assert.equal(scanner.headers.get("location"), "http://localhost/signin?error=email_device");
    assert.equal(calls.length, 0);
  });

  it("the confirm page auto-submits its POST once and shows Signing you in…", () => {
    const status = { hidden: true };
    const manual = { hidden: false };
    const attrs = new Map<string, string>();
    let submits = 0;
    const formEl = {
      getAttribute: (k: string) => attrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => void attrs.set(k, v),
      requestSubmit: () => void submits++,
      submit: () => assert.fail("prefers requestSubmit"),
    };
    const byId: Record<string, unknown> = {
      [EMAIL_CONFIRM_FORM_ID]: formEl,
      [EMAIL_CONFIRM_STATUS_ID]: status,
      [EMAIL_CONFIRM_MANUAL_ID]: manual,
    };
    const document = { getElementById: (id: string) => byId[id] ?? null };
    const run = new Function("document", EMAIL_CONFIRM_AUTOSUBMIT_SCRIPT);
    run(document);
    assert.equal(submits, 1);
    assert.equal(status.hidden, false);
    assert.equal(manual.hidden, true);
    run(document);
    assert.equal(submits, 1, "never submits twice");

    const component = readFileSync(join(process.cwd(), "components/email-confirm.tsx"), "utf8");
    assert.doesNotMatch(component, /^"use client"/, "server component: script runs during parse");
    assert.match(component, /id=\{EMAIL_CONFIRM_FORM_ID\}/);
    assert.match(component, /action=\{AUTH_EMAIL_CONFIRM_PATH\}/);
    assert.match(component, /method="post"/);
    assert.match(component, /name="token_hash"/);
    assert.match(component, /__html: EMAIL_CONFIRM_AUTOSUBMIT_SCRIPT/);
    assert.match(component, /EMAIL_SIGNING_IN/);
    assert.match(component, /<Button type="submit"[^>]*>\s*Sign in\s*<\/Button>/, "no-JS fallback");
    const copy = readFileSync(join(process.cwd(), "lib/copy.ts"), "utf8");
    assert.match(copy, /EMAIL_SIGNING_IN = "Signing you in…"/);
    const page = readFileSync(join(process.cwd(), "app/signin/page.tsx"), "utf8");
    assert.match(page, /from "@\/components\/email-confirm"/);
    assert.match(page, /<EmailConfirmForm tokenHash=\{tokenHash\} \/>/);
  });

  it("success lands on the owner admin when a kit is connected", async () => {
    accounts.accounts.set("acct-1", {
      id: "acct-1",
      email: "creator@example.com",
      authUserId: AUTH_ID,
      handle: "creator.one",
      igUserId: "1784",
      disconnectedAt: null,
    });
    const calls: Call[] = [];
    setEmailFetchForTests(supabaseFetch(calls));
    const post = await handleEmailConfirm(
      form("/auth/email/confirm", { token_hash: "abcdef123456" }, `${EMAIL_PENDING_COOKIE}=creator%40example.com`),
    );
    assert.equal(post.status, 303);
    assert.equal(post.headers.get("location"), "http://localhost/insights");
    assert.equal(post.headers.getSetCookie().length, 1);
    assert.ok(sessionTokenFromSetCookie(post.headers.get("set-cookie")));
  });

  it("success without a kit (or a disconnected one) lands on Connect Instagram", async () => {
    accounts.accounts.set("acct-2", {
      id: "acct-2",
      email: "creator@example.com",
      authUserId: AUTH_ID,
      handle: "creator.one",
      igUserId: "1784",
      disconnectedAt: "2026-12-01T00:00:00.000Z",
    });
    setEmailFetchForTests(supabaseFetch([]));
    const post = await handleEmailConfirm(
      form("/auth/email/confirm", { token_hash: "abcdef123456" }, `${EMAIL_PENDING_COOKIE}=creator%40example.com`),
    );
    assert.equal(post.headers.get("location"), "http://localhost/signin");
  });
});

function graphFetch(): typeof fetch {
  return async (input) => {
    const url = String(input);
    if (url.startsWith(INSTAGRAM_CODE_EXCHANGE_URL)) return json({ access_token: "short", user_id: "1784" });
    if (url.startsWith(INSTAGRAM_LONG_LIVED_URL)) return json({ access_token: "long", expires_in: 5184000 });
    if (url.includes(`${GRAPH_HOST}/`) && url.includes("/me?")) {
      return json({
        user_id: "1784",
        username: "creator.one",
        name: "Creator",
        account_type: "BUSINESS",
        followers_count: 200,
        media_count: 0,
      });
    }
    return json({ data: [] });
  };
}

function legacyUser(): User {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    ig_user_id: "1784",
    handle: "creator.one",
    name: "Creator",
    avatar_r2_key: null,
    followers: 150,
    media_count: 0,
    token_encrypted: null,
    refresh_encrypted: null,
    token_expires_at: null,
    connected_at: "2026-09-18T00:00:00.000Z",
    disconnected_at: null,
    consent_index: false,
    ig_account_type: "BUSINESS",
    disclosure_version: 1,
  };
}

function oauthFinish(state: string, sessionToken: string) {
  return new Request(`http://localhost/auth/instagram?code=ok&state=${state}`, {
    headers: { cookie: `${SESSION_COOKIE}=${sessionToken}; ${OAUTH_STATE_COOKIE}=${state}` },
  });
}

describe("email sign-in abuse guards", () => {
  it("login CSRF: cross-site POSTs are refused; a token for another email never signs in", async () => {
    const calls: Call[] = [];
    setEmailFetchForTests(supabaseFetch(calls));
    const cross = new Request("http://localhost/auth/email/confirm", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://evil.example",
        "sec-fetch-site": "cross-site",
        cookie: `${EMAIL_PENDING_COOKIE}=creator%40example.com`,
      },
      body: "token_hash=abcdef123456",
    });
    assert.equal((await handleEmailConfirm(cross)).headers.get("location"), "http://localhost/signin?error=email_origin");
    const noHeaders = new Request("http://localhost/auth/email", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "email=a%40b.co",
    });
    assert.equal((await handleEmailStart(noHeaders)).headers.get("location"), "http://localhost/signin?error=email_origin");
    // Same-origin but no pending cookie (link opened elsewhere / planted token).
    const noPending = await handleEmailConfirm(form("/auth/email/confirm", { token_hash: "abcdef123456" }));
    assert.equal(noPending.headers.get("location"), "http://localhost/signin?error=email_device");
    // Pending cookie is the victim's; the token verifies as the attacker's email.
    const mismatch = await handleEmailConfirm(
      form("/auth/email/confirm", { token_hash: "abcdef123456" }, `${EMAIL_PENDING_COOKIE}=victim%40example.com`),
    );
    assert.equal(mismatch.headers.get("location"), "http://localhost/signin?error=email_device");
    assert.equal(mismatch.headers.get("set-cookie"), null);
    assert.equal(calls.length, 1, "only the mismatch reached Supabase");
  });

  it("rate limits code sends per email and verify attempts per email", async () => {
    setEmailFetchForTests(supabaseFetch([]));
    const send = () => handleEmailStart(form("/auth/email", { email: "spam@example.com" }));
    for (let i = 0; i < 5; i++) assert.equal((await send()).headers.get("location"), "http://localhost/signin?step=code");
    assert.equal((await send()).headers.get("location"), "http://localhost/signin?error=email_rate");

    setEmailFetchForTests(supabaseFetch([], false));
    const guess = () =>
      handleEmailVerify(form("/auth/email/verify", { code: "000000" }, `${EMAIL_PENDING_COOKIE}=victim%40example.com`));
    for (let i = 0; i < 8; i++) assert.equal((await guess()).headers.get("location"), "http://localhost/signin?error=email_code");
    // Too many tries is its own error (not the send limit's email_rate).
    assert.equal((await guess()).headers.get("location"), "http://localhost/signin?error=email_tries");
  });
});

describe("Delete account for an email-only account", () => {
  it("erases our row and the Supabase auth user; a cross-site POST deletes nothing", async () => {
    setSecretsForTests({ ...secrets(), SUPABASE_SERVICE_ROLE_KEY: "service" });
    const deleted: string[] = [];
    setEraseAuthFetchForTests(async (url, init) => {
      assert.equal((init?.headers as Record<string, string>).authorization, "Bearer service");
      deleted.push(`${init?.method} ${url}`);
      return new Response(null, { status: 200 });
    });
    try {
      const token = await signInByCode();
      const account = (await resolveAccountSession(token, "route"))!;
      const cross = await disconnectOwner(
        new Request("http://localhost/auth/disconnect", {
          method: "POST", body: new URLSearchParams({ confirm: "delete" }),
          headers: { cookie: `${SESSION_COOKIE}=${token}`, origin: "https://evil.example" },
        }),
      );
      assert.equal(cross.status, 303);
      assert.ok(accounts.accounts.has(account.userId), "cross-site delete refused");

      const response = await disconnectOwner(
        new Request("http://localhost/auth/disconnect", {
          method: "POST", body: new URLSearchParams({ confirm: "delete" }),
          headers: { cookie: `${SESSION_COOKIE}=${token}`, origin: "http://localhost" },
        }),
      );
      assert.equal(response.headers.get("location"), "http://localhost/signin?deleted=1");
      assert.deepEqual(deleted, [`DELETE ${SUPABASE}/auth/v1/admin/users/${AUTH_ID}`]);
      assert.equal(await resolveAccountSession(token, "route"), null);
    } finally {
      setEraseAuthFetchForTests(undefined);
    }
  });
});

describe("Instagram as a connection (state bound to the account)", () => {
  it("state is single use", async () => {
    assert.equal(await bindOAuthState("s1", "acct"), true);
    assert.equal(await consumeOAuthState("s1"), "acct");
    assert.equal(await consumeOAuthState("s1"), null);
  });

  it("connect lands on the signed-in account and writes a connections row", async () => {
    mock.method(globalThis, "fetch", graphFetch());
    const token = await signInByCode();
    const account = (await resolveAccountSession(token, "route"))!;
    await bindOAuthState("st-1", account.userId);
    const response = await finishLiveOAuth({
      request: oauthFinish("st-1", token),
      code: "ok",
      state: "st-1",
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(response.headers.get("location"), "http://localhost/insights");
    const snapshot = await readGraphSnapshotByHandle("creator.one", "route");
    assert.equal(snapshot?.user.id, account.userId, "kit row is the email account row");
    const connection = accounts.connections.get(`${account.userId}:instagram`);
    assert.equal(connection?.platformUserId, "1784");
    // The earlier email-only session now resolves to the kit too.
    assert.equal((await resolveSession(token, "route"))?.handle, "creator.one");
  });

  it("refuses connecting a second, different Instagram to the same account", async () => {
    mock.method(globalThis, "fetch", graphFetch());
    const token = await signInByCode();
    const account = (await resolveAccountSession(token, "route"))!;
    accounts.accounts.get(account.userId)!.igUserId = "other-ig";
    accounts.accounts.get(account.userId)!.handle = "alice";
    await bindOAuthState("st-3", account.userId);
    const response = await finishLiveOAuth({
      request: oauthFinish("st-3", token),
      code: "ok",
      state: "st-3",
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(response.headers.get("location"), "http://localhost/settings?error=oauth_account_connected&handle=creator.one");
    assert.equal(await readGraphSnapshotByHandle("creator.one", "route"), null);
  });

  it("refuses a state bound to another account, or a missing state", async () => {
    mock.method(globalThis, "fetch", graphFetch());
    const token = await signInByCode();
    await bindOAuthState("st-other", "someone-else");
    const wrong = await finishLiveOAuth({
      request: oauthFinish("st-other", token),
      code: "ok",
      state: "st-other",
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(wrong.headers.get("location"), "http://localhost/signin?error=oauth_state");
    assert.equal(wrong.headers.get("set-cookie"), null, "email session kept");
    const missing = await finishLiveOAuth({
      request: oauthFinish("", token),
      code: "ok",
      state: null,
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(missing.headers.get("location"), "http://localhost/signin?error=oauth_state");
    assert.equal(await readGraphSnapshotByHandle("creator.one", "route"), null);
  });

  it("legacy Instagram-login session can still Reconnect its own Instagram in email mode", async () => {
    mock.method(globalThis, "fetch", graphFetch());
    const legacy = legacyUser();
    await writeGraphSnapshot(
      { user: legacy, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: "" },
      "route",
    );
    const token = await mintSessionToken(legacy.handle, legacy.id);
    assert.equal(await resolveAccountSession(token, "route"), null, "no email yet");
    await bindOAuthState("st-legacy", `${LEGACY_STATE_PREFIX}${legacy.id}`);
    const ok = await finishLiveOAuth({
      request: oauthFinish("st-legacy", token),
      code: "ok",
      state: "st-legacy",
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(ok.headers.get("location"), "http://localhost/insights");
    assert.equal((await readGraphSnapshotByHandle("creator.one", "route"))?.user.id, legacy.id);

    // A legacy state cannot be used by another session.
    await bindOAuthState("st-legacy-2", `${LEGACY_STATE_PREFIX}someone-else`);
    const bad = await finishLiveOAuth({
      request: oauthFinish("st-legacy-2", token),
      code: "ok",
      state: "st-legacy-2",
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(bad.headers.get("location"), "http://localhost/signin?error=oauth_state");
  });

  it("adopts a pre-M1 Instagram-login row (no email) so the kit URL stays", async () => {
    mock.method(globalThis, "fetch", graphFetch());
    const legacy: User = {
      ...legacyUser(),
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      ig_user_id: "1784",
      handle: "creator.one",
      name: "Creator",
      avatar_r2_key: null,
      followers: 150,
      media_count: 0,
      token_encrypted: null,
      refresh_encrypted: null,
      token_expires_at: null,
      connected_at: "2026-09-18T00:00:00.000Z",
      disconnected_at: null,
      consent_index: false,
      ig_account_type: "BUSINESS",
      disclosure_version: 1,
    };
    await writeGraphSnapshot(
      { user: legacy, media: [], reach_series: [], audience: EMPTY_AUDIENCE, polled_at: "" },
      "route",
    );
    const token = await signInByCode();
    const fresh = (await resolveAccountSession(token, "route"))!;
    await bindOAuthState("st-2", fresh.userId);
    const response = await finishLiveOAuth({
      request: oauthFinish("st-2", token),
      code: "ok",
      state: "st-2",
      secrets: secrets(),
      bindToAccount: true,
    });
    assert.equal(response.headers.get("location"), "http://localhost/insights");
    assert.equal((await readGraphSnapshotByHandle("creator.one", "route"))?.user.id, legacy.id);
    assert.equal(accounts.accounts.get(legacy.id)?.email, "creator@example.com");
    assert.equal(accounts.accounts.has(fresh.userId), false);
  });
});

describe("in-place code step: JSON replies (Accept: application/json)", () => {
  function jsonForm(path: string, fields: Record<string, string>, cookie?: string) {
    const request = form(path, fields, cookie);
    request.headers.set("accept", "application/json");
    return request;
  }

  it("send → { ok, email } + the pending cookie, no redirect", async () => {
    setEmailFetchForTests(supabaseFetch([]));
    const response = await handleEmailStart(jsonForm("/auth/email", { email: " Creator@Example.com " }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("location"), null);
    assert.deepEqual(await response.json(), { ok: true, email: "creator@example.com" });
    assert.match(response.headers.get("set-cookie") ?? "", new RegExp(`^${EMAIL_PENDING_COOKIE}=creator%40example\\.com;.*HttpOnly`));
  });

  it("the 6th send in the hour → email_rate with the server's reset time (end of the window)", async () => {
    setEmailFetchForTests(supabaseFetch([]));
    const send = () => handleEmailStart(jsonForm("/auth/email", { email: "limit@example.com" }));
    for (let i = 0; i < 5; i++) assert.equal((await (await send()).json()).ok, true);
    const before = Date.now();
    const body = await (await send()).json();
    assert.equal(body.ok, false);
    assert.equal(body.error, "email_rate");
    const reset = new Date(body.resetAt).getTime();
    assert.equal(reset % (60 * 60 * 1000), 0, "on the hour window boundary");
    assert.ok(reset > before && reset <= before + 60 * 60 * 1000);
  });

  it("Supabase's own 429 → email_rate with resetAt null (\"in about an hour\")", async () => {
    setEmailFetchForTests(async () => new Response("{}", { status: 429 }));
    const body = await (await handleEmailStart(jsonForm("/auth/email", { email: "a@example.com" }))).json();
    assert.deepEqual(body, { ok: false, error: "email_rate", resetAt: null });
  });

  it("verify: wrong code → email_code; no pending email → email_expired; success → redirect + session cookie", async () => {
    setEmailFetchForTests(supabaseFetch([], false));
    const pending = `${EMAIL_PENDING_COOKIE}=creator%40example.com`;
    const wrong = await handleEmailVerify(jsonForm("/auth/email/verify", { code: "000000" }, pending));
    assert.deepEqual(await wrong.json(), { ok: false, error: "email_code" });
    assert.equal(wrong.headers.get("set-cookie"), null);

    const expired = await handleEmailVerify(jsonForm("/auth/email/verify", { code: "123456" }));
    assert.deepEqual(await expired.json(), { ok: false, error: "email_expired" });

    setEmailFetchForTests(supabaseFetch([]));
    const ok = await handleEmailVerify(jsonForm("/auth/email/verify", { code: "12345678" }, pending));
    assert.deepEqual(await ok.json(), { ok: true, redirect: "/signin" });
    assert.equal(ok.headers.getSetCookie().length, 1);
    assert.match(ok.headers.getSetCookie()[0]!, new RegExp(`^${SESSION_COOKIE}=`));
  });

  it("verify: the 9th try in the window → email_tries with the window's end, not email_rate", async () => {
    setEmailFetchForTests(supabaseFetch([], false));
    const pending = `${EMAIL_PENDING_COOKIE}=tries%40example.com`;
    const guess = () => handleEmailVerify(jsonForm("/auth/email/verify", { code: "000000" }, pending));
    for (let i = 0; i < 8; i++) assert.equal((await (await guess()).json()).error, "email_code");
    const before = Date.now();
    const body = await (await guess()).json();
    assert.equal(body.error, "email_tries");
    const reset = new Date(body.resetAt).getTime();
    assert.equal(reset % (15 * 60 * 1000), 0, "on the 15-minute window boundary");
    assert.ok(reset > before && reset <= before + 15 * 60 * 1000);
    // The send limit still answers email_rate for the same address's sends.
    assert.equal(landingErrorCopy("email_tries"), EMAIL_TRIES_FAIL);
    assert.equal(landingErrorCopy("email_rate"), EMAIL_RATE_FAIL);
  });

  it("without Accept: application/json the same routes still 303 (the no-JS forms)", async () => {
    setEmailFetchForTests(supabaseFetch([], false));
    const verify = await handleEmailVerify(form("/auth/email/verify", { code: "000000" }));
    assert.equal(verify.status, 303);
    assert.equal(verify.headers.get("location"), "http://localhost/signin?error=email_code");
  });
});
