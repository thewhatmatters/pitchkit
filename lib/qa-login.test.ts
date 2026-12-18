import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createMemoryAccountStore, setAccountStoreForTests } from "./account-store";
import {
  EMAIL_PENDING_COOKIE,
  handleEmailStart,
  handleEmailVerify,
  setEmailFetchForTests,
  setQaSendPauseForTests,
} from "./email-signin";
import { emptySecrets, secretsFromRecord, setSecretsForTests } from "./env";
import { createMemoryHiddenKit, setHiddenKitNamespaceForTests } from "./hidden-kit";
import { resetHyperdriveForTests, setHasHyperdriveForTests } from "./hyperdrive";
import { isQaEmail, isWeakQaCode, qaAuthUserId, qaLogin, verifyQaCode } from "./qa-login";
import { SEND_PER_EMAIL, VERIFY_PER_EMAIL } from "./rate-limit";
import { resolveAccountSession, resolveSession } from "./session";
import { sessionTokenFromSetCookie } from "./session-test-helpers";
import { createMemorySqlStore, resetSqlStoreForTests, setSqlStoreForTests } from "./sql-store";

// Fake values only. The real address and code live in Workers secrets.
const QA_EMAIL = "qa-fake@example.test";
const QA_CODE = "482915";
const SUPABASE = "https://proj.supabase.co";

type Call = { url: string; body: Record<string, unknown> };

function secrets(qa: { email?: string | null; code?: string | null } = {}) {
  return {
    ...emptySecrets(),
    SUPABASE_URL: SUPABASE,
    SUPABASE_ANON_KEY: "anon",
    QA_LOGIN_EMAIL: qa.email === undefined ? QA_EMAIL : qa.email,
    QA_LOGIN_CODE: qa.code === undefined ? QA_CODE : qa.code,
  };
}

/** Records every Supabase call; verify always refuses (no real code exists in these tests). */
function supabase(calls: Call[]) {
  return async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    if (url.includes("/auth/v1/otp")) return new Response("{}", { status: 200 });
    return new Response(JSON.stringify({ error_code: "otp_expired" }), { status: 403 });
  };
}

function form(path: string, fields: Record<string, string>, cookie?: string, json = false) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: "http://localhost",
      "sec-fetch-site": "same-origin",
      "cf-connecting-ip": "203.0.113.9",
      ...(json ? { accept: "application/json" } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: new URLSearchParams(fields).toString(),
  });
}

const pendingFor = (email: string) => `${EMAIL_PENDING_COOKIE}=${encodeURIComponent(email)}`;
const verify = (email: string, code: string) => handleEmailVerify(form("/auth/email/verify", { code }, pendingFor(email)));

let calls: Call[];
let accounts: ReturnType<typeof createMemoryAccountStore>;

beforeEach(() => {
  calls = [];
  setSecretsForTests(secrets());
  setHiddenKitNamespaceForTests(createMemoryHiddenKit());
  accounts = createMemoryAccountStore();
  setAccountStoreForTests(accounts);
  setSqlStoreForTests(createMemorySqlStore());
  setHasHyperdriveForTests(true);
  setEmailFetchForTests(supabase(calls));
  setQaSendPauseForTests(async () => {});
});

afterEach(() => {
  setSecretsForTests(undefined);
  setHiddenKitNamespaceForTests(undefined);
  setAccountStoreForTests(undefined);
  setEmailFetchForTests(undefined);
  setQaSendPauseForTests(undefined);
  resetSqlStoreForTests();
  resetHyperdriveForTests();
});

