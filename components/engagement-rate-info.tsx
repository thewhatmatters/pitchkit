"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { IconButton, Tooltip } from "@/components/wmds";
import { DAILY_REACH_INFO, DAILY_REACH_INFO_LABEL } from "@/lib/copy";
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

/** Same pattern as the Engagement rate formula: how the Daily reach tile adds up its days. */
export function DailyReachInfoTooltip() {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Provider delay={0}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger
          render={
            <IconButton
              icon={<Info />}
              aria-label={DAILY_REACH_INFO_LABEL}
              title=""
              size="sm"
              onClick={() => {
                setOpen((current) => !current);
              }}
            />
          }
          aria-label={DAILY_REACH_INFO_LABEL}
          title=""
        />
        <Tooltip.Content>{DAILY_REACH_INFO}</Tooltip.Content>
      </Tooltip>
    </Tooltip.Provider>
  );
}
