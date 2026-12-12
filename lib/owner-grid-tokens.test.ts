import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  CREATOR_INSIGHTS_BODY_BAND_CLASS,
  CREATOR_INSIGHTS_BODY_INNER_CLASS,
  CREATOR_INSIGHTS_HEADER_BAND_CLASS,
  CREATOR_INSIGHTS_PAGE_CLASS,
  PATTERN_AUDIENCE_EMPTY_COPY_CLASS,
  PATTERN_EMPTY_COPY_CLASS,
  PATTERN_REACH_EMPTY_COPY_CLASS,
} from "../components/pattern-tokens";
import {
  OWNER_GRID_CLASS,
  OWNER_GRID_COLUMN_GAP,
  OWNER_GRID_MAX,
} from "../components/app-frame";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

describe("fail-closed: owner grid gutter tokens (WHA-309)", () => {
  it("exports 1140 / 8px constants and forces both gap tokens on the owner class", () => {
    assert.equal(OWNER_GRID_MAX, "1140px");
    assert.equal(OWNER_GRID_COLUMN_GAP, "8px");
    assert.match(OWNER_GRID_CLASS, /\[--grid-max:1140px\]/);
    assert.match(OWNER_GRID_CLASS, /\[--grid-column-gap:8px\]/);
    assert.match(OWNER_GRID_CLASS, /\[--grid-gutter:8px\]/);
    assert.match(OWNER_GRID_CLASS, new RegExp(`\\[--grid-max:${OWNER_GRID_MAX}\\]`));
    assert.match(OWNER_GRID_CLASS, new RegExp(`\\[--grid-column-gap:${OWNER_GRID_COLUMN_GAP}\\]`));
    assert.match(OWNER_GRID_CLASS, new RegExp(`\\[--grid-gutter:${OWNER_GRID_COLUMN_GAP}\\]`));
    assert.match(OWNER_GRID_CLASS, /\bgrid-page\b/);
  });

  it("AppFrame keeps the exported owner class / max SoT; landing uses the sign-in layout", () => {
    const frame = read("components/app-frame.tsx");
    const landing = read("app/signin/page.tsx");
    const settings = read("app/settings/page.tsx");

    assert.match(frame, /OWNER_GRID_CLASS/);
    assert.match(frame, /gridMax \? OWNER_GRID_CLASS/);
    assert.doesNotMatch(frame, /style=\{/);
    // Sign-in redesign (fixes 4 + 5): landing is the two-column SignInLayout, not AppFrame.
    assert.match(landing, /<SignInLayout/);
    assert.doesNotMatch(landing, /<AppFrame/);
    assert.doesNotMatch(settings, /OWNER_GRID_MAX|<AppFrame/);
    assert.match(read("components/account-settings.tsx"), /PATTERN_PAGE_CLASS/);
  });

  it("Insights and public kit copy the Pattern page shell", () => {
    const insights = read("app/insights/page.tsx");
    const workspace = read("components/owner-workspace.tsx");
    const kit = read("app/k/[handle]/page.tsx");

    assert.equal(
      CREATOR_INSIGHTS_PAGE_CLASS,
      "grid-page min-h-screen bg-body [--grid-column-gap:8px] [--grid-max:1140px] [padding-bottom:44px]",
    );
    assert.equal(CREATOR_INSIGHTS_HEADER_BAND_CLASS, "band pb-4");
    assert.equal(CREATOR_INSIGHTS_BODY_BAND_CLASS, "band pt-6 sm:pt-8");
    assert.equal(CREATOR_INSIGHTS_BODY_INNER_CLASS, "band min-w-0 gap-y-6 sm:gap-y-8");
    assert.doesNotMatch(CREATOR_INSIGHTS_PAGE_CLASS, /min-h-dvh|py-6|grid-gutter/);
    assert.match(workspace, /CREATOR_INSIGHTS_PAGE_CLASS/);
    assert.match(workspace, /CREATOR_INSIGHTS_HEADER_BAND_CLASS/);
    assert.match(workspace, /CREATOR_INSIGHTS_BODY_BAND_CLASS/);
    assert.match(workspace, /CREATOR_INSIGHTS_BODY_INNER_CLASS/);
    assert.match(insights, /OwnerWorkspace/);
    // Public kit: Product Designer's profile layout on the same page grid (left 4 / right 8).
    assert.match(kit, /KIT_PAGE_CLASS/);
    assert.match(kit, /<KitProfileLayout/);
    assert.match(read("components/account-settings.tsx"), /PATTERN_PAGE_CLASS/);
    assert.match(read("components/account-settings.tsx"), /PATTERN_TOPBAR_BAND_CLASS/);
    assert.doesNotMatch(insights, /<AppFrame|OWNER_GRID_MAX|layout="stretch"/);
    assert.match(read("app/layout.tsx"), /className="bg-body min-h-screen"/);
  });

  it("insufficient empty wells use title↔subtext gap-2 (~0.5rem)", () => {
    assert.equal(PATTERN_EMPTY_COPY_CLASS, "flex max-w-lg flex-col gap-2");
    assert.equal(
      PATTERN_REACH_EMPTY_COPY_CLASS,
      `${PATTERN_EMPTY_COPY_CLASS} items-center text-center`,
    );
    assert.equal(PATTERN_AUDIENCE_EMPTY_COPY_CLASS, PATTERN_REACH_EMPTY_COPY_CLASS);
    assert.match(PATTERN_REACH_EMPTY_COPY_CLASS, /gap-2/);
    assert.doesNotMatch(PATTERN_REACH_EMPTY_COPY_CLASS, /gap-3/);
  });
});
