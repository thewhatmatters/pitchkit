"use client";

import { ChevronRight, Copy } from "lucide-react";
import type { ReactNode } from "react";
import { KitFullPreview, type KitFullPreviewProps } from "@/components/kit/kit-full-preview";
import { useKitPreviewSize } from "@/components/kit/use-kit-preview-size";
import type { KitPreviewSize } from "@/lib/kit-preview-size";
import { copyKitUrl } from "@/components/shell/share-kit";
import { KitStatusBadge } from "@/components/shell/kit-status";
import { OfflineNotice } from "@/components/shell/offline-notice";
import type { ShellKit } from "@/components/shell/shell-kit";
import { DoNextList, ShellSentence } from "@/components/shell/today-view";
import { Button, Card, Progress, SegmentedControl, cardTitleClasses } from "@/components/wmds";
import {
  EDIT_DONE,
  EDIT_LOOK,
  EDIT_RAIL_LABEL,
  KIT_EDIT,
  KIT_EDIT_BRANDS,
  KIT_EDIT_BRANDS_BODY,
  KIT_EDIT_CARD,
  KIT_EDIT_POSTS,
  KIT_EDIT_POSTS_BODY,
  KIT_EDIT_PROFILE,
  KIT_EDIT_PROFILE_BODY,
  KIT_EDIT_RATES,
  KIT_EDIT_RATES_BODY,
  KIT_LINK_TITLE,
  KIT_META_KIT,
  KIT_OPEN,
  SHELL_COPY_KIT_LINK,
  SHELL_STATUS_LIVE,
  SHELL_STATUS_OFFLINE,
  SHELL_STATUS_READING,
  TODAY_DO_NEXT,
  TODAY_READING_BODY,
  TODAY_READING_NEXT,
  TODAY_READING_PROGRESS,
  TODAY_WHILE_READING,
  kitMetaLook,
  shellRefreshed,
} from "@/lib/copy";
import { PITCHKIT_THEME_LABELS, PITCHKIT_THEMES, isPitchKitTheme, type PitchKitTheme } from "@/lib/kit-profile";
import type { DoNextAction, DoNextRow } from "@/lib/shell-today";

export type KitDialog = "profile" | "rates" | "brands" | "posts";

const STATUS_WORD = { live: SHELL_STATUS_LIVE, reading: SHELL_STATUS_READING, offline: SHELL_STATUS_OFFLINE } as const;

/** Mono muted meta line (desktop only; phones let the chip carry the status). */
function MetaLine({ start, end }: { start: ReactNode; end: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <p className="type-eyebrow text-muted">{start}</p>
      <div className="flex items-center gap-2">{end}</div>
    </div>
  );
}

function EditRow({ title, body, onClick }: { title: string; body: string; onClick: () => void }) {
  return (
    <li className="border-t border-border first:border-t-0">
      <Button
        role="ghost"
        layout="row"
        width="fill"
        className="min-h-14"
        onClick={(event) => {
          // WebKit doesn't focus a tapped button, so the dialog would hand focus back to the page, not
          // this row. Focus it first (no scroll) so every engine returns to the row on close.
          event.currentTarget.focus({ preventScroll: true });
          onClick();
        }}
      >
        <span className="flex min-w-0 flex-col text-start">
          <span className="type-label text-fg">{title}</span>
          <span className="type-caption font-normal text-muted">{body}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted" />
      </Button>
    </li>
  );
}

/**
 * The Kit page (top-bar-frame spec + kit-full-preview spec §1). Desktop: meta line, the Today
 * sentence, then the whole public kit in a phone frame (438px) beside the kit link card and Do next.
 * Phones: sentence, kit link card, the kit (first 560px, then "Show the whole kit"), Do next. Edit kit
 * is a mode of this page: the link card becomes the Edit card (Look + Profile, Rates, Past brands,
 * Posts, each a centred dialog); the kit stays on the page and reloads after each save.
 */
