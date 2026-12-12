import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { codeResent, resendAvailable, resendCountdown, sendLimitNotice } from "./copy";
import {
  activeCell,
  CODE_LENGTH,
  CODE_MAX_LENGTH,
  postEmailStep,
  sendOutcome,
  shouldAutoSubmit,
  stripCodeDigits,
  verifyOutcome,
} from "./sign-in-code";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("sign-in code field rules", () => {
  it("strips non-digits on input and paste", () => {
    assert.equal(stripCodeDigits("123 456"), "123456");
    assert.equal(stripCodeDigits("123-456"), "123456");
    assert.equal(stripCodeDigits(" 12a3 4-5 6\n"), "123456");
    assert.equal(stripCodeDigits("abc"), "");
  });

  it("keeps 6–8 digits; more than 8 are cut at 8", () => {
    assert.equal(CODE_LENGTH, 6);
    assert.equal(CODE_MAX_LENGTH, 8);
    assert.equal(stripCodeDigits("1234567"), "1234567");
    assert.equal(stripCodeDigits("12345678"), "12345678");
    assert.equal(stripCodeDigits("123456789"), "12345678");
  });

  it("auto-submits when one change reaches 6 digits: the 6th typed, or a 6–8 digit paste, once", () => {
    assert.equal(shouldAutoSubmit("12345", "123456"), true, "6th digit typed");
    assert.equal(shouldAutoSubmit("", "123456"), true, "6-digit paste");
    assert.equal(shouldAutoSubmit("", "12345678"), true, "8-digit paste submits whole");
    assert.equal(shouldAutoSubmit("1234", "12345"), false, "5 digits wait");
    assert.equal(shouldAutoSubmit("123456", "1234567"), false, "typing past a full code doesn't resubmit");
    assert.equal(shouldAutoSubmit("123456", "12345"), false, "backspace");
  });

  it("the highlighted cell follows the caret and stops at the last cell", () => {
    assert.equal(activeCell(0), 0);
    assert.equal(activeCell(3), 3);
    assert.equal(activeCell(6), 5);
    assert.equal(activeCell(8), 5);
    assert.equal(activeCell(null), 0);
  });
});

describe("sign-in code step outcomes", () => {
  it("send: ok → sent; email_rate → limit with the server's reset time (or unknown); else error", () => {
    assert.deepEqual(sendOutcome({ ok: true, email: "a@b.co" }), { kind: "sent", email: "a@b.co" });
    const at = "2026-12-11T15:00:00.000Z";
    assert.deepEqual(sendOutcome({ ok: false, error: "email_rate", resetAt: at }), { kind: "limit", resetAt: new Date(at) });
    assert.deepEqual(sendOutcome({ ok: false, error: "email_rate", resetAt: null }), { kind: "limit", resetAt: null });
    assert.deepEqual(sendOutcome({ ok: false, error: "email_rate", resetAt: "nonsense" }), { kind: "limit", resetAt: null });
    assert.deepEqual(sendOutcome({ ok: false, error: "email_send" }), { kind: "error", error: "email_send" });
    assert.deepEqual(sendOutcome(null), { kind: "error", error: "email_send" });
  });

  it("verify: wrong / expired / error; success redirects only to a same-site path", () => {
    assert.deepEqual(verifyOutcome({ ok: false, error: "email_code" }), { kind: "wrong" });
    assert.deepEqual(verifyOutcome({ ok: false, error: "email_expired" }), { kind: "expired" });
    assert.deepEqual(verifyOutcome({ ok: false, error: "email_rate" }), { kind: "error", error: "email_rate" });
    assert.deepEqual(verifyOutcome({ ok: true, redirect: "/insights" }), { kind: "signed-in", redirect: "/insights" });
    assert.deepEqual(verifyOutcome({ ok: true, redirect: "//evil.example" }), { kind: "signed-in", redirect: "/signin" });
    assert.deepEqual(verifyOutcome({ ok: true, redirect: "https://evil.example" }), { kind: "signed-in", redirect: "/signin" });
    assert.deepEqual(verifyOutcome(null), { kind: "error", error: "email_verify" });
  });

  it("posts the form body with Accept: application/json; a network error is null", async () => {
    let seen: RequestInit | undefined;
    const reply = await postEmailStep("/auth/email/verify", { code: "123456" }, (async (_url: string, init?: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify({ ok: true, redirect: "/insights" }));
    }) as typeof fetch);
    assert.deepEqual(reply, { ok: true, redirect: "/insights" });
    assert.equal((seen?.headers as Record<string, string>).Accept, "application/json");
    assert.equal(seen?.body, "code=123456");
    assert.equal(await postEmailStep("/x", {}, (async () => { throw new Error("offline"); }) as typeof fetch), null);
  });

  it("copy: countdown, resent line, send limit with and without the reset time", () => {
    assert.equal(resendCountdown(58), "Resend code in 0:58");
    assert.equal(resendCountdown(60), "Resend code in 1:00");
    assert.equal(resendCountdown(0), "Resend code in 0:00");
    assert.equal(codeResent("noor@example.com"), "New code sent to noor@example.com.");
    assert.match(sendLimitNotice("3:40 PM"), /or ask for another after 3:40 PM\.$/);
    assert.match(sendLimitNotice(null), /or ask for another in about an hour\.$/);
    assert.equal(resendAvailable("3:40 PM"), "Resend available at 3:40 PM");
    assert.equal(resendAvailable(null), "Resend available in about an hour");
  });
});

