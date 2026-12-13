"use client";

import { ExternalLink, Pencil, Settings, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { KitStatusBadge } from "@/components/shell/kit-status";
import { SharePopover } from "@/components/shell/share-kit";
import type { ShellKit } from "@/components/shell/shell-kit";
import { Avatar, Button, CopyField, Stat } from "@/components/wmds";
import {
  SHELL_ACCOUNT,
  SHELL_COPIED,
  SHELL_COPY_LINK,
  SHELL_EDIT,
  SHELL_KIT_LINK_LABEL,
  SHELL_OPEN,
  SHELL_RAIL_META_READING,
  SHELL_RAIL_META_SUFFIX,
  SHELL_SHARE,
  STAT_ENGAGEMENT,
  STAT_FOLLOWERS,
  STAT_TYPICAL_REACH,
  shellLookLabel,
} from "@/lib/copy";
import { formatEngagementRate } from "@/lib/engagement";
import { compactCount } from "@/lib/kit-layout";

/** Brand row: mark, "Pitchkit", and the plan label (or "Editing your kit"). */
export function RailBrandRow({ end }: { end: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2.5 type-heading-5 text-fg">
        <span aria-hidden className="size-6 rounded-[var(--radius-control)] bg-fg" />
        Pitchkit
      </span>
      <span className="type-eyebrow text-muted">{end}</span>
    </div>
  );
}

/** Rail kit card: identity, status, sentence, three stats, three recent posts (kit pattern tokens via paper). */
export function RailKitCard({ kit }: { kit: ShellKit }) {
  const reading = kit.status === "reading";
  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-surface-md)] bg-surface p-5 shadow-raised">
      <div className="flex min-w-0 items-start gap-3">
        <Avatar name={kit.name} src={kit.avatarUrl} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* The status chip shares the name's line (centred on it), the subline runs under both. */}
          <div className="flex min-w-0 items-center justify-between gap-2">
            <p data-allow-truncate="" className="truncate type-heading-5 text-fg">{kit.name}</p>
            <KitStatusBadge status={kit.status} />
          </div>
          <p data-allow-truncate="" className="truncate type-caption text-muted">{kit.subline}</p>
        </div>
      </div>
      <p className="type-heading-3 font-serif font-normal text-pretty text-fg">{kit.sentence}</p>
      <div className="grid grid-cols-3 gap-2">
        <Stat variant="tile" size="sm" label={STAT_FOLLOWERS} loading={reading} value={compactCount(kit.followers)} />
        <Stat
          variant="tile"
          size="sm"
          label={STAT_TYPICAL_REACH}
          loading={reading}
          value={kit.typicalReach != null ? compactCount(kit.typicalReach) : "—"}
        />
        <Stat
          variant="tile"
          size="sm"
          label={STAT_ENGAGEMENT}
          loading={reading}
          value={formatEngagementRate(kit.engagementRate)}
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) =>
          kit.posts[i] && !reading ? (
            <img key={i} src={kit.posts[i]} alt="" className="aspect-square w-full rounded-[var(--radius-control-box)] object-cover" />
          ) : (
            <span key={i} aria-hidden className="aspect-square w-full rounded-[var(--radius-control-box)] bg-secondary" />
          ),
        )}
      </div>
    </div>
  );
}

/** CopyField + the three equal buttons + the meta line. */
export function RailShareBlock({ kit, onEdit }: { kit: ShellKit; onEdit: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <CopyField
        aria-label={SHELL_KIT_LINK_LABEL}
        value={kit.kitUrl}
        copyLabel={SHELL_COPY_LINK}
        copiedLabel={SHELL_COPIED}
      />
      <div className="grid grid-cols-3 gap-2">
        <SharePopover
          kitUrl={kit.kitUrl}
          trigger={
            <Button role="outline" size="lg" icon={<Share2 />}>
              {SHELL_SHARE}
            </Button>
          }
        />
        <Button role="outline" size="lg" icon={<ExternalLink />} render={<a href={kit.kitPath} target="_blank" rel="noopener" />}>
          {SHELL_OPEN}
        </Button>
        <Button data-edit-trigger role="outline" size="lg" icon={<Pencil />} onClick={onEdit}>
          {SHELL_EDIT}
        </Button>
      </div>
      <p className="type-caption text-muted">
        {shellLookLabel(kit.themeLabel)} · {kit.status === "reading" ? SHELL_RAIL_META_READING : SHELL_RAIL_META_SUFFIX}
      </p>
    </div>
  );
}

/** The rail's own paper ground (AppShell's rail surface is body or muted; the kit pattern is paper). */
export function RailGround({ children }: { children: ReactNode }) {
  return (
    <div data-theme="paper" className="flex min-h-full flex-col gap-6 bg-body px-6 py-8 text-fg">
      {children}
    </div>
  );
}

export function KitRail({
  kit,
  onEdit,
  onAccount,
  accountCurrent,
}: {
  kit: ShellKit;
  onEdit: () => void;
  onAccount: () => void;
  accountCurrent: boolean;
}) {
  return (
    <RailGround>
      <RailBrandRow end={kit.planLabel} />
      <RailKitCard kit={kit} />
      <RailShareBlock kit={kit} onEdit={onEdit} />
      <div className="mt-auto">
        <Button
          role="ghost"
          size="lg"
          icon={<Settings />}
          onClick={onAccount}
          aria-current={accountCurrent ? "page" : undefined}
        >
          {SHELL_ACCOUNT}
        </Button>
      </div>
    </RailGround>
  );
}
