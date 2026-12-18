import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("sign-in error is tied to its field", () => {
  it("WMDS Input puts an error message under the field, linked and announced (SI-5)", async () => {
    // Dynamic import: WMDS is ESM-only (same as alert-dialog-role.test.ts).
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { Input } = await import("@thewhatmatters/wmds");
    const html = renderToStaticMarkup(
      createElement(Input, {
        id: "pitchkit-email",
        name: "email",
        "aria-label": "Email",
        status: "error",
        message: "Enter a valid email address.",
      }),
    );
    const input = html.match(/<input[^>]*id="pitchkit-email"[^>]*>/)?.[0];
    assert.ok(input, "input rendered");
    assert.match(input, /aria-invalid="true"/);
    assert.match(input, /aria-describedby="[^"]*\bpitchkit-email-message\b[^"]*"/);
    const message = html.match(/<p[^>]*id="pitchkit-email-message"[^>]*>/)?.[0];
    assert.ok(message, "message rendered");
    assert.match(message, /role="alert"/);
    // Default messagePosition is bottom: the message comes after the input.
    assert.ok(html.indexOf("pitchkit-email-message\"") > html.indexOf('id="pitchkit-email"'), "message under the field");
  });

  it("the email step's server error goes in the field's message slot, not above the label", () => {
    const forms = read("components/email-sign-in.tsx");
    assert.match(forms, /export function EmailStartForm\(\{\s*error,/);
    assert.match(forms, /\{\.\.\.\(error \? \{ status: "error" as const, message: error \} : \{\}\)\}/);
    assert.match(forms, /<EmailStartForm\s+error=\{emailError\}/);
    // Editing the address clears the error, as typing a digit clears the code step's.
    assert.match(forms, /setEmail\(next\);[\s\S]{0,200}if \(emailError\) setEmailError\(null\);/);
    // No separate alert above the form on the email step.
    assert.doesNotMatch(forms, /<span id=\{SIGN_IN_ERROR_ID\} role="alert"/);
    // The label is a sibling, so the message is not part of the input's name.
    assert.match(forms, /<label htmlFor=\{EMAIL_INPUT_ID\}/);
    // WMDS CodeInput sets aria-invalid and links its message for status="error".
    assert.match(forms, /status=\{invalid \? "error" : undefined\}\s+message=\{message \?\? undefined\}/);
  });

  it("the link confirm step (no field) keeps its alert", () => {
    const forms = read("components/email-sign-in.tsx");
    assert.match(forms, /export const SIGN_IN_ERROR_ID = "sign-in-error"/);
    const page = read("app/signin/page.tsx");
    assert.match(page, /<span id=\{SIGN_IN_ERROR_ID\} role="alert"/, "link confirm step");
    assert.match(page, /<EmailSignInFlow/);
  });
});
