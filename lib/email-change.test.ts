import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createMemoryAccountStore, setAccountStoreForTests, type Account } from "./account-store";
import { emailChangeErrorCopy, CHANGE_EMAIL_TAKEN } from "./copy";
import { setEraseAuthFetchForTests } from "./creator-erase";
import {
  EMAIL_CHANGE_MAX_ATTEMPTS,
  handleEmailChangeStart,
  handleEmailChangeVerify,
  pendingEmailChangeKey,
  setEmailChangeFetchForTests,
  setEmailChangeNowForTests,
  type EmailChangeReply,
} from "./email-change";
import { changeSendOutcome, changeVerifyOutcome } from "./email-change-step";
import { EMAIL_PENDING_COOKIE, handleEmailStart, handleEmailVerify, setEmailFetchForTests, setQaSendPauseForTests } from "./email-signin";
import { emptySecrets, setSecretsForTests } from "./env";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import type { HiddenKitNamespace } from "./hidden-kit-kv";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import { qaAuthUserId } from "./qa-login";
import { disconnectOwner, resolveAccountSession, SESSION_COOKIE } from "./session";
import { readServerSession } from "./session-store";
import { mintSessionToken, sessionTokenFromSetCookie } from "./session-test-helpers";
import { createMemorySqlStore, resetSqlStoreForTests, setSqlStoreForTests } from "./sql-store";

const SUPABASE = "https://proj.supabase.co";
const AUTH_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OLD = "old@example.com";
const NEW = "new@example.com";
const QA_EMAIL = "qa@example.com";
const QA_CODE = "481926";

function secrets(extra: Record<string, string> = {}) {
  return {
    ...emptySecrets(),
    IG_APP_ID: "id",
    IG_APP_SECRET: "secret",
    SUPABASE_URL: SUPABASE,
    SUPABASE_ANON_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "service",
    ...extra,
  };
}

/**
 * Supabase Auth, as far as this feature touches it: users by id, a pending email change on the user
 * (`email_change` + its token), admin get / generate_link, verify (magiclink, email_change, sign-in
 * email OTP), PUT /user, logout, and the sign-in `/otp` (which creates a user for an unknown address).
 */
function fakeSupabase(opts: { secureEmailChange?: boolean } = {}) {
  const users = new Map<string, { email: string; pending: { email: string; token: string } | null }>();
  const links = new Map<string, string>();
  const calls: { method: string; path: string; body: Record<string, unknown>; auth?: string; apikey?: string }[] = [];
  let nextCode = 100000;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const byEmail = (email: string) => [...users.entries()].find(([, u]) => u.email === email);
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const path = url.replace(`${SUPABASE}/auth/v1/`, "");
    const h = (init?.headers ?? {}) as Record<string, string>;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const method = init?.method ?? "GET";
    calls.push({ method, path, body, auth: h.authorization, apikey: h.apikey });
    if (path.startsWith("admin/")) assert.equal(h.authorization, "Bearer service", "admin calls use the service key");
    if (method === "GET" && path.startsWith("admin/users/")) {
      const id = decodeURIComponent(path.slice("admin/users/".length));
      const user = users.get(id);
      return user ? json({ id, email: user.email }) : json({ error_code: "user_not_found" }, 404);
    }
    if (path === "admin/generate_link") {
      const found = byEmail(String(body.email));
      if (!found) return json({ error_code: "user_not_found" }, 404);
      const hash = `hash${links.size}abcdefgh`;
      links.set(hash, found[0]);
      return json({ hashed_token: hash, verification_type: "magiclink" });
    }
    if (path === "verify") {
      if (body.type === "magiclink") {
        const id = links.get(String(body.token_hash));
        if (!id) return json({ error_code: "otp_expired" }, 403);
        links.delete(String(body.token_hash));
        return json({ access_token: `at:${id}`, user: { id, email: users.get(id)!.email } });
      }
      if (body.type === "email_change") {
        const found = [...users.entries()].find(
          ([, u]) => u.pending?.email === body.email && u.pending?.token === body.token,
        );
        if (!found) return json({ error_code: "otp_expired" }, 403);
        if (opts.secureEmailChange) return json({ msg: "Confirmation link accepted. Please proceed to confirm link sent to the other email" });
        const [id, user] = found;
        user.email = user.pending!.email;
        user.pending = null;
        return json({ access_token: `at:${id}`, user: { id, email: user.email } });
      }
      if (body.type === "email") {
        if (body.token !== "123456") return json({ error_code: "otp_expired" }, 403);
        const found = byEmail(String(body.email));
        if (!found) return json({ error_code: "otp_expired" }, 403);
        return json({ access_token: "x", user: { id: found[0], email: found[1].email } });
      }
    }
    if (path.startsWith("otp")) {
      // Sign-in with create_user: an unknown address gets a new Auth user here.
      if (!byEmail(String(body.email))) users.set(crypto.randomUUID(), { email: String(body.email), pending: null });
      return json({});
    }
    if (method === "PUT" && path === "user") {
      const id = String(h.authorization).replace("Bearer at:", "");
      const user = users.get(id);
      if (!user) return json({ error_code: "bad_jwt" }, 401);
      const clash = byEmail(String(body.email));
      if (clash && clash[0] !== id) return json({ error_code: "email_exists" }, 422);
      user.pending = { email: String(body.email), token: String(nextCode++) };
      return json({ id, email: user.email, new_email: body.email });
    }
    if (path.startsWith("logout")) return new Response(null, { status: 204 });
    return json({}, 404);
  };
  return { users, calls, fetchImpl, codeFor: (id: string) => users.get(id)?.pending?.token ?? null };
}

