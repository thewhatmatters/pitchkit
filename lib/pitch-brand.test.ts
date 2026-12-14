import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { PITCH_BRAND_REQUIRED } from "./copy";
import { pitchBrandIssue } from "./pitch-brand";

describe("pitch brand is required (Randy 2026-12-13)", () => {
  it("empty or whitespace-only brand is refused with the field copy; any name passes", () => {
    assert.equal(PITCH_BRAND_REQUIRED, "Add the brand’s name");
    for (const value of ["", " ", "   ", "\t\n", " "]) assert.equal(pitchBrandIssue(value), PITCH_BRAND_REQUIRED, JSON.stringify(value));
    for (const value of ["Glossier", "  Topo Chico ", "A"]) assert.equal(pitchBrandIssue(value), null, value);
  });

  it("New pitch and Edit validate on submit with enabled buttons, error under the Brand field, focus to it", () => {
    const src = readFileSync(join(process.cwd(), "components/owner-pitches.tsx"), "utf8");
    // No silently disabled Create / Save.
    assert.doesNotMatch(src, /disabled=\{!form\.brand\.trim\(\)\}/);
    assert.doesNotMatch(src, /disabled=\{!editing\?\.values\.brand\.trim\(\)\}/);
    // WMDS message slot (aria-invalid, aria-describedby, role=alert) on the Brand Input.
    assert.match(src, /label="Brand"[\s\S]{0,200}\{\.\.\.\(brandError \? \{ status: "error" as const, message: brandError \} : \{\}\)\}/);
    // Both submits check, mark the form as checked and focus the field.
    assert.match(src, /if \(pitchBrandIssue\(form\.brand\)\) \{\s*setCreateChecked\(true\);\s*createBrandRef\.current\?\.focus\(\);/);
    assert.match(src, /if \(pitchBrandIssue\(editing\.values\.brand\)\) \{\s*setEditing\(\{ \.\.\.editing, checked: true \}\);\s*editBrandRef\.current\?\.focus\(\);/);
    // The shown error follows the value, so typing a name clears it.
    assert.match(src, /createChecked \? pitchBrandIssue\(form\.brand\) : null/);
    assert.match(src, /editing\?\.checked \? pitchBrandIssue\(editing\.values\.brand\) : null/);
  });
});
