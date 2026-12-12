import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fieldErrorProps } from "./field-error";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("sign-in error is tied to its field", () => {
  it("fieldErrorProps is empty without an error", () => {
    assert.deepEqual(fieldErrorProps(undefined), {});
    assert.deepEqual(fieldErrorProps("sign-in-error"), { "aria-invalid": true, "aria-describedby": "sign-in-error" });
  });

  it("WMDS Input keeps aria-invalid + aria-describedby on the <input>", async () => {
    // Dynamic import: WMDS is ESM-only (same as alert-dialog-role.test.ts).
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { Input } = await import("@whatmatters/wmds");
    const render = (errorId?: string) => {
      const html = renderToStaticMarkup(createElement(Input, { id: "pitchkit-email", name: "email", ...fieldErrorProps(errorId) }));
      const match = html.match(/<input[^>]*id="pitchkit-email"[^>]*>/);
      assert.ok(match, "input rendered");
      return match[0];
    };
    assert.doesNotMatch(render(), /aria-invalid="true"|sign-in-error/);
    const bad = render("sign-in-error");
    assert.match(bad, /aria-invalid="true"/);
    assert.match(bad, /aria-describedby="[^"]*\bsign-in-error\b[^"]*"/);
  });

  it("the email input spreads the error props; the code input gets aria-invalid + its message", () => {
    const forms = read("components/email-sign-in.tsx");
    assert.match(forms, /export function EmailStartForm\(\{\s*errorId,/);
    assert.equal(forms.match(/\{\.\.\.fieldErrorProps\(errorId\)\}/g)?.length, 1);
    // WMDS CodeInput sets aria-invalid and links its message for status="error".
    assert.match(forms, /status=\{invalid \? "error" : undefined\}\s+message=\{message \?\? undefined\}/);
  });

  it("the sign-in alert keeps its id and the email form points at it", () => {
    const forms = read("components/email-sign-in.tsx");
    assert.match(forms, /export const SIGN_IN_ERROR_ID = "sign-in-error"/);
    assert.match(forms, /<span id=\{SIGN_IN_ERROR_ID\} role="alert"/);
    assert.match(forms, /errorId=\{emailError \? SIGN_IN_ERROR_ID : undefined\}/);
    const page = read("app/signin/page.tsx");
    assert.match(page, /<span id=\{SIGN_IN_ERROR_ID\} role="alert"/, "link confirm step");
    assert.match(page, /<EmailSignInFlow/);
  });
});