function post(path: string, fields: Record<string, string>, token?: string | null, extra: Record<string, string> = {}) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
      origin: "http://localhost",
      "sec-fetch-site": "same-origin",
      ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
      ...extra,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

async function body(response: Response): Promise<EmailChangeReply> {
  return (await response.json()) as EmailChangeReply;
}

const start = (email: string, token: string | null, extra?: Record<string, string>) =>
  handleEmailChangeStart(post("/auth/email/change", { email }, token, extra)).then(body);
const confirm = (code: string, token: string | null, fields: Record<string, string> = {}) =>
  handleEmailChangeVerify(post("/auth/email/change/verify", { code, ...fields }, token)).then(body);

let accounts: ReturnType<typeof createMemoryAccountStore>;
let kv: HiddenKitNamespace;
let supabase: ReturnType<typeof fakeSupabase>;
let account: Account;
let clock: Date;

function addAccount(id: string, email: string | null, authUserId: string | null): Account {
  const row: Account = { id, email, authUserId, handle: null, igUserId: null, disconnectedAt: null };
  accounts.accounts.set(id, row);
  return row;
}

beforeEach(() => {
  setSecretsForTests(secrets());
  kv = createMemoryHiddenKit();
  setHiddenKitNamespaceForTests(kv);
  accounts = createMemoryAccountStore();
  setAccountStoreForTests(accounts);
  setSqlStoreForTests(createMemorySqlStore());
  setHasHyperdriveForTests(true);
  supabase = fakeSupabase();
  supabase.users.set(AUTH_ID, { email: OLD, pending: null });
  setEmailChangeFetchForTests(supabase.fetchImpl);
  setEmailFetchForTests(supabase.fetchImpl);
  setQaSendPauseForTests(async () => {});
  clock = new Date("2026-12-18T10:00:00Z");
  setEmailChangeNowForTests(() => clock);
  account = addAccount("acct-1", OLD, AUTH_ID);
  mock.method(console, "warn", () => {});
  mock.method(console, "info", () => {});
});

afterEach(() => {
  setSecretsForTests(undefined);
  setHiddenKitNamespaceForTests(undefined);
  setAccountStoreForTests(undefined);
  setEmailChangeFetchForTests(undefined);
  setEmailFetchForTests(undefined);
  setEmailChangeNowForTests(undefined);
  setQaSendPauseForTests(undefined);
  resetSqlStoreForTests();
  resetHyperdriveForTests();
  mock.restoreAll();
});

