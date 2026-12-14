"use client";

import { Copy, Ellipsis, Share2 } from "lucide-react";
import { KitStatusLine } from "@/components/shell/kit-status";
import type { ShellKit } from "@/components/shell/shell-kit";
import { SharePopover, copyKitUrl } from "@/components/shell/share-kit";
import { Avatar, Button, IconButton, StickyHeader } from "@/components/wmds";
import {
  SHELL_COPY_KIT_LINK,
  SHELL_COPY_LINK,
  SHELL_KIT_MENU_LABEL,
  SHELL_RAIL_LABEL,
  SHELL_SHARE,
  shellKitTitle,
} from "@/lib/copy";

/** Name + live line; a button that opens the kit menu (spec: "menu button or the name"). */
function NameButton({ kit, onMenu, compact }: { kit: ShellKit; onMenu: () => void; compact: boolean }) {
  return (
    <Button
      role="ghost"
      layout="row"
      width="fill"
      aria-haspopup="dialog"
      // Long names and addresses truncate here by design (spec: Long content); the sweep allows it.
      data-allow-truncate=""
      className="min-h-11 min-w-0 flex-1 overflow-hidden [&>span]:min-w-0 [&>span]:max-w-full"
      onClick={onMenu}
    >
      <span className="flex w-full min-w-0 flex-col text-start">
        <span className={`truncate text-fg ${compact ? "type-label" : "type-heading-5"}`}>
          {compact ? kit.name : shellKitTitle(kit.name)}
        </span>
        <KitStatusLine status={kit.status} text={kit.kitHost} />
      </span>
    </Button>
  );
}

/**
 * Phone strip (below 1024px), the WMDS kit-strip pattern on StickyHeader. Resting on Today: avatar,
 * "<Name>’s kit", live line, kit menu, then Copy kit link + Share. Collapsed after scrolling and on
 * every other tab: one 60px row with 44px Copy and Share icon buttons. StickyHeader's height never
 * changes and its swap is instant under reduced motion; `data-sticky-key` keeps focus on Copy / Share.
 */
export function KitStrip({
  kit,
  resting,
  onMenu,
}: {
  kit: ShellKit;
  /** Today shows the resting strip until the page scrolls; other tabs pin the collapsed row. */
  resting: boolean;
  onMenu: () => void;
}) {
  const copy = () => void copyKitUrl(kit.kitUrl);
  return (
    <StickyHeader
      as="aside"
      aria-label={SHELL_RAIL_LABEL}
      surface="body"
      state={resting ? undefined : "collapsed"}
      className="border-b border-border"
      expanded={
        <div data-theme="paper" className="flex flex-col gap-4 bg-body px-4 pt-4 pb-4 text-fg">
          <div className="flex min-w-0 items-center gap-3">
            {/* 6px gap + the row button's 6px inset = 12px from the avatar to the name. */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Avatar name={kit.name} src={kit.avatarUrl} size="lg" />
              <NameButton kit={kit} onMenu={onMenu} compact={false} />
            </div>
            <IconButton data-edit-trigger role="outline" size="lg" icon={<Ellipsis />} aria-label={SHELL_KIT_MENU_LABEL} aria-haspopup="dialog" onClick={onMenu} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Button data-sticky-key="copy" role="primary" size="lg" icon={<Copy />} onClick={copy}>
              {/* Under 360px "Copy link" keeps the button on one line at 44px. */}
              <span className="max-[359px]:hidden">{SHELL_COPY_KIT_LINK}</span>
              <span className="whitespace-nowrap min-[360px]:hidden">{SHELL_COPY_LINK}</span>
            </Button>
            <SharePopover
              kitUrl={kit.kitUrl}
              trigger={
                <Button data-sticky-key="share" role="outline" size="lg" icon={<Share2 />}>
                  {/* Under 360px the icon carries Share (name kept) so Copy link stays on one line. */}
                  <span className="max-[359px]:sr-only">{SHELL_SHARE}</span>
                </Button>
              }
            />
          </div>
        </div>
      }
      collapsed={
        <div data-theme="paper" className="flex h-full w-full min-w-0 items-center gap-3 bg-body px-4 text-fg">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <Avatar name={kit.name} src={kit.avatarUrl} size="md" />
            <NameButton kit={kit} onMenu={onMenu} compact />
          </div>
          <IconButton data-sticky-key="copy" role="primary" size="lg" icon={<Copy />} aria-label={SHELL_COPY_LINK} onClick={copy} />
          <SharePopover
            kitUrl={kit.kitUrl}
            trigger={<IconButton data-sticky-key="share" role="outline" size="lg" icon={<Share2 />} aria-label={SHELL_SHARE} />}
          />
        </div>
      }
    />
  );
}
