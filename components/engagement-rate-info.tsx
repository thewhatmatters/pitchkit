"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { IconButton, Tooltip } from "@/components/wmds";
import {
  DAILY_REACH_INFO,
  DAILY_REACH_INFO_LABEL,
  FOLLOWERS_INFO,
  FOLLOWERS_INFO_LABEL,
  FOLLOWERS_INFO_NO_LINE,
  TYPICAL_REACH_INFO,
  TYPICAL_REACH_INFO_LABEL,
} from "@/lib/copy";
import { ENGAGEMENT_FORMULA } from "@/lib/inventory";

/**
 * WMDS Tooltip Pattern — icon-only action (`Info` + IconButton).
 * Formula stays on the Engagement rate Stat, not a PageHeader headline.
 * Click toggles for touch; hover/focus still report through onOpenChange.
 */
export function EngagementRateFormulaTooltip() {
  const [open, setOpen] = useState(false);

  return (
    <Tooltip.Provider delay={0}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger
          render={
            <IconButton
              icon={<Info />}
              aria-label="Engagement rate formula"
              title=""
              size="sm"
              onClick={() => {
                setOpen((current) => !current);
              }}
            />
          }
          aria-label="Engagement rate formula"
          title=""
        />
        <Tooltip.Content>
          Engagement rate = {ENGAGEMENT_FORMULA}
        </Tooltip.Content>
      </Tooltip>
    </Tooltip.Provider>
  );
}

/** Same pattern as the Engagement rate formula: one info button on a Stat tile (`action`). */
function StatInfoTooltip({ label, children }: { label: string; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Provider delay={0}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger
          render={
            <IconButton
              icon={<Info />}
              aria-label={label}
              title=""
              size="sm"
              onClick={() => {
                setOpen((current) => !current);
              }}
            />
          }
          aria-label={label}
          title=""
        />
        <Tooltip.Content>{children}</Tooltip.Content>
      </Tooltip>
    </Tooltip.Provider>
  );
}

/** How the Daily reach tile adds up its days. */
export function DailyReachInfoTooltip() {
  return <StatInfoTooltip label={DAILY_REACH_INFO_LABEL}>{DAILY_REACH_INFO}</StatInfoTooltip>;
}

/**
 * What the Followers number is. `line` = the tile shows its new-followers line; under 100 followers it
 * doesn't, so the info stops before describing that line.
 */
export function FollowersInfoTooltip({ line }: { line: boolean }) {
  return <StatInfoTooltip label={FOLLOWERS_INFO_LABEL}>{line ? FOLLOWERS_INFO : FOLLOWERS_INFO_NO_LINE}</StatInfoTooltip>;
}

/** What Typical reach is (a median). */
export function TypicalReachInfoTooltip() {
  return <StatInfoTooltip label={TYPICAL_REACH_INFO_LABEL}>{TYPICAL_REACH_INFO}</StatInfoTooltip>;
}
