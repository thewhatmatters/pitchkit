// TODO(wmds): replace with WMDS Sheet.Outside once released (WMDS #156 shipped Dialog.Outside only and named Sheet.Outside as the follow-up).
"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Phone half of the links pill (desktop uses WMDS `Dialog.Outside`): on the scrim, 12px above the
 * bottom Sheet, on a `--color-text` pill with `--color-on-primary` links (white on the 50% scrim alone
 * is 4.31:1). The sheet's height is measured, since the sheet clips anything positioned inside it.
 * Each link is 44px tall (12px padding-block around a 20px line). Render it last inside Sheet.Content
 * so it stays in the sheet's focus trap and comes last in its tab order.
 */
export function SheetOutside({ "aria-label": ariaLabel, children }: { "aria-label": string; children: ReactNode }) {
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
      className="fixed bottom-[calc(var(--dialog-panel-height,0px)+12px)] left-1/2 z-[1] flex -translate-x-1/2 gap-5 whitespace-nowrap rounded-full bg-fg px-5 [&_a]:py-3 [&_a]:text-[13px] [&_a]:leading-5 [&_a]:text-primary-foreground [&_a]:underline [&_a]:underline-offset-[3px]"
    >
      {children}
    </nav>
  );
}
