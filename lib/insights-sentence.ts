/**
 * The Insights summary sentence (Insights Briefing, Product Designer): a lead in the text colour and a
 * muted rest, one paragraph. Pure: the view renders the two strings.
 *
 * Honest numbers: the lead is the range headline (`rangeSentence`), so its total and percent are the
 * Daily reach tile's (same `RangeSummary`, same floor, `PERCENT_MIN_BASE`). Partial totals name their
 * dates and never compare (unless `COMPARE_REPORTED_DAYS`). The rest names the top post only when it
 * clearly drove a rise the lead states (`jumpDriver`, `DRIVER_RULE`); it holds no number. Nothing here
 * reads followers or audience, so accounts under 100 followers get the same sentence.
 */

import { briefingOneReel } from "./copy";
import { jumpDriver, type BriefingPost } from "./insights-briefing";
import { rangeSentence } from "./insights-coverage";
import type { RangeSummary } from "./week-rows";

export type InsightsSentence = { lead: string; rest: string | null; driverPostId: string | null };

export function insightsSentence(input: {
  summary: RangeSummary;
  days: number;
  /** Instagram's today (`history.today.day`), for the partial dates. */
  today: string;
  /** The range's posts (the same list "Posts that did the work" ranks). */
  postsInRange: readonly BriefingPost[];
}): InsightsSentence {
  const { summary } = input;
  const lead = rangeSentence(summary, input.days, input.today);
  // The rest explains a rise only when the lead states one: a complete total (or an aligned partial)
  // with a guarded percent. Otherwise the plain summary stands alone.
  const stated = summary.reach != null && (!summary.partial || summary.alignedPrevious) ? summary.reachChangePercent : null;
  const driver = jumpDriver(input.postsInRange, stated);
  return { lead, rest: driver ? briefingOneReel(driver.kind, driver.caption) : null, driverPostId: driver?.id ?? null };
}
