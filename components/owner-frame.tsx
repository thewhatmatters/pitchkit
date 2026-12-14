"use client";

import { LogOut, Share2, SquareArrowOutUpRight, UserRound } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { SharePopover } from "@/components/shell/share-kit";
import { SupportFooter } from "@/components/support-footer";
import { Badge, Button, ButtonIcon, IconButton, MoreMenu, SkipLink, Tab } from "@/components/wmds";
import {
  FRAME_ACCOUNT_MENU,
  FRAME_HOME,
  FRAME_MENU_ACCOUNT,
  FRAME_MENU_OPEN_KIT,
  FRAME_SHARE_KIT,
  FRAME_SKIP,
  FRAME_TABS_LABEL,
  SHELL_PRO_TAG,
} from "@/lib/copy";
import { isShellTab, type ShellTab, type ShellTabConfig } from "@/lib/shell-tabs";

export const FRAME_MAIN_ID = "page-content";

/**
 * The top bar frame (Product Designer's top-bar-frame spec, Randy 2026-12-14) for every inside page.
 * 1024 and up: one 64px sticky row inside the 1140px column (logo, the tab pill centred, Share kit
 * and the avatar). Under 1024: two rows: logo, Share and avatar, then the full-width pill. The bar is
 * `position: sticky` with a negative top equal to the first row's height, so the first row scrolls
 * away and the pill row stays (plain sticky, no collapse logic). Then the page column on the grey
 * ground and the support footer. Bar order: skip link, logo, tabs, Share kit, Account menu.
 */
export function OwnerFrame({
  tabs,
  view,
  onNavigate,
  name,
  handle,
  avatarUrl,
  kitUrl,
  kitPath,
  onAccount,
  children,
}: {
  tabs: ShellTabConfig[];
  /** The tab on screen, or "" (Account: no tab selected). */
  view: ShellTab | "";
  onNavigate: (tab: ShellTab) => void;
  name: string;
  handle: string;
  avatarUrl: string | undefined;
  kitUrl: string;
  kitPath: string;
  onAccount: () => void;
  children: ReactNode;
}) {
  const signOut = useRef<HTMLFormElement>(null);
  return (
    <div className="min-h-dvh bg-body [--font-display:var(--font-serif)]">
      <SkipLink target={FRAME_MAIN_ID}>{FRAME_SKIP}</SkipLink>
      <header className="sticky top-[-60px] z-30 border-b border-border bg-surface lg:top-0">
        <div className="mx-auto grid max-w-[1140px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 lg:h-16 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-6 min-[1188px]:px-0">
          <a
            href="/insights"
            aria-label={FRAME_HOME}
            className="col-start-1 row-start-1 flex h-[60px] w-fit items-center gap-2 type-heading-5 text-fg no-underline lg:h-auto"
          >
            <span aria-hidden className="size-6 rounded-[var(--radius-control)] bg-fg" />
            Pitchkit
          </a>
          <div className="col-span-2 row-start-2 min-w-0 pb-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:pb-0">
            <Tab.Group
              aria-label={FRAME_TABS_LABEL}
              value={view}
              onValueChange={(next) => {
                if (isShellTab(next)) onNavigate(next);
              }}
              variant="pill"
              size="lg"
              layout="stretch-mobile"
              className="justify-center"
            >
              {tabs.map((tab) => (
                <Tab
                  key={tab.id}
                  value={tab.id}
                  panelId={FRAME_MAIN_ID}
                  end={
                    tab.proTag ? (
                      <Badge size="sm" emphasis="outline" mono>
                        {SHELL_PRO_TAG}
                      </Badge>
                    ) : undefined
                  }
                >
                  {tab.label}
                </Tab>
              ))}
            </Tab.Group>
          </div>
          <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 lg:col-start-3">
            <SharePopover
              kitUrl={kitUrl}
              trigger={
                <Button role="outline" size="md" icon={<Share2 />} className="max-lg:hidden">
                  {FRAME_SHARE_KIT}
                </Button>
              }
            />
            <SharePopover
              kitUrl={kitUrl}
              trigger={<IconButton role="outline" size="lg" icon={<Share2 />} aria-label={FRAME_SHARE_KIT} className="lg:hidden" />}
            />
            <MoreMenu
              aria-label={FRAME_ACCOUNT_MENU}
              avatar={{ name, src: avatarUrl }}
              header={{ title: name, description: `@${handle}` }}
              items={[
                {
                  id: "account",
                  label: FRAME_MENU_ACCOUNT,
                  start: (
                    <ButtonIcon size="sm">
                      <UserRound strokeWidth={2} />
                    </ButtonIcon>
                  ),
                },
                {
                  id: "open-kit",
                  label: FRAME_MENU_OPEN_KIT,
                  href: kitPath,
                  newTab: true,
                  start: (
                    <ButtonIcon size="sm">
                      <SquareArrowOutUpRight strokeWidth={2} />
                    </ButtonIcon>
                  ),
                },
                {
                  id: "sign-out",
                  label: "Sign out",
                  start: (
                    <ButtonIcon size="sm">
                      <LogOut strokeWidth={2} />
                    </ButtonIcon>
                  ),
                },
              ]}
              onAction={(id) => {
                if (id === "account") onAccount();
                if (id === "sign-out") signOut.current?.requestSubmit();
              }}
            />
            <form ref={signOut} action="/auth/sign-out" method="post" hidden />
          </div>
        </div>
      </header>
      <main id={FRAME_MAIN_ID} tabIndex={-1} className="mx-auto w-full max-w-[1140px] px-4 pt-6 focus-visible:outline-none lg:px-6 lg:pt-10 min-[1188px]:px-0">
        {children}
      </main>
      <div className="grid-page [--grid-max:1140px]">
        <SupportFooter deleteHref="/insights?view=account#danger-zone" />
      </div>
    </div>
  );
}