describe("sign-in code step markup (no-JS fallback + accessibility contract)", () => {
  const flow = read("components/email-sign-in.tsx");
  const input = read("components/code-input.tsx");
  const resend = read("components/resend-button.tsx");

  it("both cards stay real POST forms, so the steps work without JS", () => {
    assert.match(flow, /<form action=\{EMAIL_PATH\} method="post"/);
    assert.match(flow, /action=\{VERIFY_PATH\}\s+method="post"/);
    assert.match(flow, /const EMAIL_PATH = "\/auth\/email";/);
    assert.match(flow, /const VERIFY_PATH = "\/auth\/email\/verify";/);
    assert.match(flow, /name="email"/);
    assert.match(flow, /name="code"/);
    assert.match(flow, /<a\s+href=\{SIGN_IN_PATH\}\s+onClick=\{onChangeEmail\}/, "Use a different email is a real link");
    // Without JS the cells hide and the one input shows as a plain field; the resend row hides.
    assert.match(input, /\[@media\(scripting:none\)\]:hidden/);
    assert.match(input, /\[@media\(scripting:none\)\]:static/);
    assert.match(flow, /\[@media\(scripting:none\)\]:hidden/);
  });

  it("one real input: numeric, one-time-code autofill, 8 max, labelled, error linked", () => {
    assert.equal(input.match(/<input\s/g)?.length, 1);
    assert.match(input, /inputMode="numeric"/);
    assert.match(input, /autoComplete="one-time-code"/);
    assert.match(input, /pattern="\[0-9\]\*"/);
    assert.match(input, /maxLength=\{maxLength\}/);
    assert.match(input, /aria-invalid=\{invalid \|\| undefined\}/);
    assert.match(input, /<div\s+aria-hidden="true"/, "drawn cells are decorative");
    assert.match(flow, /<label htmlFor=\{CODE_INPUT_ID\}/);
    assert.match(flow, /aria-label=\{CODE_STEP_INPUT_LABEL\}/);
    assert.match(flow, /aria-describedby=\{message \? CODE_MESSAGE_ID : undefined\}/);
    assert.match(flow, /<p id=\{CODE_MESSAGE_ID\} role="alert"/);
    assert.match(read("lib/copy.ts"), /CODE_STEP_INPUT_LABEL = "Sign-in code, 6 digits"/);
  });

  it("countdown is not a live region; 'You can resend the code now.' is announced once", () => {
    assert.match(resend, /<span className="sr-only" aria-live="polite">/);
    const countdownRow = resend.slice(resend.indexOf("} else if (!ready)"), resend.indexOf("} else {"));
    assert.doesNotMatch(countdownRow, /aria-live|role=/);
    assert.match(resend, /const announcement = ready && !lockedUntil \? RESEND_READY_ANNOUNCEMENT : "";/);
  });

  it("app-side stand-ins carry the WMDS TODO", () => {
    assert.match(input, /^\/\/ TODO\(wmds\): replace with WMDS <CodeInput>/);
    assert.match(resend, /^\/\/ TODO\(wmds\): replace with WMDS <ResendButton>/);
  });

  it("buttons use WMDS Button's loading state (spinner + aria-disabled, focus kept)", () => {
    assert.match(flow, /statusLabels=\{\{ idle: label, loading: pendingLabel \}\}/);
    assert.match(flow, /<SubmitButton pending=\{sending\} label=\{EMAIL_SEND_ACTION\} pendingLabel=\{EMAIL_SENDING\} \/>/);
    assert.match(flow, /pending=\{status === "verifying"\}\s+label=\{CODE_STEP_SUBMIT\}\s+pendingLabel=\{CODE_STEP_VERIFYING\}/);
  });

  it("the submit buttons are not live regions; the pending label is announced from a region that starts empty", () => {
    assert.match(flow, /ref\.current\?\.removeAttribute\("aria-live"\)/);
    assert.match(flow, /<span role="status" className="sr-only">\s*\{pending \? pendingLabel : ""\}\s*<\/span>/);
    assert.match(flow, /<Notice tone="info" live="status"/);
  });

  it("reduced motion: the card swap animates only under motion-safe", () => {
    assert.match(flow, /motion-safe:animate-\[signin-card-in_150ms_ease-out\]/);
    assert.match(read("app/globals.css"), /@keyframes signin-card-in/);
    assert.match(resend, /animate-spin[^"]*motion-reduce:animate-none/);
  });
});
