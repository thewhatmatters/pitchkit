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

  it("New pitch and Edit: action disabled while Brand is empty; spaces-only or a server refusal shows the error on the field and focuses it", () => {
    const src = readFileSync(join(process.cwd(), "components/owner-pitches.tsx"), "utf8");
    // Top-bar-frame spec: the action is disabled only while Brand is empty (spaces still submit).
    assert.match(src, /disabled=\{values\.brand\.length === 0/);
    assert.doesNotMatch(src, /disabled=\{!values\.brand\.trim\(\)/);
    // WMDS message slot (aria-invalid, aria-describedby, role=alert) on the Brand Input.
    assert.match(src, /label="Brand"[\s\S]{0,200}\{\.\.\.\(brandError \? \{ status: "error" as const, message: brandError \} : \{\}\)\}/);
    // A spaces-only brand and a server refusal both mark the form as checked and focus the field; the dialog stays open.
    assert.match(src, /function refuseBrand\(\) \{\s*setChecked\(true\);\s*brandRef\.current\?\.focus\(\);/);
    assert.match(src, /if \(pitchBrandIssue\(values\.brand\)\) return refuseBrand\(\);/);
    assert.match(src, /if \(await brandRefused\(res\)\) return refuseBrand\(\);/);
    // The shown error follows the value, so typing a name clears it.
    assert.match(src, /checked \? pitchBrandIssue\(values\.brand\) : null/);
    // Request bodies unchanged from main.
    assert.match(src, /postJson\("\/api\/pitches", body\(values\)\)/);
    assert.match(src, /postJson\("\/api\/pitches\/update", \{ pitchId: dialog\.id, \.\.\.body\(values\) \}\)/);
  });
});
