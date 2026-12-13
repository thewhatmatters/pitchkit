import type { ReactNode } from "react";
import { SHELL_RAIL_LABEL } from "@/lib/copy";

/**
 * Shell C frame: from 1024px a 440px kit rail (paper, sticky, full height) beside the private side;
 * below it one column with the phone strip on top.
 *
 * TODO(wmds-gap): AppShell has no wide content rail (its sidebar is a fixed w-60 NavList column that
 * becomes a Sheet below lg, under a raised page with a title bar). This plain two-column grid is the
 * smallest stand-in until the WMDS AppShell rail lands; then this file becomes that one component.
 */
export function KitRailFrame({ rail, strip, children }: { rail: ReactNode; strip: ReactNode; children: ReactNode }) {
  return (
    <div className="relative min-h-dvh bg-surface lg:grid lg:grid-cols-[440px_minmax(0,1fr)]">
      <aside
        aria-label={SHELL_RAIL_LABEL}
        data-theme="paper"
        className="hidden bg-body text-fg lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto"
      >
        {rail}
      </aside>
      {strip}
      <div className="min-w-0 [--font-display:var(--font-serif)]">{children}</div>
    </div>
  );
}
