"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Link2, TrendingUp } from "lucide-react";
import { Avatar, Carousel, IconButton } from "@/components/wmds";
import {
  CONNECT_CAROUSEL_LABEL,
  CONNECT_CAROUSEL_NEXT,
  CONNECT_CAROUSEL_PREV,
  CONNECT_SLIDE_ART,
  CONNECT_SLIDES,
} from "@/lib/copy";

/**
 * Slide box: 248px tall on desktop, 196px on phones (180 on short phones). The copy column is 176px
 * beside the art on desktop, full width above it on phones.
 */
const SLIDE_CLASS = "relative h-[196px] overflow-hidden rounded-2xl [@media(max-height:700px)]:h-[180px]";
const SLIDE_DESKTOP_CLASS = "relative h-[248px] overflow-hidden rounded-2xl";
const SLIDE_COPY_CLASS = "absolute inset-x-4 top-4 flex flex-col gap-0.5";
const SLIDE_COPY_DESKTOP_CLASS = "absolute left-6 top-6 flex w-[176px] flex-col gap-2";
const SLIDE_TITLE_CLASS = "text-base font-semibold leading-normal text-fg";
const SLIDE_TITLE_DESKTOP_CLASS = "text-lg font-semibold leading-tight text-fg";
const SLIDE_BODY_CLASS = "text-[13px] leading-[1.4] text-muted";
const SLIDE_BODY_DESKTOP_CLASS = "text-sm leading-[1.45] text-muted";
/** Art bleeds off the slide's right and bottom edges: from 222px on desktop, under the copy on phones. */
const ART_CLASS = "absolute left-4 right-0 top-[88px]";
const ART_DESKTOP_CLASS = "absolute left-[222px] top-[34px] w-[278px]";
const ART_SHADOW = "shadow-[0_10px_30px_rgba(27,27,27,0.12)]";

/** Slide grounds: kit paper (WMDS `paper` theme body), info-muted, success-muted. */
const SLIDE_GROUNDS = ["bg-body", "bg-info-muted", "bg-success-muted"] as const;

function UpdatedChip() {
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-fg">
      <TrendingUp className="size-3.5 text-success" strokeWidth={2} />
      {CONNECT_SLIDE_ART.updated}
    </span>
  );
}

