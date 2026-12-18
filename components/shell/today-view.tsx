"use client";

import { ArrowRight } from "lucide-react";
import { DailyReachInfoTooltip, EngagementRateFormulaTooltip } from "@/components/engagement-rate-info";
import { Button, IconButton, Stat } from "@/components/wmds";
import {
  STAT_ENGAGEMENT,
} from "@/lib/copy";
import type { DoNextAction, DoNextRow, TodayNumber } from "@/lib/shell-today";

/** The four numbers, ruled, two-up on phones. `loading` = Skeleton numbers (first sync, tab loading). */
export function NumbersRow({ numbers, loading = false }: { numbers: TodayNumber[]; loading?: boolean }) {
  return (
    <div data-numbers-row className={`grid grid-cols-2 gap-x-6 gap-y-6 border-y border-border py-6 max-[359px]:grid-cols-1 md:grid-cols-4`}>
      {numbers.map((n) => (
        // Refresh: the tile keeps its own size (invisible, so its old number is never shown or read) and
        // WMDS's loading Stat sits over it, so nothing below moves when the numbers return (QA 2026-12-18:
        // the chart jumped 40px / 55px with the shorter loading Stat in the flow).
        <div key={n.label} data-stat-slot="" className="relative min-w-0" aria-busy={loading || undefined}>
        <Stat
          className={loading ? "invisible" : undefined}
          variant="plain"
          size="lg"
          label={n.label}
          value={n.value ?? "—"}
          // The formula tooltip sits on the context line, not the label row, so all four labels and
          // figures share one line (an icon button in the label row makes that row taller).
          context={
            n.detail && n.spoken ? (
              // Like with like: two visible lines read as one sentence (the visible text is hidden from
              // screen readers and `spoken` stands in for both). The comparison in the foreground colour,
              // the dates muted 4px under it, one block (not a second Stat paragraph); the info button
              // ends the dates line without making it taller (its 36px target overhangs by 8px each way).
              <>
                <span aria-hidden data-stat-compare="" className="block text-fg">{n.context}</span>
                <span aria-hidden data-stat-dates="" className="mt-1 flex items-center gap-1 text-muted">
                  <span className="whitespace-nowrap">{n.detail}</span>
                  {n.info === "dailyReach" && n.value != null ? (
                    <span className="-my-2 inline-flex">
                      <DailyReachInfoTooltip />
                    </span>
                  ) : null}
                </span>
                <span className="sr-only">{n.spoken}</span>
              </>
            ) : (n.info === "engagement" || n.label === STAT_ENGAGEMENT) && n.value != null ? (
              <span className="inline-flex items-center gap-1">
                {n.context}
                <EngagementRateFormulaTooltip />
              </span>
            ) : n.info === "dailyReach" && n.value != null ? (
              <span className="inline-flex items-center gap-1">
                {n.context}
                <DailyReachInfoTooltip />
              </span>
            ) : (
              (n.context ?? undefined)
            )
          }
        />
        {loading ? (
          <div className="absolute inset-0 overflow-hidden">
            <Stat variant="plain" size="lg" label={n.label} value="—" loading />
          </div>
        ) : null}
        </div>
      ))}
    </div>
  );
}

/** One serif paragraph (the H1 is the tab name). */
export function ShellSentence({ children }: { children: string }) {
  return <p className="type-display-3 font-normal text-pretty text-fg [--font-display-weight:400]">{children}</p>;
}

export function DoNextList({ title, rows, onAction }: { title: string; rows: DoNextRow[]; onAction: (id: DoNextAction) => void }) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col">
      <h2 className="type-eyebrow pb-3 text-muted">{title}</h2>
      <ul className="flex flex-col border-t border-border">
        {rows.map((row) => (
          // 1024 and up the Do next card sits in the Kit page's 300-320px side column: each row stacks
          // (title and text, then the button under it, left aligned).
          <li
            key={row.id}
            className="flex items-center justify-between gap-4 border-b border-border py-4 last:border-b-0 lg:flex-col lg:items-start lg:gap-3"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="type-label text-fg">{row.title}</h3>
              <p className="type-supporting text-muted">{row.body}</p>
            </div>
            {/* The label stays on one line. */}
            <Button role="outline" size="lg" endIcon={<ArrowRight />} className="shrink-0 whitespace-nowrap max-sm:hidden" onClick={() => onAction(row.id)}>
              {row.action}
            </Button>
            {/* Phones: the artboard's arrow-only row; the name is the action. */}
            <IconButton role="ghost" size="lg" icon={<ArrowRight />} aria-label={row.action} className="sm:hidden" onClick={() => onAction(row.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
