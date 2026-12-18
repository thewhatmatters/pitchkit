"use client";

import { Lock } from "lucide-react";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/wmds";
import {
  SHELL_PRO_TAG,
  WEEK_BEFORE_HISTORY,
  WEEK_NO_DATA,
  TODAY_PENDING_LABEL,
  WEEKS_COL_ENGAGEMENT,
  WEEKS_COL_FOLLOWERS,
  WEEKS_COL_POSTS,
  WEEKS_COL_REACH,
  WEEKS_COL_WEEK,
  WEEKS_EMPTY,
  WEEKS_REACH_NOTE,
  WEEKS_TITLE,
  WEEKS_TODAY,
  weeksRowMeta,
} from "@/lib/copy";
import { weekReachCaption, weekReachCell } from "@/lib/insights-coverage";
import { formatEngagementRate } from "@/lib/engagement";
import { compactCount } from "@/lib/kit-layout";
import type { TodayState, WeekRow } from "@/lib/week-rows";

const dash = "—";
const reach = (row: WeekRow) => (row.reach != null ? compactCount(row.reach) : dash);
// New followers in the week: a count of follows (Instagram has no unfollows), never a signed change.
const followers = (row: WeekRow) => (row.newFollowers != null ? compactCount(row.newFollowers) : dash);
const rate = (row: WeekRow) => (row.engagementRate != null ? formatEngagementRate(row.engagementRate) : dash);
// Phones: no dashes in the line under the week; a part with no value is left out.
const followersOrNull = (row: WeekRow) => (row.newFollowers != null ? compactCount(row.newFollowers) : null);
const rateOrNull = (row: WeekRow) => (row.engagementRate != null ? formatEngagementRate(row.engagementRate) : null);

/** The Daily reach cell: the sum of the days we have plus its note; Gathering data; or a dash read as "No data". */
function ReachCell({ row }: { row: WeekRow }) {
  const cell = weekReachCell(row);
  if (cell.kind === "pending") {
    return (
      <Badge status="active" dot size="sm">
        {TODAY_PENDING_LABEL}
      </Badge>
    );
  }
  if (cell.kind === "none" || cell.kind === "before") {
    return (
      <>
        <span aria-hidden>{dash}</span>
        <span className="sr-only">{cell.kind === "before" ? WEEK_BEFORE_HISTORY : WEEK_NO_DATA}</span>
      </>
    );
  }
  return (
    <>
      {cell.value}
      {cell.note ? <span className="type-caption text-muted">{` · ${cell.note}`}</span> : null}
    </>
  );
}

/**
 * The week table: a section that mounts under Insights (History option 2). Table from md; a stacked
 * list on phones (the artboard). Every range is open to everyone: no Pro line under it.
 */
export function WeekTable({
  weeks,
  today,
  showFollowers = true,
}: {
  weeks: WeekRow[];
  /** False under 100 followers: Instagram sends no follower numbers, so the column is left out (not dashes). */
  showFollowers?: boolean;
  /** While today's numbers are still coming in, a Today row leads the table saying so (weeks end before today). */
  today?: TodayState | null;
}) {
  const pending = today?.reachPending ? today : null;
  return (
    <div className="col-span-full flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="weeks-title" className="type-heading-5 text-fg">
          {WEEKS_TITLE}
        </h2>
        <p className="type-supporting text-muted">{WEEKS_REACH_NOTE}</p>
      </div>
      {weeks.length === 0 ? (
        <p className="type-supporting text-muted">{WEEKS_EMPTY}</p>
      ) : (
        <>
          <div className="max-md:hidden">
            <Table aria-labelledby="weeks-title" rules="rows">
              <TableHeader>
                <TableRow>
                  <TableHead>{WEEKS_COL_WEEK}</TableHead>
                  <TableHead>{WEEKS_COL_REACH}</TableHead>
                  <TableHead>{WEEKS_COL_POSTS}</TableHead>
                  {showFollowers ? <TableHead>{WEEKS_COL_FOLLOWERS}</TableHead> : null}
                  <TableHead>{WEEKS_COL_ENGAGEMENT}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending ? (
                  <TableRow data-today-pending="">
                    <TableCell>{WEEKS_TODAY}</TableCell>
                    <TableCell>
                      <Badge status="active" dot size="sm">
                        {TODAY_PENDING_LABEL}
                      </Badge>
                    </TableCell>
                    <TableCell>{pending.posts}</TableCell>
                    {showFollowers ? <TableCell>{dash}</TableCell> : null}
                    <TableCell>{dash}</TableCell>
                  </TableRow>
                ) : null}
                {weeks.map((row) => (
                  <TableRow key={row.from}>
                    <TableCell>{row.label}</TableCell>
                    <TableCell>
                      <ReachCell row={row} />
                    </TableCell>
                    <TableCell>{row.posts}</TableCell>
                    {showFollowers ? <TableCell>{followers(row)}</TableCell> : null}
                    <TableCell>{rate(row)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="flex flex-col border-t border-border md:hidden">
            {pending ? (
              <li data-today-pending="" className="flex items-center justify-between gap-4 border-b border-border py-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="type-label text-fg">{WEEKS_TODAY}</span>
                  <span className="type-caption text-muted">{weeksRowMeta(pending.posts, null, null)}</span>
                </div>
                <Badge status="active" dot size="sm" className="shrink-0">
                  {TODAY_PENDING_LABEL}
                </Badge>
              </li>
            ) : null}
            {weeks.map((row) => (
              <li key={row.from} className="flex items-center justify-between gap-4 border-b border-border py-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="type-label text-fg">{row.label}</span>
                  <span className="type-caption text-muted">
                    {weeksRowMeta(row.posts, followersOrNull(row), rateOrNull(row))}
                  </span>
                </div>
                {row.pendingOnly ? (
                  <Badge status="active" dot size="sm" className="shrink-0">
                    {TODAY_PENDING_LABEL}
                  </Badge>
                ) : row.reach != null ? (
                  <div className="flex shrink-0 flex-col items-end text-end">
                    <span className="type-heading-3 font-serif font-normal text-fg">{reach(row)}</span>
                    <span className="type-caption text-muted">{weekReachCaption(row)}</span>
                  </div>
                ) : null /* No reach value (only gap days, or before the history): the reach part is left out. */}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** A display-only Pro line (lock, sentence, Pro tag): the range note and the Pitches note share it. */
export function ProNote({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2 type-supporting text-muted">
      <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
      <Badge variant="neutral" emphasis="outline" size="sm" mono className="ms-auto shrink-0">
        {SHELL_PRO_TAG}
      </Badge>
    </p>
  );
}