describe("Change email: the switch", () => {
  it("code to the new address → same Auth user and same users row sign in with it; this session stays, others end", async () => {
    const mine = await mintSessionToken("", account.id);
    const other = await mintSessionToken("", account.id);
    assert.deepEqual(await start(" New@Example.com ", mine), { ok: true, email: NEW });
    // Pending lives on the existing Auth user; no Auth user exists for the new address yet.
    assert.equal(supabase.users.size, 1);
    assert.equal(supabase.users.get(AUTH_ID)!.email, OLD, "nothing changes before the code");
    assert.equal(account.email, OLD);
    const put = supabase.calls.find((c) => c.method === "PUT")!;
    assert.deepEqual(put.body, { email: NEW });
    assert.equal(put.auth, `Bearer at:${AUTH_ID}`);
    assert.ok(supabase.calls.some((c) => c.path.startsWith("logout")), "the minted Supabase session is ended");

    const code = supabase.codeFor(AUTH_ID)!;
    assert.deepEqual(await confirm(code, mine), { ok: true, email: NEW });
    assert.equal(supabase.users.size, 1, "still one Auth user");
    assert.equal(supabase.users.get(AUTH_ID)!.email, NEW, "same Auth id, new email");
    assert.equal(accounts.accounts.get("acct-1")!.email, NEW);
    assert.ok(await readServerSession(mine, "route"), "current session kept");
    assert.equal(await readServerSession(other, "route"), null, "other sessions ended");
    assert.equal(await kv.get(pendingEmailChangeKey(account.id)), null, "pending cleared");
    const verifyCall = supabase.calls.find((c) => c.path === "verify" && c.body.type === "email_change")!;
    assert.deepEqual(verifyCall.body, { type: "email_change", email: NEW, token: code });
  });

  it("a code never entered leaves no Auth user for the new address and changes nothing", async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    clock = new Date(clock.getTime() + 11 * 60 * 1000);
    assert.equal(supabase.users.size, 1);
    assert.equal([...supabase.users.values()].some((u) => u.email === NEW), false);
    assert.equal(account.email, OLD);
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, mine), { ok: false, error: "email_expired" });
  });

  it("after the switch the new address signs in to the same account; the old one starts a new empty account", async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    await confirm(supabase.codeFor(AUTH_ID)!, mine);

    const signIn = async (email: string) => {
      const sent = await handleEmailStart(post("/auth/email", { email }, null));
      const pending = sent.headers.get("set-cookie")!.split(";")[0]!;
      assert.match(pending, new RegExp(`^${EMAIL_PENDING_COOKIE}=`));
      const verified = await handleEmailVerify(
        new Request("http://localhost/auth/email/verify", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", origin: "http://localhost", cookie: pending },
          body: new URLSearchParams({ code: "123456" }).toString(),
        }),
      );
      const token = sessionTokenFromSetCookie(verified.headers.get("set-cookie"));
      return token ? (await resolveAccountSession(token, "route"))?.userId ?? null : null;
    };
    assert.equal(await signIn(NEW), "acct-1");
    const fresh = await signIn(OLD);
    assert.ok(fresh && fresh !== "acct-1", "old address → a different, new account");
    assert.equal(accounts.accounts.get(fresh!)!.handle, null);
    assert.equal(supabase.users.size, 2, "Supabase made a new Auth user for the old address, as for any unknown one");
  });
});

