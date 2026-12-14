import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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
      // `/k/[handle]` renders the shared PublicKitPage (lib/public-kit-view.ts shapes its props).
      const page = path === "app/k/[handle]/page.tsx" ? `${read(path)}\n${read("components/public-kit-page.tsx")}` : read(path);
      assert.match(page, /<KitProfileLayout/);
      assert.doesNotMatch(page, /\bedit=|KitEditDialog|onEdit|OwnerPitchKit/);
    }
  });

  it("the Kit page frames the public kit (no edit props); the app has no per-section Edit buttons", () => {
    const frame = read("components/kit/kit-full-preview.tsx");
    assert.match(frame, /KIT_PREVIEW_PATH/);
    assert.doesNotMatch(frame, /<KitProfileLayout|\bedit=/);
    assert.match(read("app/kit-preview/page.tsx"), /<PublicKitPage view=\{view\} framed>/);
    assert.match(read("components/public-kit-page.tsx"), /<KitProfileLayout \{\.\.\.view\.layout\} \/>/);
    const workspace = read("components/owner-workspace.tsx");
    assert.doesNotMatch(workspace, /OwnerPitchKit|KitEditSheet|fullEdit/);
    assert.equal(existsSync(join(process.cwd(), "components/owner-pitchkit.tsx")), false);
    assert.equal(existsSync(join(process.cwd(), "components/kit-edit-sheet.tsx")), false);
    assert.doesNotMatch(read("app/insights/page.tsx"), /full=1|fullParam/);
  });

  it("edit mode names each control and says what fills an empty section", () => {
    const kit = read("components/kit-profile.tsx");
    assert.match(kit, /const isOwner = mode === "owner" \|\| edit != null/);
    for (const label of ["Edit profile", "Edit rates", "Edit contact", "Edit brands"]) {
      assert.ok(kit.includes(`label="${label}"`), label);
    }
    for (const text of ["Only you see this", "From Instagram", "No rates yet", "No brands yet", "No contact email", "Your growth chart starts"]) {
      assert.ok(kit.includes(text), text);
    }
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