describe("QA login: off unless both secrets are set and the code is strong", () => {
  it("reads both names from the Worker env (blank = unset)", () => {
    const on = secretsFromRecord({ QA_LOGIN_EMAIL: ` ${QA_EMAIL} `, QA_LOGIN_CODE: QA_CODE });
    assert.deepEqual(qaLogin(on), { email: QA_EMAIL, code: QA_CODE });
    assert.equal(qaLogin(secretsFromRecord({ QA_LOGIN_EMAIL: "  ", QA_LOGIN_CODE: QA_CODE })), null);
    assert.equal(qaLogin(secretsFromRecord({})), null);
  });

  it("missing, empty, malformed or weak values turn it off", () => {
    for (const [email, code] of [
      [null, QA_CODE],
      [QA_EMAIL, null],
      ["", QA_CODE],
      [QA_EMAIL, ""],
      ["not-an-email", QA_CODE],
      [QA_EMAIL, "48291"],
      [QA_EMAIL, "4829150"],
      [QA_EMAIL, "48291a"],
      [QA_EMAIL, "482 915"],
      [QA_EMAIL, "000000"],
      [QA_EMAIL, "777777"],
      [QA_EMAIL, "123456"],
      [QA_EMAIL, "654321"],
      [QA_EMAIL, "012345"],
      [QA_EMAIL, "987654"],
    ] as const) {
      assert.equal(qaLogin({ QA_LOGIN_EMAIL: email, QA_LOGIN_CODE: code }), null, `${email} / ${code}`);
    }
    assert.equal(isWeakQaCode(QA_CODE), false);
  });

  for (const [label, qa] of [
    ["unset", { email: null, code: null }],
    ["empty code", { code: "" }],
    ["weak code", { code: "111111" }],
    ["sequence code", { code: "123456" }],
  ] as const) {
    it(`${label}: the address sends a real email and the fixed code does not sign in`, async () => {
      setSecretsForTests(secrets(qa));
      const start = await handleEmailStart(form("/auth/email", { email: QA_EMAIL }));
      assert.equal(start.headers.get("location"), "http://localhost/signin?step=code");
      assert.equal(calls.filter((c) => c.url.includes("/auth/v1/otp")).length, 1, "emailed like any address");
      const code = qa.code && /^\d{6}$/.test(qa.code) ? qa.code : QA_CODE;
      const response = await verify(QA_EMAIL, code);
      assert.equal(response.headers.get("location"), "http://localhost/signin?error=email_code");
      assert.equal(response.headers.get("set-cookie"), null);
      assert.ok(calls.some((c) => c.url.endsWith("/auth/v1/verify")), "checked by Supabase, not the fixed code");
    });
  }
});

describe("QA login: the QA address", () => {
  it("send: no email, same screen and same JSON answer as any address", async () => {
    const qaJson = await handleEmailStart(form("/auth/email", { email: QA_EMAIL }, undefined, true));
    const otherJson = await handleEmailStart(form("/auth/email", { email: "someone@example.test" }, undefined, true));
    assert.deepEqual(await qaJson.json(), { ok: true, email: QA_EMAIL });
    assert.deepEqual(await otherJson.json(), { ok: true, email: "someone@example.test" });
    assert.equal(qaJson.status, otherJson.status);

    const qaForm = await handleEmailStart(form("/auth/email", { email: QA_EMAIL }));
    assert.equal(qaForm.status, 303);
    assert.equal(qaForm.headers.get("location"), "http://localhost/signin?step=code");
    assert.match(qaForm.headers.get("set-cookie")!, new RegExp(`^${EMAIL_PENDING_COOKIE}=`));

    const sends = calls.filter((c) => c.url.includes("/auth/v1/otp")).map((c) => c.body.email);
    assert.deepEqual(sends, ["someone@example.test"], "only the other address was emailed");
  });

  it("right code signs in to a plain email account: no Instagram, no kit, no extra rights", async () => {
    await handleEmailStart(form("/auth/email", { email: ` ${QA_EMAIL.toUpperCase()} ` }));
    const response = await verify(QA_EMAIL, "482-915");
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "http://localhost/signin", "Connect Instagram step");
    const cookies = response.headers.getSetCookie();
    assert.equal(cookies.length, 1);
    const token = sessionTokenFromSetCookie(cookies[0]);
    assert.ok(token);
    const session = await resolveAccountSession(token!, "route");
    assert.equal(session?.email, QA_EMAIL);
    assert.equal(session?.handle, null);
    assert.equal(await resolveSession(token!, "route"), null, "not a kit owner");
    assert.equal(calls.length, 0, "Supabase never called");

    const [account] = [...accounts.accounts.values()];
    assert.equal(accounts.accounts.size, 1);
    assert.equal(account!.igUserId, null);
    assert.equal(account!.authUserId, await qaAuthUserId(QA_EMAIL));
    assert.equal(accounts.connections.size, 0);

    // Same row on the next sign-in.
    await verify(QA_EMAIL, QA_CODE);
    assert.equal(accounts.accounts.size, 1);
  });

  it("wrong code fails and counts toward the limit; the lockout then refuses even the right code", async () => {
    for (let i = 0; i < VERIFY_PER_EMAIL.limit; i += 1) {
      const wrong = await verify(QA_EMAIL, i === 0 ? "482916" : "000000");
      assert.equal(wrong.headers.get("location"), "http://localhost/signin?error=email_code", `attempt ${i + 1}`);
      assert.equal(wrong.headers.get("set-cookie"), null);
    }
    const locked = await verify(QA_EMAIL, QA_CODE);
    assert.equal(locked.headers.get("location"), "http://localhost/signin?error=email_tries");
    assert.equal(locked.headers.get("set-cookie"), null);
    assert.equal(accounts.accounts.size, 0);
    assert.equal(calls.length, 0);
  });

  it("send limit applies to the QA address like any other", async () => {
    for (let i = 0; i < SEND_PER_EMAIL.limit; i += 1) {
      const ok = await handleEmailStart(form("/auth/email", { email: QA_EMAIL }));
      assert.equal(ok.headers.get("location"), "http://localhost/signin?step=code");
    }
    const refused = await handleEmailStart(form("/auth/email", { email: QA_EMAIL }));
    assert.match(refused.headers.get("location")!, /error=email_rate/);
  });

  it("the fixed code needs this browser's pending cookie and a same-origin POST", async () => {
    const noCookie = await handleEmailVerify(form("/auth/email/verify", { code: QA_CODE }));
    assert.equal(noCookie.headers.get("location"), "http://localhost/signin?error=email_code");
    const crossSite = await handleEmailVerify(
      new Request("http://localhost/auth/email/verify", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://evil.test", cookie: pendingFor(QA_EMAIL) },
        body: new URLSearchParams({ code: QA_CODE }).toString(),
      }),
    );
    assert.equal(crossSite.headers.get("location"), "http://localhost/signin?error=email_origin");
    assert.equal(accounts.accounts.size, 0);
  });
});

