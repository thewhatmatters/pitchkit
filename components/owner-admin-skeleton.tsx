"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import {
  KIT_PAGE_CLASS,
  KIT_STAT_GRID_CLASS,
  KIT_THEME_GROUND_CLASS,
  OWNER_BAR_CLASS,
  PATTERN_AUDIENCE_SECTION_CLASS,
  PATTERN_AUDIENCE_WELL_CLASS,
} from "@/components/pattern-tokens";
import { Card, Skeleton } from "@/components/wmds";
import { PITCHKIT_OWNER_TITLE } from "@/lib/copy";

const BAR_WIDTHS = ["80%", "52%", "34%", "22%", "12%"] as const;

/** Same resting block as WMDS `Skeleton` (`skeletonHostClasses`), for the server paint. */
const STATIC_RADIUS = {
  none: "rounded-none",
  inner: "rounded-sm",
  element: "rounded-lg",
  container: "rounded-[var(--radius-surface-md)]",
  full: "rounded-full",
} as const;

const noopSubscribe = () => () => {};

/**
 * WMDS `Skeleton` after hydration; a static block of the same shape before it. WMDS picks the
 * shimmer with `useReducedMotion`, which is false on the server, so a reduced-motion visitor would
 * otherwise get a hydration mismatch on every block.
 */
function Bone({ width, height, radius = "container", index, className = "" }: ComponentProps<typeof Skeleton>) {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (hydrated) return <Skeleton width={width} height={height} radius={radius} index={index} className={className} />;
  return (
    <span
      aria-hidden
      className={`block shrink-0 bg-skeleton relative overflow-hidden ${STATIC_RADIUS[radius]} ${className}`}
      style={{ width, height }}
    />
  );
}

/**
 * Decorative owner admin behind the Connect Instagram dialog (signed in by email, Instagram not
 * connected). Mirrors `OwnerPitchKit` edit mode with the same containers from `pattern-tokens` /
 * `KitProfileLayout`; only the leaf content is WMDS `Skeleton`. Inert and hidden from assistive tech:
 * nothing behind the dialog can take focus or be read. The page does not scroll, so it stops after Posts.
 */