describe("Change email: refusals", () => {
  it("invalid address → field error; same address (any case) → change_same; nothing sent", async () => {
    const mine = await mintSessionToken("", account.id);
    assert.deepEqual(await start("not-an-email", mine), { ok: false, error: "email_invalid" });
    assert.deepEqual(await start(" OLD@example.com", mine), { ok: false, error: "change_same" });
    assert.equal(supabase.calls.length, 0);
  });

  it("taken by another Pitchkit account (users row) → change_taken before any code, nothing changes", async () => {
    addAccount("acct-2", "taken@example.com", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    addAccount("legacy", "legacy@example.com", null);
    const mine = await mintSessionToken("", account.id);
    assert.deepEqual(await start("Taken@example.com", mine), { ok: false, error: "change_taken" });
    assert.deepEqual(await start("legacy@example.com", mine), { ok: false, error: "change_taken" });
    assert.equal(supabase.calls.some((c) => c.method === "PUT"), false);
    assert.equal(emailChangeErrorCopy("change_taken"), CHANGE_EMAIL_TAKEN);
    assert.equal(CHANGE_EMAIL_TAKEN, "That email already has a Pitchkit account.");
  });

  it("taken by another Supabase Auth user with no Pitchkit row → change_taken, nothing pending", async () => {
    supabase.users.set("cccccccc-cccc-4ccc-8ccc-cccccccccccc", { email: "authonly@example.com", pending: null });
    const mine = await mintSessionToken("", account.id);
    assert.deepEqual(await start("authonly@example.com", mine), { ok: false, error: "change_taken" });
    assert.equal(supabase.users.get(AUTH_ID)!.pending, null);
    assert.equal(await kv.get(pendingEmailChangeKey(account.id)), null);
  });

  it("only the signed-in owner, same-origin; off without the service key; legacy Instagram-only rows refused", async () => {
    const mine = await mintSessionToken("", account.id);
    assert.deepEqual(await start(NEW, mine, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }), {
      ok: false,
      error: "change_origin",
    });
    assert.deepEqual(await start(NEW, null), { ok: false, error: "change_signed_out" });
    assert.deepEqual(await start(NEW, "A".repeat(43)), { ok: false, error: "change_signed_out" });
    addAccount("legacy", null, null);
    assert.deepEqual(await start(NEW, await mintSessionToken("creator.one", "legacy")), { ok: false, error: "change_signed_out" });
    setSecretsForTests({ ...secrets(), SUPABASE_SERVICE_ROLE_KEY: "" });
    assert.deepEqual(await start(NEW, mine), { ok: false, error: "change_off" });
    assert.equal(supabase.calls.length, 0);
  });
});

describe("Change email: the code", () => {
  it("wrong code → email_code, then the right one still works", async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    assert.deepEqual(await confirm("000000", mine), { ok: false, error: "email_code" });
    assert.deepEqual(await confirm("12", mine), { ok: false, error: "email_code" });
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, mine), { ok: true, email: NEW });
  });

  it("expires after 10 minutes", async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    clock = new Date(clock.getTime() + 10 * 60 * 1000 + 1);
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, mine), { ok: false, error: "email_expired" });
    assert.equal(account.email, OLD);
  });

  it(`${EMAIL_CHANGE_MAX_ATTEMPTS} wrong codes → change_tries and the pending change is gone (even the right code then fails)`, async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    for (let i = 1; i < EMAIL_CHANGE_MAX_ATTEMPTS; i++) {
      assert.deepEqual(await confirm("000000", mine), { ok: false, error: "email_code" });
    }
    assert.deepEqual(await confirm("000000", mine), { ok: false, error: "change_tries" });
    assert.equal(await kv.get(pendingEmailChangeKey(account.id)), null);
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, mine), { ok: false, error: "email_expired" });
    assert.equal(account.email, OLD);
  });

  it("a new request replaces the old code and address", async () => {
    const mine = await mintSessionToken("", account.id);
    await start("first@example.com", mine);
    const firstCode = supabase.codeFor(AUTH_ID)!;
    await start(NEW, mine);
    const secondCode = supabase.codeFor(AUTH_ID)!;
    assert.notEqual(firstCode, secondCode);
    assert.deepEqual(await confirm(firstCode, mine), { ok: false, error: "email_code" });
    assert.deepEqual(await confirm(secondCode, mine), { ok: true, email: NEW });
    assert.equal(account.email, NEW);
  });

  it("bound to the session that asked: another session of the same account can't use it", async () => {
    const mine = await mintSessionToken("", account.id);
    const other = await mintSessionToken("", account.id);
    await start(NEW, mine);
    const code = supabase.codeFor(AUTH_ID)!;
    assert.deepEqual(await confirm(code, other), { ok: false, error: "email_expired" });
    assert.equal(supabase.calls.some((c) => c.body.type === "email_change"), false, "never reached Supabase");
    assert.deepEqual(await confirm(code, mine), { ok: true, email: NEW });
  });

  it("bound to the address it was sent for: an address in the verify request is ignored", async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    const code = supabase.codeFor(AUTH_ID)!;
    assert.deepEqual(await confirm(code, mine, { email: "attacker@example.com" }), { ok: true, email: NEW });
    const verify = supabase.calls.find((c) => c.body.type === "email_change")!;
    assert.equal(verify.body.email, NEW);
    assert.equal(account.email, NEW);
  });

  it("another account's session can't confirm this account's change", async () => {
    addAccount("acct-2", "two@example.com", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    const theirs = await mintSessionToken("", "acct-2");
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, theirs), { ok: false, error: "email_expired" });
    assert.equal(account.email, OLD);
  });

  it("Supabase's Secure email change on (wants the old address's code too) → email_verify, nothing counted or changed", async () => {
    supabase = fakeSupabase({ secureEmailChange: true });
    supabase.users.set(AUTH_ID, { email: OLD, pending: null });
    setEmailChangeFetchForTests(supabase.fetchImpl);
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, mine), { ok: false, error: "email_verify" });
    assert.equal(account.email, OLD);
    const pending = JSON.parse((await kv.get(pendingEmailChangeKey(account.id)))!);
    assert.equal(pending.attempts, 0);
  });
});

