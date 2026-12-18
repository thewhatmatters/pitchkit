"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link2, TrendingUp } from "lucide-react";
import { Avatar, Carousel } from "@/components/wmds";
import {
  CONNECT_CAROUSEL_LABEL,
  CONNECT_CAROUSEL_NEXT,
  CONNECT_CAROUSEL_PREV,
  CONNECT_SLIDE_ART,
  CONNECT_SLIDES,
} from "@/lib/copy";

/**
 * Desktop slide: 248px tall, the copy column 176px beside the art; slides 1 and 2 bleed their card off the
 * slide's right and bottom edges below its last row (nothing sliced); slide 3's pitch rows end 16px inside
 * the slide's right edge, fully rounded. Phone slide: copy on top, then the art card, 16px inside the
 * slide on both sides with rounded corners, ending inside the slide with its own bottom padding and 16px
 * of slide below it, so no row or tile is ever cut; the slide is as tall as its tallest sibling and the
 * card sits on its bottom padding (`mt-auto`).
 */
/** `contain: inline-size` keeps the phone slide's text out of the row's max-content width (WebKit sized the
 * row by the unwrapped copy, so the row scrolled past the last slide and Next never reached its end). */
const SLIDE_CLASS = "flex h-full flex-col gap-2.5 overflow-hidden rounded-2xl py-4 [contain:inline-size]";
const SLIDE_DESKTOP_CLASS = "relative h-[248px] overflow-hidden rounded-2xl";
const SLIDE_COPY_CLASS = "flex flex-col gap-0.5 px-4";
const SLIDE_COPY_DESKTOP_CLASS = "absolute left-6 top-6 flex w-[176px] flex-col gap-2";
const SLIDE_TITLE_CLASS = "text-base font-semibold leading-normal text-fg";
const SLIDE_TITLE_DESKTOP_CLASS = "text-lg font-semibold leading-tight text-fg";
const SLIDE_BODY_CLASS = "text-[13px] leading-[1.4] text-muted";
const SLIDE_BODY_DESKTOP_CLASS = "text-sm leading-[1.45] text-muted";
/** Phone art: 16px in from both edges of the slide. Desktop: from 222px, 34px down. */
const ART_CLASS = "mx-4";
const ART_DESKTOP_CLASS = "absolute left-[222px] top-[34px] w-[278px]";
/**
 * Slide 3 at desktop: the pitch rows end 16px inside the 504px slide (212 + 276 = 488), 12px after the copy
 * column, so each row's offer still fits on one line.
 */
const PITCH_ART_DESKTOP_CLASS = "absolute left-[212px] top-[34px] w-[276px]";
const ART_SHADOW = "shadow-[0_10px_30px_rgba(27,27,27,0.12)]";
/** Phones show the first two rates and the first two pitches: the rows that fit above the card's bottom padding. */
const PHONE_ROWS = 2;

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

/**
 * Slide 1 art: a mini kit card (avatar, serif name, 3 stats, top-3 cities) and "Updated today". Phones
 * show the name row and the three tiles (whole tiles, normal padding under them); the cities show at
 * desktop widths only.
 */
