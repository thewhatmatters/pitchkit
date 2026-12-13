"use client";

import { ArrowRight } from "lucide-react";
import { EngagementRateFormulaTooltip } from "@/components/engagement-rate-info";
import { Button, IconButton, Progress, Stat, TextLink } from "@/components/wmds";
import {
  STAT_ENGAGEMENT,
  TODAY_DO_NEXT,
  TODAY_READING_BODY,
  TODAY_READING_NEXT,
  TODAY_READING_PROGRESS,
  TODAY_SEE_INSIGHTS,
  TODAY_WHILE_READING,
} from "@/lib/copy";
import type { DoNextAction, DoNextRow, TodayNumber, TodayVariant } from "@/lib/shell-today";

/** The four numbers, ruled, two-up on phones. `loading` = Skeleton numbers (first sync, tab loading). */
export function NumbersRow({ numbers, loading = false }: { numbers: TodayNumber[]; loading?: boolean }) {
  return (
    <div data-numbers-row className={`grid grid-cols-2 gap-x-6 gap-y-6 border-y border-border py-6 max-[359px]:grid-cols-1 md:grid-cols-4 lg:grid-cols-2 min-[1200px]:grid-cols-4`}>
      {numbers.map((n) => (
        <Stat
          key={n.label}
          variant="plain"
          size="lg"
          label={n.label}
          value={n.value ?? "—"}
          // The formula tooltip sits on the context line, not the label row, so all four labels and
          // figures share one line (an icon button in the label row makes that row taller).
          context={
            n.label === STAT_ENGAGEMENT && n.value != null ? (
              <span className="inline-flex items-center gap-1">
                {n.context}
                <EngagementRateFormulaTooltip />
              </span>
            ) : (
              (n.context ?? undefined)
            )
          }
          loading={loading}
        />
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
          <li key={row.id} className="flex items-center justify-between gap-4 border-b border-border py-4 last:border-b-0">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="type-label text-fg">{row.title}</h3>
              <p className="type-supporting text-muted">{row.body}</p>
            </div>
            <Button role="outline" size="lg" endIcon={<ArrowRight />} className="max-sm:hidden" onClick={() => onAction(row.id)}>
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

export function TodayView({
  variant,
  sentence,
  rows,
  numbers,
  onAction,
  onSeeInsights,
}: {
  variant: TodayVariant;
  sentence: string;
  rows: DoNextRow[];
  numbers: TodayNumber[];
  onAction: (id: DoNextAction) => void;
  onSeeInsights: () => void;
}) {
  const reading = variant === "reading";
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <ShellSentence>{sentence}</ShellSentence>
        {reading ? (
          <>
            <p className="type-lead max-w-xl text-muted">{TODAY_READING_BODY}</p>
            <Progress label={TODAY_READING_PROGRESS} timeLeft={TODAY_READING_NEXT} className="max-w-xl" />
          </>
        ) : null}
      </div>
      {reading ? (
        <>
          <NumbersRow numbers={numbers} loading />
          <DoNextList title={TODAY_WHILE_READING} rows={rows} onAction={onAction} />
        </>
      ) : (
        <>
          <DoNextList title={TODAY_DO_NEXT} rows={rows} onAction={onAction} />
          <NumbersRow numbers={numbers} />
          <div>
            {/* A text link, so its words start on the column edge with the sentence, Do next and numbers. */}
            <TextLink render={<button type="button" onClick={onSeeInsights} className="inline-flex min-h-11 items-center gap-1" />}>
              {TODAY_SEE_INSIGHTS}
              <ArrowRight aria-hidden className="size-4" />
            </TextLink>
          </div>
        </>
      )}
    </div>
  );
}