describe("Change email: half-done write", () => {
  it("users.email write fails → still ok; the new address signs in to the same account and heals users.email; never unreachable", async () => {
    const setEmail = mock.method(accounts, "setEmail", async () => null);
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    assert.deepEqual(await confirm(supabase.codeFor(AUTH_ID)!, mine), { ok: true, email: NEW });
    assert.equal(setEmail.mock.callCount(), 2, "tried twice");
    assert.equal(supabase.users.get(AUTH_ID)!.email, NEW);
    assert.equal(account.email, OLD, "our row lags");
    assert.ok(await readServerSession(mine, "route"), "still signed in");

    // Old address: Supabase gives it a new Auth user; its new row would collide with the stale email → refused.
    const oldSent = await handleEmailStart(post("/auth/email", { email: OLD }, null));
    const oldPending = oldSent.headers.get("set-cookie")!.split(";")[0]!;
    const oldTry = await handleEmailVerify(post("/auth/email/verify", { code: "123456" }, null, { cookie: oldPending }));
    assert.deepEqual(await oldTry.json(), { ok: false, error: "email_account" });

    // New address: matched on auth_user_id → same account, and the sign-in heals users.email.
    setEmail.mock.restore();
    const sent = await handleEmailStart(post("/auth/email", { email: NEW }, null));
    const pending = sent.headers.get("set-cookie")!.split(";")[0]!;
    const verified = await handleEmailVerify(post("/auth/email/verify", { code: "123456" }, null, { cookie: pending }));
    const token = sessionTokenFromSetCookie(verified.headers.get("set-cookie"));
    assert.equal((await resolveAccountSession(token, "route"))?.userId, "acct-1");
    assert.equal(accounts.accounts.get("acct-1")!.email, NEW, "healed");
  });
});

describe("Change email: QA test login", () => {
  beforeEach(() => {
    setSecretsForTests(secrets({ QA_LOGIN_EMAIL: QA_EMAIL, QA_LOGIN_CODE: QA_CODE }));
  });

  it("the QA address can never be the new address", async () => {
    const mine = await mintSessionToken("", account.id);
    assert.deepEqual(await start(" QA@example.com ", mine), { ok: false, error: "change_taken" });
    assert.equal(supabase.calls.length, 0);
  });

  it("the QA account can't change its email (by address or by its derived Auth id)", async () => {
    const qa = addAccount("qa-acct", QA_EMAIL, await qaAuthUserId(QA_EMAIL));
    assert.deepEqual(await start(NEW, await mintSessionToken("", qa.id)), { ok: false, error: "change_qa" });
    qa.email = "renamed@example.com";
    assert.deepEqual(await start(NEW, await mintSessionToken("", qa.id)), { ok: false, error: "change_qa" });
    assert.equal(supabase.calls.length, 0);
  });
});

