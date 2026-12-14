/**
 * The top bar frame's tabs (Product Designer's top-bar-frame spec, Randy 2026-12-14): the one config
 * every tab list reads. Insights, Kit, Pitches; no Today and no History tab. History is a range on
 * Insights, so `?view=history` opens Insights on Year. Edit kit is a mode of the Kit page.
 */

import { INSIGHTS_RANGE_DEFAULT, isInsightsRange, type InsightsRange } from "./insights-range";

export type ShellTab = "insights" | "kit" | "pitches";
/** Tabs plus Account (reached from the avatar menu; no tab selected). */
export type ShellView = ShellTab | "account";

export type ShellTabConfig = {
  id: ShellTab;
  label: string;
  /** Pro tag on the tab: display only (nothing is gated). */
  proTag?: boolean;
  /** Pitches needs pitch storage (SQL); without it the tab is not offered. */
  needsPitches?: boolean;
};

export const SHELL_TABS: readonly ShellTabConfig[] = [
  { id: "insights", label: "Insights" },
  { id: "kit", label: "Kit" },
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
  return SHELL_TABS.find((tab) => tab.id === view)?.label ?? "Insights";
}

/**
 * `?view=` → the view to open, keeping every older link working. Default: Insights, or Kit during the
 * first sync and when the kit is offline. `history` → Insights on Year; `today` → Kit; `edit` and the
 * old `pitchkit` → Kit in edit mode; `pitches` without pitch storage → the default.
 */
export function shellViewFromQuery(
  view: string | undefined,
  range: string | undefined,
  options: { pitches: boolean; kitFirst?: boolean },
): { view: ShellView; range: InsightsRange; editing: boolean } {
  const pickedRange = isInsightsRange(range) ? range : INSIGHTS_RANGE_DEFAULT;
  const fallback: ShellView = options.kitFirst ? "kit" : "insights";
  switch (view) {
    case "history":
      return { view: "insights", range: isInsightsRange(range) ? range : "year", editing: false };
    case "pitchkit":
    case "edit":
      return { view: "kit", range: pickedRange, editing: true };
    case "today":
    case "kit":
      return { view: "kit", range: pickedRange, editing: false };
    case "insights":
    case "account":
      return { view, range: pickedRange, editing: false };
    case "pitches":
      return { view: options.pitches ? "pitches" : fallback, range: pickedRange, editing: false };
    default:
      return { view: fallback, range: pickedRange, editing: false };
  }
}
