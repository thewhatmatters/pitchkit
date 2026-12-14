"use client";

import { KitStatusBadge } from "@/components/shell/kit-status";
import type { ShellKit } from "@/components/shell/shell-kit";
import { Avatar, Stat } from "@/components/wmds";
import { KIT_CARD_CAPTION, STAT_ENGAGEMENT, STAT_FOLLOWERS, STAT_TYPICAL_REACH } from "@/lib/copy";
import { formatEngagementRate } from "@/lib/engagement";
import { compactCount } from "@/lib/kit-layout";

/**
 * The kit card (was the rail's kit card; its insides are unchanged): identity, status chip, the kit
 * sentence, three stats, three recent posts, on the kit's paper surface, then the caption.
 */
export function KitCard({ kit }: { kit: ShellKit }) {
  const reading = kit.status === "reading";
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        data-theme="paper"
        data-kit-card=""
        className="flex flex-col gap-4 rounded-[var(--radius-surface-md)] bg-surface p-5 text-fg shadow-raised"
      >
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={kit.name} src={kit.avatarUrl} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <p data-allow-truncate="" className="truncate type-heading-5 text-fg">
                {kit.name}
              </p>
              {/* Phones: the link card carries the chip. */}
              <span className="max-lg:hidden">
                <KitStatusBadge status={kit.status} />
              </span>
            </div>
            <p data-allow-truncate="" className="truncate type-caption text-muted">
              {kit.subline}
            </p>
          </div>
        </div>
        <p className="type-heading-3 font-serif font-normal text-pretty text-fg">{kit.sentence}</p>
        {/* Three across at every width; under 360 the tiles drop their box so "Followers" fits. */}
        {(["tile", "plain"] as const).map((variant) => (
          <div key={variant} className={`grid grid-cols-3 gap-2 ${variant === "tile" ? "max-[359px]:hidden" : "min-[360px]:hidden"}`}>
            <Stat variant={variant} size="sm" label={STAT_FOLLOWERS} loading={reading} value={compactCount(kit.followers)} />
            <Stat
              variant={variant}
              size="sm"
              label={STAT_TYPICAL_REACH}
              loading={reading}
              value={kit.typicalReach != null ? compactCount(kit.typicalReach) : "—"}
            />
            <Stat variant={variant} size="sm" label={STAT_ENGAGEMENT} loading={reading} value={formatEngagementRate(kit.engagementRate)} />
          </div>
        ))}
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
      <p className="type-caption text-muted">{KIT_CARD_CAPTION}</p>
    </div>
  );
}
