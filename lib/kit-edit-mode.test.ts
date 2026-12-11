import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { contactEmailIssue, topicsIssue } from "./kit-profile";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/*
 * WMDS is ESM-only, so KitProfileLayout can't be rendered under this CJS test runner.
 * These are source contracts; the browser check (artifacts/owner-kit-edit/) counts
 * edit controls on the public page (0) and the owner tab.
 */
describe("kit edit mode (one layout, owner edit controls)", () => {
  it("the public pages never pass edit", () => {
    for (const path of ["app/k/[handle]/page.tsx", "app/k/[handle]/[slug]/page.tsx"]) {
      const page = read(path);
      assert.match(page, /<KitProfileLayout/);
      assert.doesNotMatch(page, /\bedit=|KitEditDialog|onEdit|OwnerPitchKit/);
    }
  });

  it("the owner tab renders the same layout in edit mode, not a second copy", () => {
    const owner = read("components/owner-pitchkit.tsx");
    assert.match(owner, /<KitProfileLayout\s+mode="owner"\s+edit=\{\{ onEdit: setEditing \}\}/);
    assert.match(owner, /<KitEditDialog/);
    assert.match(owner, /Open public kit/);
    assert.doesNotMatch(owner, /KitDetailsEditor|OwnerIntroEditor|<RatesEditor|<OwnerPastBrands/);
  });

  it("edit mode names each control and says what fills an empty section", () => {
    const kit = read("components/kit-profile.tsx");
    assert.match(kit, /const isOwner = mode === "owner" \|\| edit != null/);
    for (const label of ["Edit bio", "Edit topics", "Edit city", "Edit rates", "Edit contact", "Edit brands"]) {
      assert.ok(kit.includes(label), label);
    }
    assert.match(kit, /Shows after two full months of history/);
    assert.match(kit, /Add your city/);
  });

  it("validates contact email and topics before saving", () => {
    assert.equal(contactEmailIssue(""), null);
    assert.equal(contactEmailIssue("hello@example.com"), null);
    assert.ok(contactEmailIssue("not an email"));
    assert.equal(topicsIssue("a, b, c"), null);
    assert.ok(topicsIssue("a, b, c, d, e, f"));
    assert.ok(topicsIssue("x".repeat(25)));
  });
});
