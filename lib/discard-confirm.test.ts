import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * QA 2026-12-14: with unsaved changes, X, Escape (from a field or the dialog body) and a scrim click
 * all open "Discard your changes?" (focus on Keep editing; Keep editing returns focus; Discard closes).
 * WMDS Dialog reports Escape and the scrim through `onOpenChange(false)` (it stays controlled), so the
 * bar dialog keeps both dismissals on and routes every close request through one function.
 * Behaviour in real browsers (Chromium + WebKit, four dialogs × three ways):
 * artifacts/top-bar/verify/discard.mjs. jsdom can't run it: the two WMDS focus traps (Dialog under
 * AlertDialog) hand focus back and forth forever there.
 */
const src = readFileSync(join(process.cwd(), "components/kit/kit-dialogs.tsx"), "utf8");

describe("bar dialog: discard confirmation on X, Escape and the scrim", () => {
  it("Escape and the scrim stay on, so WMDS reports them", () => {
    assert.doesNotMatch(src, /dismissOnBackdrop=\{!dirty\}|dismissOnEscape=\{!dirty\}/);
    assert.doesNotMatch(src, /dismissOnBackdrop=\{false\}|dismissOnEscape=\{false\}/);
  });

  it("X, Escape and the scrim all go through requestClose", () => {
    assert.match(src, /onOpenChange=\{\(next\) => \{\s*if \(!next\) requestClose\(\);\s*\}\}/);
    assert.match(src, /aria-label=\{DIALOG_CLOSE\}\s*onClick=\{\(\) => requestClose\(closeButton\.current\)\}/);
  });

  it("with changes it asks; without, it closes; Keep editing returns focus; Discard closes", () => {
    assert.match(src, /if \(!dirty\) return onClose\(\);/);
    assert.match(src, /returnTo\.current = from \?\? /);
    assert.match(src, /setConfirming\(true\)/);
    assert.match(src, /el\?\.focus\(\)/);
    assert.match(src, /cancelLabel=\{DISCARD_KEEP\}/);
    assert.match(src, /onConfirm=\{\(\) => \{[\s\S]{0,120}onClose\(\);/);
  });

  it("every dialog with a form uses it with a real dirty flag", () => {
    const pitches = readFileSync(join(process.cwd(), "components/owner-pitches.tsx"), "utf8");
    assert.match(pitches, /<BarDialog[\s\S]{0,300}dirty=\{dirty\}/);
    assert.match(src, /title=\{KIT_EDIT_RATES\} dirty=\{dirty\}/);
    assert.match(src, /title=\{PROFILE_DIALOG_TITLE\}[\s\S]{0,200}dirty=\{dirty\}|dirty=\{dirty\}[\s\S]{0,200}title=\{PROFILE_DIALOG_TITLE\}/);
  });
});

describe("bar dialog: focus returns to the opener after every close", () => {
  it("remembers the opener on open and puts focus back when it drops to body or main", () => {
    assert.match(src, /if \(open && !wasOpen\.current/);
    assert.match(src, /opener\.current = active instanceof HTMLElement && active !== document\.body \? active : null/);
    assert.match(src, /if \(lost\) \{\s*if \(el\.isConnected\) el\.focus\(\);/);
  });
});

describe("range control: locked ranges are named with Pro", () => {
  it("90 days and Year are named \"90 days, Pro\" and \"Year, Pro\"", () => {
    const view = readFileSync(join(process.cwd(), "components/shell/insights-view.tsx"), "utf8");
    assert.match(view, /locked\(range\) \? <span className="sr-only">\{`\$\{RANGE_LABELS\[range\]\}\$\{RANGE_PRO_SUFFIX\}`\}<\/span> : null/);
    assert.match(readFileSync(join(process.cwd(), "lib/copy.ts"), "utf8"), /RANGE_PRO_SUFFIX = ", Pro"/);
  });
});