function LiveNumbersArt({ desktop }: { desktop: boolean }) {
  const art = CONNECT_SLIDE_ART;
  return (
    <>
      <div
        className={`${desktop ? `${ART_DESKTOP_CLASS} h-[240px] gap-3 rounded-tl-[14px] p-4` : `${ART_CLASS} gap-2.5 rounded-xl p-3`} flex flex-col bg-surface ${ART_SHADOW}`}
      >
        <div className="flex items-center gap-2.5">
          <Avatar name={art.creator.name} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-serif text-[15px] leading-[1.2] text-fg">{art.creator.name}</span>
            {desktop ? <span className="text-[11px] text-muted">{art.creator.handle}</span> : null}
          </div>
          {desktop ? null : <UpdatedChip />}
        </div>
        {/* Each label on one line at 1440 and 390 ("Typical reach" wrapped in the 77px desktop tile): a
            tighter gap and side padding, never smaller type (10.5px is the art's smallest step). */}
        <div className="grid grid-cols-3 gap-1.5">
          {art.stats.map((stat) => (
            <div key={stat.label} className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-muted-surface px-1.5 py-2">
              <span className="text-[15px] font-semibold tabular-nums text-fg">{stat.value}</span>
              <span data-connect-stat-label="" className="whitespace-nowrap text-[10.5px] text-muted">{stat.label}</span>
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

/** Slide 2 art: a Rates card with 4 rows (2 on phones, the last without its rule). */
function RatesArt({ desktop }: { desktop: boolean }) {
  const art = CONNECT_SLIDE_ART;
  const rates = desktop ? art.rates : art.rates.slice(0, PHONE_ROWS);
  return (
    <div
      className={`${desktop ? `${ART_DESKTOP_CLASS} h-[240px] rounded-tl-[14px] p-4` : `${ART_CLASS} rounded-xl p-3`} flex flex-col gap-1 bg-surface ${ART_SHADOW}`}
    >
      <span className="pb-1 text-sm font-semibold text-fg">{art.ratesTitle}</span>
      {rates.map((rate) => (
        <div key={rate.name} className={`flex items-center justify-between py-1.5 ${desktop ? "border-b border-border" : "not-last:border-b not-last:border-border"}`}>
          <span className="text-[12.5px] text-muted">{rate.name}</span>
          <span className="text-[12.5px] font-semibold tabular-nums text-fg">{rate.price}</span>
        </div>
      ))}
    </div>
  );
}

/** Slide 3 art: 3 pitch rows (brand, offer · price, status); 2 on phones. */
function PitchLinksArt({ desktop }: { desktop: boolean }) {
  const pitches = desktop ? CONNECT_SLIDE_ART.pitches : CONNECT_SLIDE_ART.pitches.slice(0, PHONE_ROWS);
  return (
    <div className={`${desktop ? PITCH_ART_DESKTOP_CLASS : ART_CLASS} flex flex-col gap-2.5`}>
      {pitches.map((pitch) => (
        <div key={pitch.brand} className="flex items-center gap-2.5 rounded-xl bg-surface p-3 shadow-[0_6px_20px_rgba(27,27,27,0.08)]">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill text-fg">
            <Link2 className="size-4" strokeWidth={2} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] font-semibold text-fg">{pitch.brand}</span>
            <span className="text-xs text-muted">{pitch.offer}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-xs text-muted">{pitch.status}</span>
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
 * Slide width as a share of the carousel row (panel minus its left inset): 504px of 568 on the 600px
 * desktop panel and 343px of 370 on a 390px phone, then the gap (24px / 16px) and a 40px / 11px peek of the next slide, as before.
 */
const SLIDE_WIDTH = { base: 92.75, sm: 88.75 };

/**
 * WMDS Carousel row inside the panel: starts at the panel inset and runs to the panel's right edge so
 * the next slide peeks, clipped by the carousel's own viewport at that edge. The root's width is the
 * panel minus its left inset (never `w-full` plus a margin: that overhangs the scrolling dialog body and
 * gives the panel a sideways scrollbar). The footer (scrubber, "1 of 3", Previous / Next) keeps the
 * panel's right inset. Layout only.
 */
const CAROUSEL_CLASS = [
  "ml-5 w-[calc(100%-1.25rem)]! sm:ml-8 sm:w-[calc(100%-2rem)]!",
  // Desktop: 12px between the slides and the controls row.
  "sm:[&>div:first-child]:mb-3",
  "[&_[data-carousel-progress]]:w-24! sm:[&_[data-carousel-progress]]:w-40!",
  // The root ends at the panel's edge: Previous / Next sit 12px (phones) / 32px (desktop) in from it.
  "[&_[data-carousel-nav]]:me-3 sm:[&_[data-carousel-nav]]:me-8",
].join(" ");

/**
 * A slide shows its copy and art only while at least half of it is in the row: the peeking next slide
 * (40px at 1440, 11px at 390) and the sliver of the one before at the end of the row show their ground
 * and edge, never sliced words. Hidden content is also `inert` and `aria-hidden`, so Tab and a screen
 * reader only meet the slide on screen. It fades in as it passes half way (no fade under reduced motion).
 */
const SLIDE_SHOWN_RATIO = 0.5;
const SLIDE_CONTENT_CLASS = "motion-safe:transition-opacity motion-safe:duration-200";

function useShownSlides(count: number) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<boolean[]>(() => Array.from({ length: count }, (_, i) => i === 0));
  useEffect(() => {
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>("[data-carousel-item]:not([data-carousel-clone])") ?? [])];
    if (items.length === 0) return;
    // No IntersectionObserver: show every slide rather than leave the later ones blank.
    if (typeof IntersectionObserver === "undefined") {
      setShown(Array.from({ length: count }, () => true));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setShown((previous) => {
          const next = [...previous];
          for (const entry of entries) {
            const index = items.indexOf(entry.target as HTMLElement);
            if (index >= 0) next[index] = entry.intersectionRatio >= SLIDE_SHOWN_RATIO;
          }
          return next.every((value, i) => value === previous[i]) ? previous : next;
        });
      },
      { threshold: [0, SLIDE_SHOWN_RATIO, 1] },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [count]);
  return { rootRef, shown };
}

/**
 * The benefit carousel in the Connect Instagram dialog: three slides in the WMDS Carousel (snap, no
 * fade, no autoplay; scrubber at the start and the "1 of 3" counter; it honours reduced motion and its
 * row takes drag, swipe and arrow keys), plus WMDS `controls` Previous / Next, `aria-disabled` at the ends.
 */
export function ConnectBenefitCarousel({ desktop }: { desktop: boolean }) {
  const { rootRef, shown } = useShownSlides(CONNECT_SLIDES.length);
  return (
    <div ref={rootRef} className="relative" data-connect-carousel="">
      <Carousel
        aria-label={CONNECT_CAROUSEL_LABEL}
        itemWidth={SLIDE_WIDTH}
        snap
        fade={false}
        progress="start"
        counter
        controls
        labels={{ previous: CONNECT_CAROUSEL_PREV, next: CONNECT_CAROUSEL_NEXT }}
        className={CAROUSEL_CLASS}
      >
        {CONNECT_SLIDES.map((slide, slideIndex) => {
          const hidden = shown[slideIndex] === false;
          const contentProps = {
            "data-slide-content": hidden ? "hidden" : "shown",
            "aria-hidden": hidden ? true : undefined,
            inert: hidden ? true : undefined,
          } as const;
          const contentClass = `${SLIDE_CONTENT_CLASS} ${hidden ? "opacity-0" : "opacity-100"}`;
          return (
            <Carousel.Item key={slide.title}>
              <div
                data-theme={slideIndex === 0 ? "paper" : undefined}
                className={`${desktop ? SLIDE_DESKTOP_CLASS : SLIDE_CLASS} ${SLIDE_GROUNDS[slideIndex]}`}
              >
                <div {...contentProps} className={`${desktop ? SLIDE_COPY_DESKTOP_CLASS : SLIDE_COPY_CLASS} ${contentClass}`}>
                  <h3 className={desktop ? SLIDE_TITLE_DESKTOP_CLASS : SLIDE_TITLE_CLASS}>{slide.title}</h3>
                  <p className={desktop ? SLIDE_BODY_DESKTOP_CLASS : SLIDE_BODY_CLASS}>
                    {desktop ? slide.body : slide.phoneBody}
                  </p>
                </div>
                <div {...contentProps} aria-hidden="true" className={`${desktop ? "" : "mt-auto"} ${contentClass}`}>
                  {slideArt(slideIndex, desktop)}
                </div>
              </div>
            </Carousel.Item>
          );
        })}
      </Carousel>
    </div>
  );
}