describe("QA login: every other address is unchanged", () => {
  it("another address with the fixed code fails (Supabase decides)", async () => {
    const response = await verify("someone@example.test", QA_CODE);
    assert.equal(response.headers.get("location"), "http://localhost/signin?error=email_code");
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(calls.at(-1)!.body, { type: "email", email: "someone@example.test", token: QA_CODE });
  });

  it("near-miss addresses are ordinary addresses: emailed, and the fixed code fails", async () => {
    const [local, domain] = QA_EMAIL.split("@");
    const nearMisses = [
      `${local}+x@${domain}`,
      `x${QA_EMAIL}`,
      `${local}x@${domain}`,
      `${QA_EMAIL}.evil`,
      `${QA_EMAIL}x`,
      `${local}@${domain!.slice(0, -1)}`,
      `${local}@sub.${domain}`,
      `${local.replace("-", ".")}@${domain}`,
    ];
    for (const email of nearMisses) {
      assert.equal(isQaEmail(qaLogin(secrets()), email), false, email);
      calls.length = 0;
      await handleEmailStart(form("/auth/email", { email }));
      assert.equal(calls.filter((c) => c.url.includes("/auth/v1/otp")).length, 1, `${email} is emailed`);
      const response = await verify(email, QA_CODE);
      assert.equal(response.headers.get("location"), "http://localhost/signin?error=email_code", email);
      assert.equal(response.headers.get("set-cookie"), null, email);
    }
    assert.equal(accounts.accounts.size, 0);
  });

  it("only exact equality after the app's own normalisation reaches it", async () => {
    const on = qaLogin(secrets())!;
    assert.equal(isQaEmail(on, QA_EMAIL), true);
    assert.equal(isQaEmail(on, null), false);
    assert.equal(isQaEmail(null, QA_EMAIL), false);
    assert.deepEqual(await verifyQaCode(on, "482 915"), { authUserId: await qaAuthUserId(QA_EMAIL), email: QA_EMAIL });
    assert.equal(await verifyQaCode(on, "48291"), null);
    assert.equal(await verifyQaCode(on, "4829150"), null);
    assert.equal(await verifyQaCode(on, ""), null);
    assert.equal(await verifyQaCode(on, undefined), null);
  });
});