/** Slide 1 art: a mini kit card (avatar, serif name, 3 stats, top-3 cities) and "Updated today". */
function LiveNumbersArt({ desktop }: { desktop: boolean }) {
  const art = CONNECT_SLIDE_ART;
  return (
    <>
      <div
        className={`${desktop ? `${ART_DESKTOP_CLASS} h-[240px] gap-3 rounded-tl-[14px] p-4` : `${ART_CLASS} h-[130px] gap-2.5 rounded-tl-xl p-3`} flex flex-col bg-surface ${ART_SHADOW}`}
      >
        <div className="flex items-center gap-2.5">
          <Avatar name={art.creator.name} src={art.creator.avatar} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-serif text-[15px] leading-[1.2] text-fg">{art.creator.name}</span>
            {desktop ? <span className="text-[11px] text-muted">{art.creator.handle}</span> : null}
          </div>
          {desktop ? null : <UpdatedChip />}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {art.stats.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-0.5 rounded-lg bg-muted-surface p-2">
              <span className="text-[15px] font-semibold tabular-nums text-fg">{stat.value}</span>
              <span className="text-[10.5px] text-muted">{stat.label}</span>
            </div>
          ))}
        </div>
        {desktop ? (
          <div className="flex flex-col gap-1.5">
            {art.cities.map((city) => (
              <div key={city.name} className="flex items-center gap-2">
                <span className="w-[52px] text-[10.5px] text-muted">{city.name}</span>
                <span className="h-1.5 flex-1 rounded-full bg-muted-surface">
                  <span className="block h-1.5 rounded-full bg-fg" style={{ width: `${city.bar}%` }} />
                </span>
                <span className="w-[26px] text-right text-[10.5px] tabular-nums text-fg">{city.share}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {desktop ? (
        <div className="absolute bottom-6 left-6">
          <UpdatedChip />
        </div>
      ) : null}
    </>
  );
}

/** Slide 2 art: a Rates card with 4 rows. */
function RatesArt({ desktop }: { desktop: boolean }) {
  const art = CONNECT_SLIDE_ART;
  return (
    <div
      className={`${desktop ? `${ART_DESKTOP_CLASS} p-4` : `${ART_CLASS} p-3`} flex h-[240px] flex-col gap-1 rounded-tl-[14px] bg-surface ${ART_SHADOW}`}
    >
      <span className="pb-1 text-sm font-semibold text-fg">{art.ratesTitle}</span>
      {art.rates.map((rate) => (
        <div key={rate.name} className="flex items-center justify-between border-b border-border py-1.5">
          <span className="text-[12.5px] text-muted">{rate.name}</span>
          <span className="text-[12.5px] font-semibold tabular-nums text-fg">{rate.price}</span>
        </div>
      ))}
    </div>
  );
}

/** Slide 3 art: 3 pitch rows (brand, offer · price, status). */
function PitchLinksArt({ desktop }: { desktop: boolean }) {
  return (
    <div className={`${desktop ? ART_DESKTOP_CLASS : ART_CLASS} flex flex-col gap-2.5`}>
      {CONNECT_SLIDE_ART.pitches.map((pitch) => (
        <div key={pitch.brand} className="flex items-center gap-3 rounded-l-xl bg-surface p-3 shadow-[0_6px_20px_rgba(27,27,27,0.08)]">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill text-fg">
            <Link2 className="size-4" strokeWidth={2} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] font-semibold text-fg">{pitch.brand}</span>
            <span className="text-xs text-muted">{pitch.offer}</span>
          </span>
          <span className="pr-1 text-xs text-muted">{pitch.status}</span>
        </div>
      ))}
    </div>
  );
}

function slideArt(index: number, desktop: boolean): ReactNode {
  if (index === 0) return <LiveNumbersArt desktop={desktop} />;
  if (index === 1) return <RatesArt desktop={desktop} />;
  return <PitchLinksArt desktop={desktop} />;
}

/**
 * WMDS Carousel row inside the panel: starts at the panel inset and runs to the panel's right edge so
 * the next slide peeks. Its scrubber and "1 of 3" counter share one row (layout only), leaving room on
 * the right for prev/next.
 */
const CAROUSEL_CLASS = [
  "ml-5 grid! grid-cols-[auto_1fr] items-center sm:ml-8 [&>div:first-child]:col-span-2 [&>div:first-child]:min-w-0",
  // Desktop: 12px between the slides and the controls row.
  "sm:[&>div:first-child]:mb-3",
  "[--grid-column-gap:10px] sm:[--grid-column-gap:12px]",
  "[&_[data-carousel-progress]]:w-24! sm:[&_[data-carousel-progress]]:w-40!",
  "[&>[data-carousel-counter]]:mt-0! [&>[data-carousel-counter]]:ml-3 [&>[data-carousel-counter]]:justify-self-start",
].join(" ");

/**
 * The benefit carousel in the Connect Instagram dialog: three slides in the WMDS Carousel (snap, no
 * fade, no autoplay; scrubber at the start and the "1 of 3" counter; it honours reduced motion and its
 * row takes drag, swipe and arrow keys), plus prev/next, `aria-disabled` at the ends.
 */
export function ConnectBenefitCarousel({ desktop }: { desktop: boolean }) {
  const [index, setIndex] = useState(0);
  const total = CONNECT_SLIDES.length;
  const go = (next: number) => setIndex(Math.min(total - 1, Math.max(0, next)));

  return (
    <div className="relative" data-connect-carousel="">
      <Carousel
        aria-label={CONNECT_CAROUSEL_LABEL}
        itemWidth={{ base: 88, sm: 84 }}
        snap
        fade={false}
        progress="start"
        counter
        activeIndex={index}
        onIndexChange={(next) => setIndex(next)}
        className={CAROUSEL_CLASS}
      >
        {CONNECT_SLIDES.map((slide, slideIndex) => (
          <Carousel.Item key={slide.title}>
            <div
              data-theme={slideIndex === 0 ? "paper" : undefined}
              className={`${desktop ? SLIDE_DESKTOP_CLASS : SLIDE_CLASS} ${SLIDE_GROUNDS[slideIndex]}`}
            >
              <div className={desktop ? SLIDE_COPY_DESKTOP_CLASS : SLIDE_COPY_CLASS}>
                <h3 className={desktop ? SLIDE_TITLE_DESKTOP_CLASS : SLIDE_TITLE_CLASS}>{slide.title}</h3>
                <p className={desktop ? SLIDE_BODY_DESKTOP_CLASS : SLIDE_BODY_CLASS}>
                  {desktop ? slide.body : slide.phoneBody}
                </p>
              </div>
              <div aria-hidden="true">{slideArt(slideIndex, desktop)}</div>
            </div>
          </Carousel.Item>
        ))}
      </Carousel>
      <CarouselStepButtons index={index} total={total} desktop={desktop} onStep={(step) => go(index + step)} />
    </div>
  );
}

// TODO(wmds): replace with WMDS Carousel `controls` once released; see thewhatmatters/wmds PR for the Carousel controls gap.
/** Prev/next beside the counter: 40px outlined on desktop (44px hit area), 44px ghost on phones. */
function CarouselStepButtons({
  index,
  total,
  desktop,
  onStep,
}: {
  index: number;
  total: number;
  desktop: boolean;
  onStep: (step: -1 | 1) => void;
}) {
  const role = desktop ? "outline" : "ghost";
  const className = desktop ? undefined : "size-11";
  return (
    <div className="absolute bottom-0 right-3 flex h-11 items-center gap-2 sm:right-8">
      <IconButton
        role={role}
        className={className}
        icon={<ChevronLeft strokeWidth={2} />}
        aria-label={CONNECT_CAROUSEL_PREV}
        title=""
        disabled={index === 0}
        onClick={() => onStep(-1)}
      />
      <IconButton
        role={role}
        className={className}
        icon={<ChevronRight strokeWidth={2} />}
        aria-label={CONNECT_CAROUSEL_NEXT}
        title=""
        disabled={index === total - 1}
        onClick={() => onStep(1)}
      />
    </div>
  );
}
