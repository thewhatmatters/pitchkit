"use client";

import { ArrowRight } from "lucide-react";
import {
  DailyReachInfoTooltip,
  EngagementRateFormulaTooltip,
  FollowersInfoTooltip,
  TypicalReachInfoTooltip,
} from "@/components/engagement-rate-info";
import { Button, IconButton, Stat } from "@/components/wmds";
import { INSIGHTS_NUMBERS_LABEL, STAT_ENGAGEMENT } from "@/lib/copy";
import type { DoNextAction, DoNextRow, TodayNumber } from "@/lib/shell-today";

export type NumbersTabs<T extends string> = { value: T; onChange: (value: T) => void; panelId: string };

/** The info button a tile carries (WMDS Stat `action`: the tile's top-end corner, its own Tab stop). */
function tileInfo(n: TodayNumber) {
  if (n.value == null) return undefined;
  if (n.info === "engagement" || n.label === STAT_ENGAGEMENT) return <EngagementRateFormulaTooltip />;
  if (n.info === "dailyReach") return <DailyReachInfoTooltip />;
  if (n.info === "followers" || n.info === "followersNoLine") return <FollowersInfoTooltip line={n.info === "followers"} />;
  if (n.info === "typical") return <TypicalReachInfoTooltip />;
  return undefined;
}

/**
 * The four numbers, ruled, two-up on phones (WMDS Stat.Group). With `tabs`, the tiles flagged `tab`
 * (Daily reach, Followers) are WMDS Stat.Tab: one tablist that switches the chart (`panelId`); the other
 * tiles stay plain. Without `tabs` (under 100 followers, or the new-followers series doesn't cover the
 * range) every tile is plain and there is no tablist. Like with like: the comparison is `context`, the
 * dates `detail` (WMDS: a date range on its own line). `loading` = Skeleton numbers over the tiles.
 */
export function NumbersRow<T extends string>({
  numbers,
  loading = false,
  tabs = null,
}: {
  numbers: TodayNumber[];
  loading?: boolean;
  tabs?: NumbersTabs<T> | null;
}) {
  const tiles = numbers.map((n) => {
    const common = {
      variant: "plain" as const,
      size: "lg" as const,
      label: n.label,
      value: n.value ?? "—",
      context: n.context ?? undefined,
      detail: n.detail ?? undefined,
      action: tileInfo(n),
    };
    return tabs && n.tab ? (
      // 12px under the context so the tab's 2px bar (inside its bottom edge) clears the text on a plain tile.
      <Stat.Tab key={n.label} {...common} className="pb-3" tabValue={n.tab} id={`insights-metric-tab-${n.tab}`} panelId={tabs.panelId} />
    ) : (
      <Stat key={n.label} {...common} />
    );
  });
  return (
    // Refresh: the row keeps its own size (invisible, so its old numbers are never shown or read) and
    // WMDS's loading Stats sit over it, so nothing below moves when the numbers return.
    <div data-numbers-row="" className="relative min-w-0 border-y border-border py-6" aria-busy={loading || undefined}>
      <Stat.Group
        aria-label={INSIGHTS_NUMBERS_LABEL}
        columns={4}
        className={loading ? "invisible" : undefined}
        {...(tabs ? { value: tabs.value, onValueChange: (v: string) => tabs.onChange(v as T) } : {})}
      >
        {tiles}
      </Stat.Group>
      {loading ? (
        <div className="absolute inset-0 overflow-hidden py-6">
          <Stat.Group columns={4}>
            {numbers.map((n) => (
              <Stat key={n.label} variant="plain" size="lg" label={n.label} value="—" loading />
            ))}
          </Stat.Group>
        </div>
      ) : null}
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
