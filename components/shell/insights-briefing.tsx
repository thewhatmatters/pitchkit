"use client";

import { useState } from "react";
import { Badge, Button, Card, Chart, DescriptionList, Meter, SegmentedControl, Sheet, cardTitleClasses } from "@/components/wmds";
import {
  AGE_GENDER_TITLE,
  ALL_CITIES,
  ALL_CITIES_TITLE,
  AUDIENCE_NOT_AVAILABLE,
  AUDIENCE_NOT_AVAILABLE_BODY,
  AUDIENCE_UNDER_100_BODY,
  POSTS_SORT,
  POSTS_SORT_LABEL,
  POSTS_WORK_TITLE,
  TOP_CITIES_TITLE,
  TOP_COUNTRIES_TITLE,
  WHO_SAW_LINE,
  WHO_SAW_SMALL_BASE,
  WHO_SAW_TITLE,
  WHO_SAW_WINDOW,
  ageHalfLine,
  ageLargestLine,
  bestDayCaption,
  bestDayPlain,
  menShare,
  postsWorkLine,
  timesTypical as timesTypicalWords,
  whoSawFollowers,
  whoSawNotFollowing,
  womenShare,
} from "@/lib/copy";
import { formatCount } from "@/lib/engagement";
import { compactCount } from "@/lib/kit-layout";
import { cutCaption, largestAgeBand, postKindLabel, timesTypical, topPosts, type BriefingPost, type PostSort } from "@/lib/insights-briefing";
import { publicObjectUrl } from "@/lib/r2";
import type { ReachFollowType } from "@/lib/reach-follow-type";
import { whoSawView } from "@/lib/spread-line";
import { Share2 } from "lucide-react";
import type { ReachPoint } from "@/lib/reach-series";
import { utcMonthDay } from "@/lib/date-format";

type Share = { label: string; percent: number };

function BriefCard({ title, end, children }: { title: string; end?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card as="section" variant="outlined" shape="rounded" className="min-w-0 min-[1280px]:flex-1 min-[1280px]:basis-0" aria-label={title}>
      {/* The end item (All cities, "64% women") sits in the title's row, on its line: the WMDS header
          row tops-aligns its end slot, which put a 44px button's label lower. */}
      <Card.Header
        start={
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className={cardTitleClasses}>{title}</h2>
            {/* Negative block margin: a 44px button keeps its hit area without making the row taller. */}
            {end ? <div className="-my-3 flex items-center">{end}</div> : null}
          </div>
        }
      />
      <Card.Body>
        <div className="flex min-w-0 flex-col gap-3 px-4 pb-4">{children}</div>
      </Card.Body>
    </Card>
  );
}

/** Under 100 followers Instagram sends no demographics; otherwise the engagement wording stays. */
function NotAvailable({ under100 = false }: { under100?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <Badge variant="neutral" emphasis="muted" size="sm" className="w-fit">
        {AUDIENCE_NOT_AVAILABLE}
      </Badge>
      <p className="type-supporting text-muted">{under100 ? AUDIENCE_UNDER_100_BODY : AUDIENCE_NOT_AVAILABLE_BODY}</p>
    </div>
  );
}

/** Row 4's caption: the best day of the series, with its post when one was posted that day. */
export function BestDayLine({
  series,
  posts,
  typicalReach,
}: {
  series: readonly ReachPoint[];
  posts: readonly BriefingPost[];
  typicalReach: number | null;
}) {
  const best = series.reduce<ReachPoint | null>((top, p) => (p.reach != null && (top == null || p.reach > top.reach!) ? p : top), null);
  if (!best || best.reach == null || best.reach <= 0) return null;
  const day = utcMonthDay(best.day);
  const post = posts
    .filter((p) => p.posted_at.slice(0, 10) === best.day && p.reach != null)
    .sort((a, b) => b.reach! - a.reach!)[0];
  const caption = post ? cutCaption(post.caption) : null;
  const times = post ? timesTypical(post.reach, typicalReach) : null;
  const line =
    post && caption && times
      ? bestDayCaption(day, caption, postKindLabel(post), formatCount(post.reach!), `${times}×`)
      : bestDayPlain(day, formatCount(best.reach));
  return <p className="type-supporting text-muted [overflow-wrap:anywhere]">{line}</p>;
}