describe("Change email: rate limits", () => {
  it("5 sends per account per hour, with the reset time", async () => {
    const mine = await mintSessionToken("", account.id);
    for (let i = 0; i < 5; i++) assert.equal((await start(`n${i}@example.com`, mine)).ok, true);
    const sixth = await start("n9@example.com", mine);
    assert.equal(sixth.ok, false);
    assert.equal(!sixth.ok && sixth.error, "email_rate");
    assert.ok(!sixth.ok && sixth.resetAt);
  });

  it("5 sends per target address per hour, across accounts (shared with sign-in)", async () => {
    for (let i = 0; i < 5; i++) {
      await handleEmailStart(post("/auth/email", { email: NEW }, null));
    }
    // Five sign-in sends to NEW made Supabase users for it; free the address so only the limit can refuse.
    for (const [id, u] of supabase.users) if (u.email === NEW) supabase.users.delete(id);
    const mine = await mintSessionToken("", account.id);
    const reply = await start(NEW, mine);
    assert.equal(!reply.ok && reply.error, "email_rate");
  });

  it("counted before the taken check, so probing addresses runs into the limit", async () => {
    addAccount("acct-2", "taken@example.com", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    const mine = await mintSessionToken("", account.id);
    for (let i = 0; i < 5; i++) assert.equal((await start("taken@example.com", mine)).ok, false);
    const reply = await start("other@example.com", mine);
    assert.equal(!reply.ok && reply.error, "email_rate");
  });

  it("code tries: 8 per account per 15 minutes across fresh codes", async () => {
    const mine = await mintSessionToken("", account.id);
    const errors: string[] = [];
    for (let round = 0; round < 3; round++) {
      await start(`r${round}@example.com`, mine);
      for (let i = 0; i < 3; i++) {
        const reply = await confirm("000000", mine);
        if (!reply.ok) errors.push(reply.error);
      }
    }
    assert.deepEqual(errors.slice(0, 8), Array(8).fill("email_code"));
    assert.equal(errors[8], "email_rate");
  });
});

describe("Change email: Delete account and Meta paths still find the account (they key on ids)", () => {
  it("Delete account after a change erases the row and deletes the same Supabase Auth user", async () => {
    const mine = await mintSessionToken("", account.id);
    await start(NEW, mine);
    await confirm(supabase.codeFor(AUTH_ID)!, mine);
    await start("later@example.com", mine);
    assert.ok(await kv.get(pendingEmailChangeKey(account.id)), "a second change is pending");
    const deleted: string[] = [];
    setEraseAuthFetchForTests(async (url, init) => {
      deleted.push(`${init?.method} ${url}`);
      return new Response(null, { status: 200 });
    });
    try {
      const response = await disconnectOwner(
        new Request("http://localhost/auth/disconnect", {
          method: "POST",
          body: new URLSearchParams({ confirm: "delete" }),
          headers: { cookie: `${SESSION_COOKIE}=${mine}`, origin: "http://localhost" },
        }),
      );
      assert.equal(response.headers.get("location"), "http://localhost/signin?deleted=1");
      assert.deepEqual(deleted, [`DELETE ${SUPABASE}/auth/v1/admin/users/${AUTH_ID}`]);
      assert.equal(await resolveAccountSession(mine, "route"), null);
      assert.equal(await kv.get(pendingEmailChangeKey(account.id)), null, "pending change erased");
    } finally {
      setEraseAuthFetchForTests(undefined);
    }
  });

  it("erase, Meta deletion and deauthorize never look an account up by email (read check)", () => {
    for (const file of ["creator-erase.ts", "meta-deletion.ts", "meta-deauthorize.ts"]) {
      const text = readFileSync(join(import.meta.dirname, file), "utf8");
      assert.equal(/findByEmail|lower\(email\)/.test(text), false, file);
    }
  });
});

describe("Change email dialog rules (email-change-step)", () => {
  it("maps replies to dialog states; a lost request is the network error", () => {
    assert.deepEqual(changeSendOutcome({ ok: true, email: NEW }), { kind: "sent", email: NEW });
    assert.deepEqual(changeSendOutcome(null), { kind: "error", error: null });
    assert.deepEqual(changeSendOutcome({ ok: false, error: "email_rate", resetAt: null }), { kind: "limit", resetAt: null });
    assert.deepEqual(changeSendOutcome({ ok: false, error: "change_taken" }), { kind: "error", error: "change_taken" });
    assert.deepEqual(changeVerifyOutcome({ ok: true, email: NEW }), { kind: "changed", email: NEW });
    assert.deepEqual(changeVerifyOutcome({ ok: false, error: "email_code" }), { kind: "wrong" });
    assert.deepEqual(changeVerifyOutcome({ ok: false, error: "email_expired" }), { kind: "expired" });
    assert.deepEqual(changeVerifyOutcome({ ok: false, error: "change_tries" }), { kind: "tries" });
    assert.deepEqual(changeVerifyOutcome(null), { kind: "error", error: null });
    assert.match(emailChangeErrorCopy(null), /connection/);
  });
});
