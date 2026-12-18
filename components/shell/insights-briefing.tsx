"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Chart, DescriptionList, Media, Meter, SegmentedControl, Sheet, cardTitleClasses } from "@/components/wmds";
import {
  AGE_GENDER_TITLE,
  ALL_CITIES,
  ALL_CITIES_TITLE,
  AUDIENCE_NOT_AVAILABLE,
  AUDIENCE_NOT_AVAILABLE_BODY,
  AUDIENCE_UNDER_100_BODY,
  POSTS_SORT,
  POSTS_SORT_LABEL,
  POSTS_WORK_SHARES_LINE,
  POSTS_WORK_TITLE,
  POSTS_WORK_UNIT,
  postsWorkNone,
  sharesPerThousand,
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
  postTileTimes,
  whoSawFollowers,
  whoSawNotFollowing,
  womenShare,
} from "@/lib/copy";
import { formatCount } from "@/lib/engagement";
import { compactCount } from "@/lib/kit-layout";
import { TYPICAL_MIN_POSTS, cutCaption, largestAgeBand, postKindLabel, postTileDetail, timesTypical, topPosts, type BriefingPost, type PostSort, type TypicalBasis } from "@/lib/insights-briefing";
import { publicObjectUrl } from "@/lib/r2";
import type { ReachFollowType } from "@/lib/reach-follow-type";
import { whoSawView } from "@/lib/spread-line";
import { Clapperboard, GalleryHorizontalEnd, Image as ImageIcon, Share2 } from "lucide-react";
import { kindWord } from "@/lib/shell-today";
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
  typicalPosts,
}: {
  series: readonly ReachPoint[];
  posts: readonly BriefingPost[];
  typicalReach: number | null;
  /** How many posts `typicalReach` is the median of: under TYPICAL_MIN_POSTS the caption has no multiple. */
  typicalPosts: number;
}) {
  const best = series.reduce<ReachPoint | null>((top, p) => (p.reach != null && (top == null || p.reach > top.reach!) ? p : top), null);
  if (!best || best.reach == null || best.reach <= 0) return null;
  const day = utcMonthDay(best.day);
  const post = posts
    .filter((p) => p.posted_at.slice(0, 10) === best.day && p.reach != null)
    .sort((a, b) => b.reach! - a.reach!)[0];
  const caption = post ? cutCaption(post.caption) : null;
  const times = post && typicalPosts >= TYPICAL_MIN_POSTS ? timesTypical(post.reach, typicalReach) : null;
  const line =
    post && caption
      ? bestDayCaption(day, caption, postKindLabel(post), formatCount(post.reach!), times)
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

/** The picture-failed frame: WMDS Media's tinted box with the post type's icon (never an empty frame). */
function PostTypeIcon({ post }: { post: BriefingPost }) {
  const kind = kindWord(post);
  const Icon = kind === "Reel" ? Clapperboard : kind === "carousel" ? GalleryHorizontalEnd : ImageIcon;
  return (
    <span className="flex size-full items-center justify-center bg-muted-surface text-muted">
      <Icon aria-hidden className="size-6" strokeWidth={1.75} />
    </span>
  );
}

/** The small line under a tile's number (null: the number alone; see `postTileDetail`). */
function tileDetail(post: BriefingPost, sort: PostSort, typical: TypicalBasis): string | null {
  const d = postTileDetail(post, sort, typical);
  return d == null ? null : d.kind === "shares" ? sharesPerThousand(d.ratio) : postTileTimes(d.times);
}

/**
 * Row 9: the top five posts in the range as poster tiles (Product Designer's "Posts that did the work"):
 * the rank on the picture's top left, the number in serif over the picture's foot with "3.1× typical"
 * (reach, saves) or "6 per 1,000 reached" (shares) under it, then the caption (two lines) and the type.
 * A post with no number for the sort is left out of it, never ranked as 0. The picture is the stored
 * cover (Reels: Instagram's cover; carousels: the first frame); missing or failing to load, WMDS Media
 * shows its tinted frame with the post type's icon. Left out when the range has no post.
 */
export function PostsWork({
  posts,
  typicalReach,
  typicalSaves,
}: {
  posts: readonly BriefingPost[];
  /** Typical reach / saves and how many posts each is the median of (no "× typical" under five). */
  typicalReach: TypicalBasis;
  typicalSaves: TypicalBasis;
}) {
  const [sort, setSort] = useState<PostSort>("reach");
  const top = topPosts(posts, sort);
  if (posts.length === 0) return null;
  const typical: TypicalBasis = sort === "reach" ? typicalReach : sort === "saves" ? typicalSaves : { value: null, posts: 0 };
  const word = POSTS_SORT[sort].toLowerCase();
  const details = top.map((post) => tileDetail(post, sort, typical));
  // The second sentence explains the small line; when no tile shows one, the line is just "Ranked by …".
  const line = !details.some(Boolean)
    ? postsWorkLine(word, null)
    : sort === "shares"
      ? POSTS_WORK_SHARES_LINE
      : postsWorkLine(word, typical.value != null ? compactCount(typical.value) : null);
  return (
    <Card as="section" variant="outlined" shape="rounded" aria-labelledby="posts-work" className="min-w-0">
      <Card.Body>
        <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="posts-work" className={cardTitleClasses}>
                {POSTS_WORK_TITLE}
              </h2>
              <p data-posts-work-line="" className="type-supporting text-muted">
                {top.length > 0 ? line : postsWorkNone(word)}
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
          {top.length > 0 ? (
            <ol className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-3 xl:grid-cols-5">
              {top.map((post, i) => (
                <PostTile key={post.id} post={post} rank={i + 1} sort={sort} detail={details[i] ?? null} />
              ))}
            </ol>
          ) : null}
        </div>
      </Card.Body>
    </Card>
  );
}

/**
 * The scrim behind a tile's number: two layers of WMDS overlay (50% black on the light themes; one layer
 * tops out at 3.95:1 under white text on a white picture). Measured on a pure white picture
 * (artifacts/insights-posts-work/scrim.mjs): over 3:1 at the top of the number, over 4.5:1 at the detail line.
 */
const TILE_SCRIM =
  "bg-[linear-gradient(to_top,var(--color-overlay),var(--color-overlay)_45%,transparent),linear-gradient(to_top,var(--color-overlay),transparent)]";

/**
 * One poster tile. On a picture the number and detail are white over a dark scrim (WMDS overlay colour);
 * when the cover is missing or fails to load (WMDS Media shows the tinted frame with the type glyph),
 * there is no scrim: the number in ink, the detail muted, same place.
 */
function PostTile({ post, rank, sort, detail }: { post: BriefingPost; rank: number; sort: PostSort; detail: string | null }) {
  const src = publicObjectUrl(post.r2_key) || undefined;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = src == null || failedSrc === src;
  const frame = useRef<HTMLDivElement>(null);
  // A server-rendered picture can fail before hydration, when onError is not yet attached: check on mount
  // (no <img> left means Media already swapped in its fallback; a complete <img> with no width failed).
  useEffect(() => {
    if (src == null) return;
    const img = frame.current?.querySelector("img");
    if (!img || (img.complete && img.naturalWidth === 0)) setFailedSrc(src);
  }, [src]);
  return (
    <li data-post-tile="" data-picture={failed ? "failed" : "shown"} className="flex min-w-0 flex-col gap-2">
      <div ref={frame} className="relative min-w-0">
        <Media
          src={src}
          alt=""
          ratio="4/5"
          radius="md"
          fallback={<PostTypeIcon post={post} />}
          onError={() => setFailedSrc(src ?? null)}
        />
        <Badge size="sm" className="absolute left-2 top-2">
          #{rank}
        </Badge>
        <div
          data-tile-foot=""
          className={`absolute inset-x-0 bottom-0 flex flex-col gap-0.5 rounded-b-[var(--radius-surface-md)] px-3 pb-3 pt-10 ${
            failed ? "text-fg" : `${TILE_SCRIM} text-on-accent`
          }`}
        >
          <p className="type-display-3 font-normal leading-none [font-family:var(--font-serif)] [--font-display-weight:400]">
            {compactCount(post[sort]!)}
            <span className="sr-only"> {POSTS_WORK_UNIT[sort]}</span>
          </p>
          {detail ? <p className={`type-caption ${failed ? "text-muted" : ""}`}>{detail}</p> : null}
        </div>
      </div>
      {post.caption?.trim() ? <p className="type-label line-clamp-2 text-fg [overflow-wrap:anywhere]">{post.caption}</p> : null}
      <p className="type-caption text-muted">{postKindLabel(post)}</p>
    </li>
  );
}
