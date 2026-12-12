// TODO(wmds): replace with WMDS Dialog.Outside once released; see thewhatmatters/wmds PR for Dialog.Outside.
"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Stand-in for the planned WMDS `Dialog.Outside`: content shown outside the overlay panel on a
 * `--color-text` pill with `--color-on-primary` links (white on the 50% scrim alone is 4.31:1).
 * Each link is 44px tall (12px padding-block around a 20px line). Desktop: fixed, centred, 20px above the bottom of the window. Phone bottom sheet: on the scrim,
 * 12px above the sheet (its height is measured, since the sheet clips anything positioned inside it).
 * Render it last inside Dialog.Content / Sheet.Content so it stays in the overlay's focus trap and
 * comes last in its tab order.
 */
export function DialogOutside({ "aria-label": ariaLabel, children }: { "aria-label": string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = ref.current;
    const panel = nav?.closest<HTMLElement>('[role="dialog"]');
    if (!nav || !panel) return;
    const update = () => nav.style.setProperty("--dialog-panel-height", `${panel.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      ref={ref}
      aria-label={ariaLabel}
      data-theme="light"
      className="fixed bottom-[calc(var(--dialog-panel-height,0px)+12px)] left-1/2 z-[1] flex -translate-x-1/2 gap-5 whitespace-nowrap rounded-full bg-fg px-5 sm:bottom-5 sm:gap-6 [&_a]:py-3 [&_a]:text-[13px] [&_a]:leading-5 [&_a]:text-primary-foreground [&_a]:underline [&_a]:underline-offset-[3px]"
    >
      {children}
    </nav>
  );
}
