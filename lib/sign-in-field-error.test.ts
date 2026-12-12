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

  it("both the email and the code input spread the error props", () => {
    const forms = read("components/email-sign-in.tsx");
    assert.match(forms, /EmailStartForm\(\{ errorId \}/);
    assert.match(forms, /EmailCodeForm\(\{ errorId \}/);
    assert.equal(forms.match(/\{\.\.\.fieldErrorProps\(errorId\)\}/g)?.length, 2);
  });

  it("the landing gives the alert that id and passes it to both forms", () => {
    const page = read("app/signin/page.tsx");
    assert.match(page, /const SIGN_IN_ERROR_ID = "sign-in-error"/);
    assert.match(page, /<span id=\{SIGN_IN_ERROR_ID\} role="alert"/);
    assert.match(page, /const errorId = failCopy \? SIGN_IN_ERROR_ID : undefined/);
    assert.match(page, /<EmailStartForm errorId=\{errorId\} \/>/);
    assert.match(page, /<EmailCodeForm errorId=\{errorId\} \/>/);
  });
});