export function KitPage({
  kit,
  sentence,
  refreshed,
  rows,
  reading,
  offline,
  editing,
  theme,
  onAction,
  onEdit,
  onDone,
  onThemeChange,
  onDialog,
  onDeleteData,
  editExtra,
  kitPreview,
  initialPreviewSize = "phone",
}: {
  kit: ShellKit;
  sentence: string;
  refreshed: string | null;
  rows: DoNextRow[];
  reading: boolean;
  offline: boolean;
  editing: boolean;
  theme: PitchKitTheme;
  onAction: (id: DoNextAction) => void;
  onEdit: () => void;
  onDone: () => void;
  onThemeChange: (theme: PitchKitTheme) => void;
  onDialog: (dialog: KitDialog) => void;
  onDeleteData: () => void;
  /** Edit mode, above the Edit card: the contact Notice (kept from main's edit mode). */
  editExtra?: ReactNode;
  /** The whole public kit in its frame (always on the page; Preview is gone). */
  /** The remembered Phone / Desktop choice, read from its cookie by the server. */
  initialPreviewSize?: KitPreviewSize;
  kitPreview: Omit<KitFullPreviewProps, "theme" | "reading" | "offline" | "editing" | "size" | "choice" | "onSizeChange" | "address">;
}) {
  const previewSize = useKitPreviewSize(initialPreviewSize);
  // First sync: no switch and always the phone view (there is no kit to resize).
  const desktopPreview = !reading && previewSize.size === "desktop";
  const metaStart = editing
    ? EDIT_RAIL_LABEL
    : [KIT_META_KIT, STATUS_WORD[kit.status], refreshed && !reading ? shellRefreshed(refreshed) : null].filter(Boolean).join(" · ");

  const editActions = (
    <Button role="primary" size="lg" onClick={onDone}>
      {EDIT_DONE}
    </Button>
  );

  const linkCard = (
    <Card variant="outlined" shape="rounded" className="min-w-0">
      <Card.Header
        start={<h2 className={cardTitleClasses}>{KIT_LINK_TITLE}</h2>}
        end={
          <span className="lg:hidden">
            <KitStatusBadge status={kit.status} />
          </span>
        }
      />
      <Card.Body>
        <div className="flex min-w-0 flex-col gap-3 px-4 pb-4">
          {/* Host and path, no protocol; the host truncates first so the handle stays visible. */}
          <p className="flex min-w-0 type-code text-fg">
            <span className="sr-only">{kit.kitHost}</span>
            <span aria-hidden className="min-w-0 truncate">
              {kit.kitHost.slice(0, kit.kitHost.length - kit.kitPath.length)}
            </span>
            <span aria-hidden className="shrink-0">
              {kit.kitPath}
            </span>
          </p>
          <Button role="primary" size="md" icon={<Copy />} onClick={() => void copyKitUrl(kit.kitUrl)}>
            {SHELL_COPY_KIT_LINK}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              role="outline"
              size="md"
              disabled={offline}
              render={offline ? undefined : <a href={kit.kitPath} target="_blank" rel="noopener" />}
            >
              {KIT_OPEN}
            </Button>
            <Button data-edit-trigger="" role="outline" size="md" onClick={onEdit}>
              {KIT_EDIT}
            </Button>
          </div>
        </div>
      </Card.Body>
    </Card>
  );

  const editCard = (
    <Card variant="outlined" shape="rounded" className="min-w-0">
      <Card.Header
        start={
          <h2 data-edit-focus="" tabIndex={-1} className={`${cardTitleClasses} focus-visible:outline-none`}>
            {KIT_EDIT_CARD}
          </h2>
        }
      />
      <Card.Body>
        <div className="flex min-w-0 flex-col gap-4 px-4 pb-4">
          <div className="flex flex-col gap-2">
            <p className="type-label text-fg">{EDIT_LOOK}</p>
            <SegmentedControl
              aria-label={EDIT_LOOK}
              size="lg"
              layout="stretch"
              value={theme}
              onValueChange={(value) => {
                if (isPitchKitTheme(value)) onThemeChange(value);
              }}
            >
              {PITCHKIT_THEMES.map((t) => (
                <SegmentedControl.Item key={t} value={t}>
                  {PITCHKIT_THEME_LABELS[t]}
                </SegmentedControl.Item>
              ))}
            </SegmentedControl>
          </div>
          <ul className="flex flex-col">
            <EditRow title={KIT_EDIT_PROFILE} body={KIT_EDIT_PROFILE_BODY} onClick={() => onDialog("profile")} />
            <EditRow title={KIT_EDIT_RATES} body={KIT_EDIT_RATES_BODY} onClick={() => onDialog("rates")} />
            <EditRow title={KIT_EDIT_BRANDS} body={KIT_EDIT_BRANDS_BODY} onClick={() => onDialog("brands")} />
            <EditRow title={KIT_EDIT_POSTS} body={KIT_EDIT_POSTS_BODY} onClick={() => onDialog("posts")} />
          </ul>
        </div>
      </Card.Body>
    </Card>
  );

  const doNext =
    rows.length > 0 ? (
      <Card variant="outlined" shape="rounded" className="min-w-0">
        <Card.Body>
          <div className="px-4 pt-4">
          <DoNextList title={reading ? TODAY_WHILE_READING : TODAY_DO_NEXT} rows={rows} onAction={onAction} />
          </div>
        </Card.Body>
      </Card>
    ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-8 max-lg:gap-6 max-lg:pb-24 lg:pb-0">
      <MetaLine
        start={metaStart}
        end={editing ? editActions : <span className="type-eyebrow text-muted">{kitMetaLook(kit.themeLabel)}</span>}
      />
      {offline && !editing ? <OfflineNotice withDeleteLine={false} onDelete={onDeleteData} /> : null}
      {editing ? null : (
        <div className="flex flex-col gap-4">
          <ShellSentence>{sentence}</ShellSentence>
          {reading ? (
            <>
              <p className="type-lead max-w-xl text-muted">{TODAY_READING_BODY}</p>
              <Progress label={TODAY_READING_PROGRESS} timeLeft={TODAY_READING_NEXT} className="max-w-xl" />
            </>
          ) : null}
        </div>
      )}
      {/* Desktop, Phone size: the phone (438px) and the owner cards, 40px apart (32px at 1024).
          Desktop size: the preview takes the whole column; the owner cards sit below it in two equal
          columns, 40px apart. Phones: the link card (or the Edit card), then the kit, then Do next. */}
      <div
        className={`grid min-w-0 gap-8 max-lg:gap-6 ${desktopPreview ? "lg:gap-10" : "lg:grid-cols-[438px_minmax(0,1fr)] xl:gap-10"}`}
      >
        <div className="order-2 min-w-0 lg:order-1">
          <KitFullPreview
            {...kitPreview}
            theme={theme}
            reading={reading}
            offline={offline}
            editing={editing}
            size={desktopPreview ? "desktop" : "phone"}
            choice={previewSize.choice}
            onSizeChange={previewSize.choose}
            address={kit.kitHost}
          />
        </div>
        <div
          className={`order-1 min-w-0 max-lg:contents lg:order-2 ${desktopPreview ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-10" : "flex flex-col gap-8"}`}
        >
          <div className="order-1 flex min-w-0 flex-col gap-4">
            {editing ? editExtra : null}
            {editing ? editCard : linkCard}
          </div>
          {editing ? null : <div className="order-3 min-w-0">{doNext}</div>}
        </div>
      </div>
      {editing ? (
        // Phones: Done pinned to the bottom, 44px.
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] lg:hidden">
          <div className="mx-auto grid max-w-xl">{editActions}</div>
        </div>
      ) : null}
    </div>
  );
}
