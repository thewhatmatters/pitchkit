import { Link as LinkIcon, TrendingUp } from "lucide-react";
import { MONO_LABEL, SERIF } from "@/components/landing/classes";
import { Avatar, Badge } from "@/components/wmds";
import { LANDING_SAMPLE as S } from "@/lib/copy";
import { SAMPLE_PITCH, SAMPLE_REEL_RANGE } from "@/lib/landing-sample";

/**
 * Hero visual A, "the live kit" (Product Designer's 00b Landing page, spec §3): the kit card, rate
 * ticket and pitch card composition. Self-contained: no props; it reads only the sample copy and the
 * sample-rate module. The hero (components/landing-page.tsx) takes it through its `visual` slot, so
 * another visual can replace it without touching the hero's copy, CTAs or grid. It must fill the
 * hero's right column (max 620px) and own its height.
 */
/** One labelled figure; contents hidden from assistive tech; nothing focusable. */
export function HeroVisualA() {
  const stats = [
    { label: "Followers", value: "18.4K", sub: "+612 in 30 days" },
    { label: "Typical reach", short: "Reach", value: S.medianReachLabel, sub: "median of 24 posts" },
    { label: "Engagement", value: "6.1%", sub: "of people reached" },
  ];
  return (
    <figure
      aria-label={S.figureLabel}
      className="relative mt-2 h-[430px] w-full min-w-0 max-w-[620px] min-[26.25rem]:h-[470px] md:h-[640px] min-[75rem]:mt-0"
    >
      <div aria-hidden="true" className="contents">
        <div className="absolute inset-x-0 top-0 flex flex-col gap-4 rounded-[22px] bg-card p-5 shadow-[0_2px_6px_rgb(42_36_28/0.06),0_24px_60px_rgb(42_36_28/0.14)] md:left-[60px] md:right-auto md:w-[540px] md:max-w-[calc(100%-60px)] md:gap-5 md:rounded-3xl md:p-7">
          <div className="flex items-center gap-3">
            <Avatar name={S.name} size="md" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold">{S.name}</span>
              <span className="truncate text-[13px] text-muted">
                <span className="md:hidden">{S.bylineShort}</span>
                <span className="hidden md:inline">{S.byline}</span>
              </span>
            </div>
            <Badge variant="success" emphasis="muted">
              <span className={MONO_LABEL}>
                <span className="md:hidden">{S.liveShort}</span>
                <span className="hidden md:inline">{S.live}</span>
              </span>
            </Badge>
          </div>
          <p className={`${SERIF} text-pretty text-2xl leading-[1.15] md:text-3xl`}>{S.sentence}</p>
          <div className="grid grid-cols-3 gap-2 md:gap-2.5">
            {stats.map((stat) => (
              <div key={stat.label} className="flex min-w-0 flex-col gap-1 rounded-[14px] bg-muted-surface p-2.5 md:p-3.5">
                <span className={`${MONO_LABEL} truncate text-[10px] text-muted md:text-[11px]`}>
                  <span className="md:hidden">{"short" in stat ? stat.short : stat.label}</span>
                  <span className="hidden md:inline">{stat.label}</span>
                </span>
                <span className="text-xl font-semibold tabular-nums md:text-[26px]">{stat.value}</span>
                <span className="hidden text-xs text-muted md:block">{stat.sub}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 md:gap-2.5">
            {S.posts.map((src) => (
              <img key={src} src={src} alt="" width={400} height={483} className="h-[92px] w-full rounded-xl object-cover md:h-[150px]" />
            ))}
          </div>
        </div>

        <div className="absolute left-[-6px] top-[352px] flex w-[200px] -rotate-[4deg] flex-col gap-1.5 rounded-2xl bg-[var(--color-brand-surface)] p-4 text-[var(--color-on-brand-surface)] shadow-[0_18px_40px_rgb(42_36_28/0.28)] md:left-0 md:top-[370px] md:w-[236px]">
          <span className={`${MONO_LABEL} opacity-75`}>
            <span className="md:hidden">{S.ticketLabelShort}</span>
            <span className="hidden md:inline">{S.ticketLabel}</span>
          </span>
          <span className={`${SERIF} text-[28px] leading-none tabular-nums md:text-[36px]`}>{SAMPLE_REEL_RANGE}</span>
          <span className="hidden items-center gap-1.5 text-[13px] md:flex">
            <TrendingUp className="size-3.5" />
            {S.ticketBasis}
          </span>
        </div>

        <div className="absolute right-[-4px] top-[370px] flex w-[178px] rotate-[3deg] items-center gap-3 rounded-2xl bg-surface p-3.5 shadow-[0_18px_40px_rgb(42_36_28/0.18)] md:right-[-8px] md:top-[536px] md:w-[330px] md:rotate-[2.5deg]">
          <span className="hidden size-10 shrink-0 items-center justify-center rounded-[10px] bg-muted-surface md:flex">
            <LinkIcon className="size-[18px]" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-xs font-semibold md:text-sm">
              <span className="md:hidden">{S.pitchBrand}</span>
              <span className="hidden md:inline">Pitch for {S.pitchBrand}</span>
            </span>
            <span className="truncate text-xs text-muted md:text-[13px]">
              <span className="md:hidden">Pitch sent · {SAMPLE_PITCH.priceText}</span>
              <span className="hidden md:inline">
                {SAMPLE_PITCH.offer} · {SAMPLE_PITCH.priceText}
              </span>
            </span>
          </span>
          <span className={`${MONO_LABEL} hidden text-muted md:inline`}>{S.pitchStatus}</span>
        </div>
      </div>
    </figure>
  );
}

