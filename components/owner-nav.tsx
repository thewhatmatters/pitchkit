"use client";

import { AccountMenu } from "@/components/account-settings";
import { SegmentedControl } from "@/components/wmds";
import {
  PATTERN_BRAND_CLASS,
  PATTERN_TOPBAR_CLASS,
  PATTERN_TOPBAR_END_CLASS,
} from "@/components/pattern-tokens";
import type { ClientUser, Media } from "@/lib/schema";

export type OwnerView = "insights" | "pitchkit" | "history" | "pitches";

type OwnerNavProps = {
  user: ClientUser;
  posts: Media[];
  view: OwnerView;
  onViewChange: (view: OwnerView) => void;
  defaultMenuOpen?: boolean;
  /** Pitches segment only when pitch links are available (SQL). */
  showPitches?: boolean;
};

/** WMDS Pattern — creator Insights three-column header. Hug control. In-page view. */
export function OwnerNav({
  user,
  posts,
  view,
  onViewChange,
  defaultMenuOpen = false,
  showPitches = false,
}: OwnerNavProps) {
  return (
    <header className={PATTERN_TOPBAR_CLASS}>
      <span className={PATTERN_BRAND_CLASS}>Pitchkit</span>
      <SegmentedControl
        aria-label="Pitchkit primary navigation"
        size="sm"
        value={view}
        onValueChange={(value) => {
          if (
            value === "insights" ||
            value === "pitchkit" ||
            value === "history" ||
            (value === "pitches" && showPitches)
          ) {
            onViewChange(value);
          }
        }}
      >
        <SegmentedControl.Item value="insights">Insights</SegmentedControl.Item>
        <SegmentedControl.Item value="pitchkit">Pitchkit</SegmentedControl.Item>
        <SegmentedControl.Item value="history">History</SegmentedControl.Item>
        {showPitches ? <SegmentedControl.Item value="pitches">Pitches</SegmentedControl.Item> : null}
      </SegmentedControl>
      <span className={PATTERN_TOPBAR_END_CLASS}>
        <AccountMenu user={user} posts={posts} defaultMenuOpen={defaultMenuOpen} />
      </span>
    </header>
  );
}
