import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  CHANGE_EMAIL_TRIES,
  codeResent,
  landingErrorCopy,
  resendAvailable,
  resendCountdown,
  sendLimitNotice,
  signInTriesCopy,
} from "./copy";
import {
  CODE_LENGTH,
  CODE_MAX_LENGTH,
  postEmailStep,
  sendOutcome,
  verifyOutcome,
} from "./sign-in-code";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("sign-in code length", () => {
  it("6 cells, up to 8 digits kept", () => {
    assert.equal(CODE_LENGTH, 6);
    assert.equal(CODE_MAX_LENGTH, 8);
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
    const at = "2026-12-11T15:15:00.000Z";
    assert.deepEqual(verifyOutcome({ ok: false, error: "email_tries", resetAt: at }), { kind: "tries", resetAt: new Date(at) });
    assert.deepEqual(verifyOutcome({ ok: false, error: "email_tries" }), { kind: "tries", resetAt: null });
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

  it("copy: wrong-code lockout says Too many tries (Change email's words); the send limit keeps Too many codes sent", () => {
    assert.equal(signInTriesCopy("3:40 PM"), "Too many tries. Send a new code after 3:40 PM.");
    assert.equal(signInTriesCopy(null), "Too many tries. Wait 15 minutes, then send a new code.");
    assert.ok(signInTriesCopy(null).startsWith(CHANGE_EMAIL_TRIES.split(".")[0]!), "same opening as Change email");
    assert.equal(landingErrorCopy("email_tries"), signInTriesCopy(null));
    assert.match(landingErrorCopy("email_rate") ?? "", /^Too many codes sent\./);
    assert.doesNotMatch(signInTriesCopy("3:40 PM"), /codes sent/);
  });
});

describe("sign-in code step markup (no-JS fallback + accessibility contract)", () => {
  const flow = read("components/email-sign-in.tsx");

  it("both cards stay real POST forms, so the steps work without JS", () => {
    assert.match(flow, /<form action=\{EMAIL_PATH\} method="post"/);
    assert.match(flow, /action=\{VERIFY_PATH\}\s+method="post"/);
    assert.match(flow, /const EMAIL_PATH = "\/auth\/email";/);
    assert.match(flow, /const VERIFY_PATH = "\/auth\/email\/verify";/);
    assert.match(flow, /name="email"/);
    assert.match(flow, /name="code"/);
    assert.match(flow, /<a\s+href=\{SIGN_IN_PATH\}\s+onClick=\{onChangeEmail\}/, "Use a different email is a real link");
    // Without JS WMDS CodeInput shows its real input as a plain field itself (theme `code-input-row`,
    // WMDS #162), so no app-side wrapper; the resend row hides.
    assert.doesNotMatch(flow, /CODE_INPUT_NO_SCRIPT_CLASS|\[&_span\[aria-hidden\]\]|TODO\(wmds\)/);
    const theme = read("node_modules/@thewhatmatters/wmds/dist/theme.css");
    assert.match(theme, /@import "\.\/codeInput\.css";/, "theme.css brings code-input-row");
    assert.match(read("app/globals.css"), /@import "@thewhatmatters\/wmds\/theme\.css";/);
    assert.match(flow, /<div className="\[@media\(scripting:none\)\]:hidden">/);
  });

  it("WMDS CodeInput: 6 cells as 3 · 3, 8 max, labelled; wrong/error via status + message; expired alert linked", () => {
    assert.match(flow, /import \{ Button, CodeInput, Input, Notice, ResendButton \} from "@\/components\/wmds";/);
    assert.match(flow, /length=\{CODE_LENGTH\}\s+maxLength=\{CODE_MAX_LENGTH\}\s+groups=\{\[3, 3\]\}/);
    assert.match(flow, /status=\{invalid \? "error" : undefined\}\s+message=\{message \?\? undefined\}/);
    assert.match(flow, /readOnly=\{status === "verifying"\}/);
    assert.match(flow, /<label htmlFor=\{CODE_INPUT_ID\}/);
    assert.match(flow, /aria-label=\{CODE_STEP_INPUT_LABEL\}/);
    assert.match(flow, /aria-describedby=\{status === "expired" \? CODE_EXPIRED_ID : undefined\}/);
    assert.match(flow, /<p id=\{CODE_EXPIRED_ID\} role="alert"/);
    assert.match(read("lib/copy.ts"), /CODE_STEP_INPUT_LABEL = "Sign-in code, 6 digits"/);
  });

  it("WMDS ResendButton with lib/copy words; a sent code remounts it, a refused one rejects", () => {
    assert.match(flow, /resend: RESEND_CODE,\s+pending: RESEND_SENDING,\s+countdown: resendCountdownLabel,\s+ready: RESEND_READY_ANNOUNCEMENT,\s+locked: resendAvailable,/);
    assert.match(flow, /<ResendButton\s+key=\{countdown\}\s+seconds=\{resendSeconds\}\s+onResend=\{onResend\}\s+lockedUntil=\{lockedUntil\}/);
    assert.match(flow, /if \(!sent\) throw new Error\("resend not sent"\);/);
  });

  it("the stand-ins are gone", () => {
    for (const file of ["components/code-input.tsx", "components/resend-button.tsx"]) {
      assert.equal(existsSync(join(process.cwd(), file)), false, file);
    }
  });

  it("no WMDS stand-ins left: no TODO(wmds) in components/, app/ or lib/", () => {
    const hits: string[] = [];
    for (const dir of ["components", "app", "lib"]) {
      for (const entry of readdirSync(join(process.cwd(), dir), { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || !/\.(tsx?|css)$/.test(entry.name) || entry.name.endsWith(".test.ts")) continue;
        const path = join(entry.parentPath, entry.name);
        if (readFileSync(path, "utf8").includes("TODO(wmds)")) hits.push(path);
      }
    }
    assert.deepEqual(hits, []);
  });

  it("buttons use WMDS Button's loading state (spinner + aria-disabled, focus kept)", () => {
    assert.match(flow, /statusLabels=\{\{ idle: label, loading: pendingLabel \}\}/);
    assert.match(flow, /<SubmitButton pending=\{sending\} label=\{EMAIL_SEND_ACTION\} pendingLabel=\{EMAIL_SENDING\} \/>/);
    assert.match(flow, /pending=\{status === "verifying"\}\s+label=\{CODE_STEP_SUBMIT\}\s+pendingLabel=\{CODE_STEP_VERIFYING\}/);
  });

  it("the submit buttons rely on WMDS Button's own status line (no app-side aria-live strip or extra region)", () => {
    assert.doesNotMatch(flow, /removeAttribute\("aria-live"\)/);
    assert.doesNotMatch(flow, /\{pending \? pendingLabel : ""\}/);
    assert.match(flow, /<Notice tone="info" live="status"/);
  });

  it("reduced motion: the card swap animates only under motion-safe", () => {
    assert.match(flow, /motion-safe:animate-\[signin-card-in_150ms_ease-out\]/);
    assert.match(read("app/globals.css"), /@keyframes signin-card-in/);
  });
});

describe("Too many tries hides Resend until the named time (round 2, 2026-12-18)", () => {
  it("locks until the server's reset time, or the whole verify window without one", async () => {
    const { triesLockedUntil, TRIES_WINDOW_MS } = await import("./sign-in-code");
    const { VERIFY_PER_EMAIL } = await import("./rate-limit");
    assert.equal(TRIES_WINDOW_MS, VERIFY_PER_EMAIL.windowSeconds * 1000);
    const now = new Date("2026-12-18T20:00:00Z");
    const at = new Date("2026-12-18T20:12:00Z");
    assert.equal(triesLockedUntil(at, now).getTime(), at.getTime());
    assert.equal(triesLockedUntil(null, now).getTime(), now.getTime() + 15 * 60 * 1000);
  });
  it("the code step drops the ResendButton while locked and keeps the one message", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../components/email-sign-in.tsx", import.meta.url), "utf8");
    assert.match(source, /setTriesUntil\(triesLockedUntil\(outcome\.resetAt\)\)/);
    assert.match(source, /\{status === "expired" \|\| triesUntil \? null : \(/);
    assert.match(source, /next\.length > 0 && !triesUntil\) setStatus\("idle"\)/);
    assert.match(source, /setResendSeconds\(0\);\s*setCountdown\(\(n\) => n \+ 1\);/, "at the named time Resend is offered at once");
  });
});
