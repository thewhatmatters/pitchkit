/**
 * Shell C ("Kit rail") tabs: the one config every tab list reads. History is a
 * range on Insights (Randy, 2026-12-13), so it is not a tab; its old deep
 * link opens Insights on the Year range.
 */

import { INSIGHTS_RANGE_DEFAULT, isInsightsRange, type InsightsRange } from "./insights-range";

export type ShellTab = "today" | "insights" | "pitches";
/** Tabs plus the two views reached from the rail: Account and Edit kit. */
export type ShellView = ShellTab | "account" | "edit";

export type ShellTabConfig = {
  id: ShellTab;
  label: string;
  /** Pro tag on the tab: display only (nothing is gated). */
  proTag?: boolean;
  /** Pitches needs pitch storage (SQL); without it the tab is not offered. */
  needsPitches?: boolean;
};

export const SHELL_TABS: readonly ShellTabConfig[] = [
  { id: "today", label: "Today" },
  { id: "insights", label: "Insights" },
  { id: "pitches", label: "Pitches", proTag: true, needsPitches: true },
];

export function shellTabs(options: { pitches: boolean }): ShellTabConfig[] {
  return SHELL_TABS.filter((tab) => !tab.needsPitches || options.pitches);
}

export function isShellTab(value: string): value is ShellTab {
  return SHELL_TABS.some((tab) => tab.id === value);
}

export function shellTabLabel(view: ShellView): string {
  if (view === "account") return "Account";
  if (view === "edit") return "Edit your kit";
  return SHELL_TABS.find((tab) => tab.id === view)?.label ?? "Today";
}

/**
 * `?view=` → the view to open, keeping every older link working:
 * `history` → Insights on Year; `pitchkit` (the old owner kit tab) → Edit kit;
 * `pitches` without pitch storage → Today; anything else → Today.
 */
export function shellViewFromQuery(
  view: string | undefined,
  range: string | undefined,
  options: { pitches: boolean },
): { view: ShellView; range: InsightsRange } {
  const pickedRange = isInsightsRange(range) ? range : INSIGHTS_RANGE_DEFAULT;
  switch (view) {
    case "history":
      return { view: "insights", range: isInsightsRange(range) ? range : "year" };
    case "pitchkit":
    case "edit":
      return { view: "edit", range: pickedRange };
    case "insights":
    case "today":
    case "account":
      return { view, range: pickedRange };
    case "pitches":
      return { view: options.pitches ? "pitches" : "today", range: pickedRange };
    default:
      return { view: "today", range: pickedRange };
  }
}