/**
 * Row 6: Instagram's own 28-day split of accounts reached (`reach` by `follow_type`): the share that
 * doesn't follow, and both counts as Instagram sends them. Nothing derived from other windows.
 * Left out without data (under 100 followers Instagram sends none) or when the split is stale.
 */
export function WhoSawCard({ split }: { split: ReachFollowType | null }) {
  const view = whoSawView(split);
  if (!view) return null;
  const end = <span className="type-supporting text-muted">{WHO_SAW_WINDOW}</span>;
  if (view.kind === "counts") {
    // Small base: the two counts as Instagram sends them and why there is no percent; nothing that
    // reads as a share (no percent, no Meter, no "brands pay extra" line).
    return (
      <BriefCard title={WHO_SAW_TITLE} end={end}>
        <div data-who-saw="counts">
          {/* Counts on the right (layout only: the value cell is a flex row). */}
          <DescriptionList aria-label={WHO_SAW_TITLE} className="[&_dd]:justify-end [&_dd]:tabular-nums">
            <DescriptionList.Item name={WHO_SAW_SMALL_BASE.notFollowing}>{formatCount(view.notFollowing)}</DescriptionList.Item>
            <DescriptionList.Item name={WHO_SAW_SMALL_BASE.followers}>{formatCount(view.followers)}</DescriptionList.Item>
          </DescriptionList>
        </div>
        <p className="type-supporting text-muted">{WHO_SAW_SMALL_BASE.helper}</p>
      </BriefCard>
    );
  }
  return (
    <BriefCard title={WHO_SAW_TITLE} end={end}>
      <p data-who-saw="share" className="type-display-2 font-normal text-fg [font-family:var(--font-serif)]">{view.percent}%</p>
      <p className="type-supporting text-muted">{WHO_SAW_LINE}</p>
      <Meter value={view.percent} tone="neutral" size="md" aria-hidden />
      <div className="flex flex-wrap justify-between gap-2 type-caption text-muted">
        <span>{whoSawNotFollowing(compactCount(view.notFollowing))}</span>
        <span>{whoSawFollowers(compactCount(view.followers))}</span>
      </div>
    </BriefCard>
  );
}

/**
 * The shares line under the sentence (spec "Spread line"): a decorative share badge and one
 * paragraph. WMDS Badge `iconOnly` is the round icon badge (24px at `md`; the spec draws 36px).
 */
export function SpreadLine({ text, muted = false }: { text: string; muted?: boolean }) {
  return (
    <div data-spread-line="" className={`flex min-w-0 items-start gap-3 ${muted ? "opacity-60" : ""}`}>
      <span aria-hidden className="flex h-[1.5em] shrink-0 items-center type-body lg:type-large">
        <Badge iconOnly size="md" emphasis="outline" icon={<Share2 />} />
      </span>
      <p className="min-w-0 type-body text-fg text-pretty [overflow-wrap:anywhere] lg:type-large">{text}</p>
    </div>
  );
}

const bars = (rows: readonly Share[]) =>
  rows.map((r) => ({ label: r.label.split(",")[0]!.trim(), value: r.percent, valueLabel: `${Math.round(r.percent)}%` }));