export function OwnerAdminSkeleton() {
  let i = 0;
  const next = () => i++;

  return (
    <div
      aria-hidden="true"
      inert
      data-theme="light"
      data-connect-skeleton=""
      className="h-dvh overflow-hidden bg-body"
    >
      {/* Owner bar: same chrome as `owner-pitchkit.tsx`. */}
      <div className="border-b border-border bg-surface pt-[env(safe-area-inset-top,0px)] lg:sticky lg:top-0 lg:z-20">
        <div className={OWNER_BAR_CLASS}>
          <div className="col-span-full flex min-w-0 items-center justify-between gap-4 py-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <h2 className="type-heading-4 text-fg">{PITCHKIT_OWNER_TITLE}</h2>
              <Bone width="min(320px, 52vw)" height={14} radius="inner" index={next()} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden items-center gap-2 lg:flex">
                <Bone width={216} height={40} radius="full" index={next()} />
                <Bone width={104} height={40} radius="element" index={next()} />
                <Bone width={96} height={40} radius="element" index={next()} />
              </div>
              <div className="lg:hidden">
                <Bone width={40} height={40} radius="element" index={next()} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={KIT_THEME_GROUND_CLASS}>
        <div className={KIT_PAGE_CLASS}>
          <div className="col-span-full flex min-w-0 flex-col gap-6 lg:col-span-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-4">
                <Bone width={64} height={64} radius="full" index={next()} />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Bone width="70%" height={22} radius="inner" index={next()} />
                  <Bone width="50%" height={12} radius="inner" index={next()} />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Bone width={72} height={26} radius="full" index={next()} />
                <Bone width={96} height={26} radius="full" index={next()} />
                <Bone width={80} height={26} radius="full" index={next()} />
              </div>
              <div className="flex flex-col gap-2">
                <Bone width="100%" height={12} radius="inner" index={next()} />
                <Bone width="96%" height={12} radius="inner" index={next()} />
                <Bone width="62%" height={12} radius="inner" index={next()} />
              </div>
            </div>
            <div className="hidden lg:block">
              <Card variant="outlined" shape="rounded">
                <Card.Header start={<Bone width="40%" height={14} radius="inner" index={next()} />} />
                <Card.Body>
                  <div className="flex flex-col gap-3.5">
                    <Bone width="100%" height={14} radius="inner" index={next()} />
                    <Bone width="100%" height={14} radius="inner" index={next()} />
                    <Bone width="100%" height={14} radius="inner" index={next()} />
                    <Bone width="80%" height={14} radius="inner" index={next()} />
                    <Bone width="100%" height={44} radius="element" index={next()} />
                  </div>
                </Card.Body>
              </Card>
            </div>
          </div>

          <div className="col-span-full mt-8 flex min-w-0 flex-col gap-6 lg:col-span-8 lg:mt-0 lg:pl-6">
            <div className="flex flex-col items-start gap-2">
              <Bone width={104} height={22} radius="full" index={next()} />
              <Bone width="90%" height={12} radius="inner" index={next()} />
              <Bone width="54%" height={12} radius="inner" index={next()} />
            </div>
            <div className="flex flex-col gap-2.5">
              <Bone width="100%" height={26} radius="inner" index={next()} />
              <Bone width="72%" height={26} radius="inner" index={next()} />
            </div>
            <div className={`grid gap-3 ${KIT_STAT_GRID_CLASS[3]}`}>
              {[0, 1, 2].map((n) => (
                <Card key={n} variant="outlined" shape="rounded" className={n === 0 ? "col-span-2 md:col-span-1" : undefined}>
                  <Card.Body>
                    <div className="flex flex-col gap-2.5">
                      <Bone width="55%" height={10} radius="inner" index={next()} />
                      <Bone width="45%" height={26} radius="inner" index={next()} />
                      <Bone width="70%" height={10} radius="inner" index={next()} />
                    </div>
                  </Card.Body>
                </Card>
              ))}
            </div>
            <Card variant="outlined" shape="rounded" className="min-w-0">
              <Card.Header start={<Bone width="32%" height={14} radius="inner" index={next()} />} />
              <Card.Body>
                <div className={`${PATTERN_AUDIENCE_WELL_CLASS} lg:grid-cols-3`}>
                  {[0, 1, 2].map((col) => (
                    <div key={col} className={PATTERN_AUDIENCE_SECTION_CLASS}>
                      <Bone width="40%" height={10} radius="inner" index={next()} />
                      {BAR_WIDTHS.map((width) => (
                        <div key={width} className="flex flex-col gap-1.5">
                          <Bone width="50%" height={9} radius="inner" index={next()} />
                          <Bone width={width} height={6} radius="full" index={next()} />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </Card.Body>
            </Card>
            <div className="flex min-w-0 flex-col gap-4">
              <Bone width="24%" height={14} radius="inner" index={next()} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[0, 1, 2].map((n) => (
                  <Card key={n} variant="outlined" shape="rounded" className="h-full">
                    <Card.Body>
                      <div className="flex flex-col gap-2.5">
                        <Bone width="40%" height={9} radius="inner" index={next()} />
                        <Bone width="100%" height="auto" radius="container" index={next()} className="aspect-[4/5]" />
                        <Bone width="60%" height={9} radius="inner" index={next()} />
                      </div>
                    </Card.Body>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Phone owner bar: same fixed bottom bar as edit mode. */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] lg:hidden">
        <div className="mx-auto grid max-w-xl grid-cols-2 gap-3 px-4 pt-3">
          <Bone width="100%" height={48} radius="element" index={next()} />
          <Bone width="100%" height={48} radius="element" index={next()} />
        </div>
      </div>
    </div>
  );
}
