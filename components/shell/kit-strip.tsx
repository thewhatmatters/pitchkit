"use client";

import { Copy, Ellipsis, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { KitStatusLine } from "@/components/shell/kit-status";
import type { ShellKit } from "@/components/shell/shell-kit";
import { copyKitUrl } from "@/components/shell/share-kit";
import { Avatar, Button, IconButton } from "@/components/wmds";
import { SHELL_COPY_KIT_LINK, SHELL_COPY_LINK, SHELL_KIT_MENU_LABEL, SHELL_SHARE, shellKitTitle } from "@/lib/copy";

/**
 * Phone strip (below 1024px). Resting on Today: avatar, "<Name>’s kit", live line, kit menu, then
 * Copy kit link + Share. Collapsed after scrolling and on every other tab: one 60px row with 44px
 * Copy and Share icon buttons. The swap has no animation, so reduced motion needs nothing extra.
 *
 * TODO(wmds-gap): WMDS has no sticky header that collapses on scroll (PageHeader does not collapse;
 * SiteNav's compact pill is marketing chrome). The sentinel below is the stand-in until it lands.
 */
export function KitStrip({
  kit,
  resting,
  onMenu,
  onShare,
}: {
  kit: ShellKit;
  /** Today shows the resting strip until the page scrolls. */
  resting: boolean;
  onMenu: () => void;
  onShare: () => void;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry!.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const collapsed = !resting || scrolled;
  const title = shellKitTitle(kit.name);

  return (
    <>
      {/* The top 120px of the page (the frame is `relative`): off screen once the page has scrolled past
          it. Taller than the height the strip loses, so collapsing never scrolls it back into view. */}
      <div ref={sentinel} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[120px] lg:hidden" />
      <header
        data-theme="paper"
        data-collapsed={collapsed ? "" : undefined}
        className="sticky top-0 z-20 border-b border-border bg-body px-4 pt-[env(safe-area-inset-top,0px)] text-fg lg:hidden"
      >
        <div className={`flex min-w-0 items-center gap-3 ${collapsed ? "min-h-[60px]" : "pt-4"}`}>
          <Avatar name={kit.name} src={kit.avatarUrl} size={collapsed ? "md" : "lg"} />
          <button
            type="button"
            onClick={onMenu}
            aria-haspopup="dialog"
            className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center rounded-[var(--radius-control)] text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <span className="w-full truncate type-heading-6 text-fg">{title}</span>
            <KitStatusLine status={kit.status} text={kit.kitHost} />
          </button>
          {collapsed ? (
            <span className="flex shrink-0 items-center gap-2">
              <IconButton
                role="primary"
                size="lg"
                icon={<Copy />}
                aria-label={SHELL_COPY_LINK}
                onClick={() => void copyKitUrl(kit.kitUrl)}
              />
              <IconButton role="outline" size="lg" icon={<Share2 />} aria-label={SHELL_SHARE} aria-haspopup="dialog" onClick={onShare} />
            </span>
          ) : (
            <IconButton role="outline" size="lg" icon={<Ellipsis />} aria-label={SHELL_KIT_MENU_LABEL} aria-haspopup="dialog" onClick={onMenu} />
          )}
        </div>
        {collapsed ? null : (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-4">
            <Button role="primary" size="lg" icon={<Copy />} onClick={() => void copyKitUrl(kit.kitUrl)}>
              {SHELL_COPY_KIT_LINK}
            </Button>
            <Button role="outline" size="lg" icon={<Share2 />} aria-haspopup="dialog" onClick={onShare}>
              {SHELL_SHARE}
            </Button>
          </div>
        )}
      </header>
    </>
  );
}