/** Row 7: top five cities, all of them in a Sheet. */
export function TopCitiesCard({ city, country, under100 = false }: { city: readonly Share[]; country: readonly Share[]; under100?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <BriefCard
      title={TOP_CITIES_TITLE}
      end={
        city.length > 5 || (city.length > 0 && country.length > 0) ? (
          <Button role="ghost" size="md" onClick={() => setOpen(true)}>
            {ALL_CITIES}
          </Button>
        ) : undefined
      }
    >
      {city.length === 0 ? (
        <NotAvailable under100={under100} />
      ) : (
        <Chart.RankedBars aria-label={TOP_CITIES_TITLE} items={bars(city.slice(0, 5))} animate="none" />
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <Sheet.Content side="end" size="md" title={ALL_CITIES_TITLE}>
          <div className="flex flex-col gap-6">
            <Chart.RankedBars aria-label={ALL_CITIES_TITLE} items={bars(city)} animate="none" />
            {country.length > 0 ? (
              <section className="flex flex-col gap-3" aria-label={TOP_COUNTRIES_TITLE}>
                <h3 className="type-label text-fg">{TOP_COUNTRIES_TITLE}</h3>
                <Chart.RankedBars aria-label={TOP_COUNTRIES_TITLE} items={bars(country)} animate="none" />
              </section>
            ) : null}
          </div>
        </Sheet.Content>
      </Sheet>
    </BriefCard>
  );
}

/** Row 8: age bands, the women / men share, one line about the largest band. */
export function AgeGenderCard({ age, gender, under100 = false }: { age: readonly Share[]; gender: readonly Share[]; under100?: boolean }) {
  const women = gender.find((g) => g.label === "F");
  const men = gender.find((g) => g.label === "M");
  const share = women ? womenShare(Math.round(women.percent)) : men ? menShare(Math.round(men.percent)) : null;
  const largest = largestAgeBand(age);
  const ordered = [...age].sort((a, b) => a.label.localeCompare(b.label)).slice(0, 5);
  return (
    <BriefCard title={AGE_GENDER_TITLE} end={share && age.length > 0 ? <span className="type-supporting text-muted">{share}</span> : undefined}>
      {age.length === 0 ? (
        <NotAvailable under100={under100} />
      ) : (
        <>
          <Chart.RankedBars aria-label={AGE_GENDER_TITLE} items={bars(ordered).map((b) => ({ ...b, label: b.label.replace("-", "–") }))} animate="none" />
          {largest ? (
            <p className="type-supporting text-muted">
              {largest.half ? ageHalfLine(largest.band) : ageLargestLine(largest.percent, largest.band)}
            </p>
          ) : null}
        </>
      )}
    </BriefCard>
  );
}

const SORTS: PostSort[] = ["reach", "saves", "shares"];

/** Row 9: the top five posts in the range as poster tiles. Left out when the range has none. */
export function PostsWork({
  posts,
  typicalReach,
  typicalSaves,
}: {
  posts: readonly BriefingPost[];
  typicalReach: number | null;
  typicalSaves: number | null;
}) {
  const [sort, setSort] = useState<PostSort>("reach");
  const top = topPosts(posts, sort);
  if (topPosts(posts, "reach").length === 0 && top.length === 0) return null;
  const typical = sort === "reach" ? typicalReach : sort === "saves" ? typicalSaves : null;
  return (
    <section aria-labelledby="posts-work" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="posts-work" className={cardTitleClasses}>
            {POSTS_WORK_TITLE}
          </h2>
          <p className="type-supporting text-muted">
            {postsWorkLine(POSTS_SORT[sort].toLowerCase(), typical != null ? compactCount(typical) : null)}
          </p>
        </div>
        <SegmentedControl
          aria-label={POSTS_SORT_LABEL}
          size="md"
          value={sort}
          onValueChange={(v) => {
            if (SORTS.includes(v as PostSort)) setSort(v as PostSort);
          }}
        >
          {SORTS.map((s) => (
            <SegmentedControl.Item key={s} value={s}>
              {POSTS_SORT[s]}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl>
      </div>
      <ol className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {top.map((post, i) => {
          const times = timesTypical(post[sort], typical);
          return (
            <li key={post.id} className="flex min-w-0 flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <Badge size="sm">#{i + 1}</Badge>
                <span className="type-heading-3 font-normal text-fg [font-family:var(--font-serif)]">{compactCount(post[sort]!)}</span>
              </div>
              <img src={publicObjectUrl(post.r2_key)} alt="" className="aspect-[4/5] w-full rounded-[var(--radius-surface-sm)] object-cover" />
              {times ? <p className="type-caption text-fg">{timesTypicalWords(times)}</p> : null}
              <p className="type-caption line-clamp-2 text-muted [overflow-wrap:anywhere]">{post.caption ?? ""}</p>
              <p className="type-caption text-muted">{postKindLabel(post)}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
