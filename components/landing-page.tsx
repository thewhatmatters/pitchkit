import { Check, Copy, Link as LinkIcon, TrendingUp } from "lucide-react";
import { InstagramGlyph } from "@/components/connect-instagram-dialog";
import type { ReactNode } from "react";
import { PlanCard } from "@/components/landing-plan-card";
import { Avatar, Badge, Band, Button, SkipLink, TextLink } from "@/components/wmds";
import {
  LANDING_CTA,
  LANDING_FOOTER,
  LANDING_HERO,
  LANDING_HOW,
  LANDING_LIVE_KIT_PATH,
  LANDING_NAV,
  LANDING_PRICING,
  LANDING_PRO_BADGE,
  LANDING_RATES,
  LANDING_SAMPLE as S,
  LANDING_SEE_LIVE_KIT,
  LANDING_SIGN_IN,
  LANDING_SKIP,
  LANDING_WHY,
} from "@/lib/copy";
import { rateRange } from "@/lib/rate-model";

const SIGN_IN_PATH = "/signin";

/**
 * Landing page `/` for signed-out visitors: Product Designer's "00b Landing page", Hero A (Wonder
 * PitchKit file) and build spec v1 (2026-12-12 20:50Z). Static, server-rendered, no motion, nothing
 * needs JS. Paper kit theme. The kit card, rate ticket, pitch card, step visuals and rate card are
 * pictures of the product with SAMPLE data: `aria-hidden`, nothing focusable.
 */

/** Content container: 1312px max, 16 / 32 / 64px side padding (spec §1). */
const CONTAINER = "col-[1/-1] mx-auto w-full max-w-[1440px] px-4 md:px-8 xl:px-16";
/** Band holds its own `grid-page`; let the landing container own width and side padding instead. */
const BAND_RESET = "[--grid-max:none] [--grid-margin:0px]";
const EYEBROW = "type-eyebrow font-mono text-xs uppercase tracking-[0.12em] text-muted";
const EYEBROW_ON_INK = "type-eyebrow font-mono text-xs uppercase tracking-[0.12em] opacity-70";
const SERIF = "[font-family:var(--font-serif)] font-normal";
const MONO_LABEL = "font-mono text-[11px] uppercase tracking-[0.08em]";
/** Ink hairlines (spec: rules at ink 10–16%). */
const RULE = "border-[color-mix(in_srgb,currentColor_16%,transparent)]";
/** 44px hit area on a short text link without moving the layout. */
const TAP = "inline-block py-2.5 -my-2.5";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** Sample rates from the real model (lib/rate-model.ts), so the picture can't promise other numbers. */
function sampleRates() {
  const reel = rateRange("reel", S.medianReach, S.engagementRate);
  const feed = rateRange("feed", S.medianReach, S.engagementRate);
  const carousel = rateRange("carousel", S.medianReach, S.engagementRate);
  const range = (r: { low: number; high: number }) => `${usd(r.low)}–${usd(r.high)}`;
  return {
    reel,
    reelRange: range(reel),
    cpm: `${usd(reel.cpmLow)}–${usd(reel.cpmHigh)} per 1,000`,
    formats: [
      { name: "Feed post", price: range(feed) },
      { name: "Carousel", price: range(carousel) },
      { name: "Story", price: "After 14 days" },
    ],
  };
}

export function LandingPage() {
  const rates = sampleRates();
  return (
    <div data-theme="paper" className="min-h-dvh overflow-x-clip bg-body text-fg">
      <SkipLink target="main">{LANDING_SKIP}</SkipLink>
      <LandingNav />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero reelRange={rates.reelRange} />
        <WhyBand />
        <HowItWorks />
        <RatesBand rates={rates} />
        <Pricing />
      </main>
      <LandingFooter />
    </div>
  );
}

function Mark() {
  return <span aria-hidden="true" className="size-[22px] shrink-0 rounded-md bg-primary xl:size-6 xl:rounded-[7px]" />;
}

function LandingNav() {
  return (
    <header className={`border-b ${RULE} border-b-[color-mix(in_srgb,var(--color-fg)_12%,transparent)]`}>
      <div className={`${CONTAINER} flex h-[60px] items-center justify-between gap-4 xl:h-[72px]`}>
        <a href="/" className="flex min-h-11 items-center gap-2.5 text-fg no-underline">
          <Mark />
          <span className="text-base font-semibold xl:text-[17px]">Pitchkit</span>
        </a>
        <nav aria-label="Main" className="hidden xl:block">
          <ul className="flex items-center gap-8 text-[15px]">
            {LANDING_NAV.map((link) => (
              <li key={link.href}>
                <TextLink href={link.href} variant="quiet" className={TAP}>
                  {link.label}
                </TextLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-5">
          <TextLink href={SIGN_IN_PATH} variant="quiet" className="-my-3 inline-block py-3 text-[15px] font-medium">
            {LANDING_SIGN_IN}
          </TextLink>
          <span className="hidden xl:inline-flex">
            <Button role="primary" size="md" render={<a href={SIGN_IN_PATH} />}>
              {LANDING_CTA}
            </Button>
          </span>
        </div>
      </div>
    </header>
  );
}

function Hero({ reelRange }: { reelRange: string }) {
  return (
    <section aria-labelledby="landing-h1" className="overflow-clip">
      <div
        className={`${CONTAINER} grid gap-10 pb-14 pt-10 md:gap-12 xl:min-h-[760px] xl:grid-cols-[minmax(0,1fr)_620px] xl:pb-16 xl:pt-20`}
      >
        <div className="flex min-w-0 flex-col gap-6 xl:gap-7 xl:pt-6">
          <p className={`${EYEBROW} flex items-center gap-2`}>
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />
            {LANDING_HERO.eyebrow}
          </p>
          <h1
            id="landing-h1"
            className={`${SERIF} text-balance text-[44px] leading-none tracking-[-0.02em] min-[360px]:text-[52px] md:text-[72px] xl:text-[84px] xl:leading-[0.98] xl:tracking-[-0.025em] min-[1440px]:text-[92px]`}
          >
            {LANDING_HERO.headline}
          </h1>
          <p className="max-w-[540px] text-[17px] text-muted xl:text-[19px]">{LANDING_HERO.supporting}</p>
          <div className="flex flex-col items-stretch gap-3 pt-2 md:flex-row md:items-center md:gap-6">
            <Button role="primary" size="lg" className="h-14 px-7 text-[17px]" render={<a href={SIGN_IN_PATH} />}>
              {LANDING_CTA}
            </Button>
            <a
              href={LANDING_LIVE_KIT_PATH}
              className="self-center py-3 text-base font-medium text-fg underline underline-offset-[5px] md:text-[17px]"
            >
              {LANDING_SEE_LIVE_KIT}
            </a>
          </div>
          <p className="hidden font-mono text-xs uppercase tracking-[0.08em] text-muted md:block">{LANDING_HERO.finePrint}</p>
        </div>
        <HeroKit reelRange={reelRange} />
      </div>
    </section>
  );
}

/** The hero kit (spec §3): a picture of a kit, one labelled figure, contents hidden from AT. */
function HeroKit({ reelRange }: { reelRange: string }) {
  const stats = [
    { label: "Followers", value: "18.4K", sub: "+612 in 30 days" },
    { label: "Typical reach", short: "Reach", value: S.medianReachLabel, sub: "median of 24 posts" },
    { label: "Engagement", value: "6.1%", sub: "of people reached" },
  ];
  return (
    <figure
      aria-label={S.figureLabel}
      className="relative mt-2 h-[430px] w-full min-w-0 max-w-[620px] min-[420px]:h-[470px] md:h-[640px] xl:mt-0"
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

        <div className="absolute left-[-6px] top-[352px] flex w-[200px] -rotate-[4deg] flex-col gap-1.5 rounded-2xl bg-[var(--color-brand-surface)] p-4 text-[var(--color-on-brand-surface)] shadow-[0_18px_40px_rgb(42_36_28/0.28)] md:left-0 md:top-[300px] md:w-[236px]">
          <span className={`${MONO_LABEL} opacity-75`}>
            <span className="md:hidden">{S.ticketLabelShort}</span>
            <span className="hidden md:inline">{S.ticketLabel}</span>
          </span>
          <span className={`${SERIF} text-[28px] leading-none tabular-nums md:text-[36px]`}>{reelRange}</span>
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
              <span className="md:hidden">Pitch sent · {S.pitchPrice}</span>
              <span className="hidden md:inline">
                {S.pitchOffer} · {S.pitchPrice}
              </span>
            </span>
          </span>
          <span className={`${MONO_LABEL} hidden text-muted md:inline`}>{S.pitchStatus}</span>
        </div>
      </div>
    </figure>
  );
}

function WhyBand() {
  return (
    <Band tone="inverse" spacing="none" aria-labelledby="why-heading" className={`${BAND_RESET} py-16 xl:py-28`}>
      <div className={`${CONTAINER} flex flex-col gap-8 md:gap-14`}>
        <p className={EYEBROW_ON_INK}>{LANDING_WHY.eyebrow}</p>
        <h2
          id="why-heading"
          className={`${SERIF} max-w-[1180px] text-[34px] leading-[1.1] tracking-[-0.02em] md:text-5xl md:leading-[1.08] xl:text-[64px]`}
        >
          {LANDING_WHY.lead} <span className="opacity-55 md:opacity-[0.42]">{LANDING_WHY.rest}</span>
        </h2>
        <dl className="grid border-t border-[color-mix(in_srgb,currentColor_18%,transparent)] md:grid-cols-3 md:border-t">
          {LANDING_WHY.facts.map((fact) => (
            <div
              key={fact.value}
              className="flex items-baseline justify-between gap-4 border-t border-[color-mix(in_srgb,currentColor_18%,transparent)] py-4 first:border-t-0 md:flex-col md:justify-start md:gap-2 md:border-t-0 md:pb-0 md:pr-10 md:pt-6"
            >
              <dt className="shrink-0 whitespace-nowrap text-xl font-semibold md:text-[28px]">{fact.value}</dt>
              <dd className="max-w-[320px] text-right text-sm opacity-75 md:text-left md:text-[15px] md:opacity-[0.72]">
                {fact.label}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Band>
  );
}

function StepCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={`min-w-0 rounded-[20px] border bg-card ${RULE} ${className}`}>
      {children}
    </div>
  );
}

function AudienceCard({ compact = false }: { compact?: boolean }) {
  return (
    <StepCard className={`flex flex-col ${compact ? "gap-4 rounded-[18px] p-5" : "gap-4 p-6"}`}>
      <p className={`${SERIF} ${compact ? "text-[22px]" : "text-[26px]"} leading-[1.2]`}>{S.audienceSentence}</p>
      {compact ? null : (
        <div className="flex flex-col gap-2">
          {S.audience.map((row) => (
            <div key={row.label} className="flex items-center gap-3">
              <span className="w-[72px] text-[13px] text-muted">{row.label}</span>
              <span className="h-2 flex-1 rounded-full bg-muted-surface">
                <span className="block h-2 rounded-full bg-primary" style={{ width: `${row.fill}%` }} />
              </span>
              <span className="w-10 text-right text-[13px] tabular-nums">{row.share}%</span>
            </div>
          ))}
        </div>
      )}
      <span className={`${MONO_LABEL} text-muted`}>{compact ? S.audienceSourceShort : S.audienceSource}</span>
    </StepCard>
  );
}

function HowItWorks() {
  const visuals: ReactNode[] = [
    <StepCard key="connect" className="flex items-center gap-4 p-5">
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl border bg-surface ${RULE}`}>
        <span className="block size-6"><InstagramGlyph /></span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-semibold">Instagram</span>
        <span className="text-[13px] text-muted">
          {S.handle} · {S.account}
        </span>
      </span>
      <Badge variant="success" emphasis="muted">
        <span className="inline-flex items-center gap-1.5">
          <Check className="size-4" />
          {S.connected}
        </span>
      </Badge>
    </StepCard>,
    <AudienceCard key="kit" />,
    <StepCard key="pitch" className="flex flex-col gap-3 p-6">
      <div className="grid grid-cols-[1fr_1fr_120px] gap-3">
        {[
          ["Brand", S.pitchBrand],
          ["Offer", S.pitchOffer],
          ["Price", S.pitchPrice],
        ].map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-muted-surface p-3">
            <span className={`${MONO_LABEL} text-muted`}>{label}</span>
            <span className="truncate text-[15px] font-medium">{value}</span>
          </div>
        ))}
      </div>
      <div className={`flex h-12 items-center gap-3 rounded-xl border bg-surface pl-4 pr-1.5 ${RULE}`}>
        <LinkIcon className="size-4 text-muted" />
        <span className="flex-1 truncate font-mono text-[13px]">{S.pitchUrl}</span>
        <span className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--color-brand-surface)] px-3.5 text-[13px] font-medium text-[var(--color-on-brand-surface)]">
          <Copy className="size-3.5" />
          Copy link
        </span>
      </div>
    </StepCard>,
  ];
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-4 py-16 xl:pb-24 xl:pt-28">
      <div className={CONTAINER}>
        <div className="grid gap-12 pb-10 xl:grid-cols-2 xl:pb-14">
          <div className="flex flex-col gap-3">
            <p className={EYEBROW}>{LANDING_HOW.eyebrow}</p>
            <h2 id="how-heading" className={`${SERIF} text-[38px] leading-[1.05] tracking-[-0.02em] xl:text-[56px] xl:leading-[1.02]`}>
              {LANDING_HOW.heading}
            </h2>
          </div>
          <p className="hidden max-w-[460px] self-end text-lg leading-[1.55] text-muted xl:block">{LANDING_HOW.intro}</p>
        </div>
        <ol className="flex flex-col gap-8 xl:gap-0">
          {LANDING_HOW.steps.map((step, i) => (
            <li
              key={step.title}
              id={step.pro ? "pitch-links" : undefined}
              className={`grid scroll-mt-4 gap-3 border-t pt-5 ${RULE} xl:grid-cols-[120px_minmax(0,1fr)_620px] xl:gap-10 xl:py-12 xl:last:border-b`}
            >
              <span className="font-mono text-[13px] tracking-[0.1em] xl:text-sm">{String(i + 1).padStart(2, "0")}</span>
              <div className="flex flex-col gap-3">
                <h3 className="flex items-center gap-3 text-[22px] font-semibold leading-[1.2] xl:text-[28px]">
                  {step.title}
                  {step.pro ? (
                    <Badge variant="neutral" emphasis="solid">
                      {LANDING_PRO_BADGE}
                    </Badge>
                  ) : null}
                </h3>
                <p className="max-w-[400px] text-base leading-[1.55] text-muted">{step.body}</p>
              </div>
              <div className="hidden xl:block">{visuals[i]}</div>
            </li>
          ))}
        </ol>
        <div className="mt-8 xl:hidden">
          <AudienceCard compact />
        </div>
      </div>
    </section>
  );
}

function RatesBand({ rates }: { rates: ReturnType<typeof sampleRates> }) {
  const { reel } = rates;
  // Scale: $0 to 1.25 × the high end, so the band sits inside the track.
  const max = Math.ceil((reel.high * 1.25) / 50) * 50;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round((max * t) / 10) * 10);
  const left = (reel.low / max) * 100;
  const width = ((reel.high - reel.low) / max) * 100;
  return (
    <section id="rates" aria-labelledby="rates-heading" className="scroll-mt-4 bg-muted-surface py-16 xl:py-28">
      <div className={`${CONTAINER} grid gap-7 xl:grid-cols-[minmax(0,1fr)_640px] xl:gap-16`}>
        <div className="flex flex-col gap-6">
          <p className={EYEBROW}>{LANDING_RATES.eyebrow}</p>
          <h2 id="rates-heading" className={`${SERIF} text-[40px] leading-[1.02] tracking-[-0.02em] xl:text-[64px]`}>
            {LANDING_RATES.heading(rates.reelRange)}
          </h2>
          <p className="hidden max-w-[500px] text-lg leading-[1.55] text-muted md:block">{LANDING_RATES.body}</p>
        </div>
        <div
          aria-hidden="true"
          className="flex min-w-0 flex-col gap-7 rounded-[20px] bg-card p-5 shadow-[0_2px_6px_rgb(42_36_28/0.05),0_24px_60px_rgb(42_36_28/0.1)] md:rounded-3xl md:p-8"
        >
          <div className="flex flex-col gap-1">
            <span className={`${MONO_LABEL} text-xs text-muted`}>Reel · suggested range</span>
            <span className={`${SERIF} text-[52px] leading-none tabular-nums md:text-[88px]`}>{rates.reelRange}</span>
          </div>
          <div className="flex flex-col gap-2">
            <div className="relative h-3 rounded-full bg-muted-surface">
              <span className="absolute h-3 rounded-full bg-muted opacity-35" style={{ left: `${left}%`, width: `${width}%` }} />
            </div>
            <div className="hidden justify-between font-mono text-[11px] tabular-nums text-muted md:flex">
              {ticks.map((t) => (
                <span key={t}>{usd(t)}</span>
              ))}
            </div>
          </div>
          <dl className={`flex flex-col border-t ${RULE}`}>
            {[
              ["Typical Reel reach", `${S.medianReachLabel} people`],
              ["Engagement rate", `${(S.engagementRate * 100).toFixed(1)}%`],
              ["Priced at", rates.cpm],
            ].map(([key, value]) => (
              <div key={key} className={`flex justify-between gap-4 border-b py-3 text-sm md:text-[15px] ${RULE}`}>
                <dt className="text-muted">{key}</dt>
                <dd className="text-right font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="hidden grid-cols-3 gap-2.5 md:grid">
            {rates.formats.map((f) => (
              <div key={f.name} className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-muted-surface p-3">
                <span className="text-[13px] text-muted">{f.name}</span>
                <span className="text-lg font-semibold tabular-nums">{f.price}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section id="pricing" aria-labelledby="pricing-heading" className="scroll-mt-4 py-16 xl:py-28">
      <div className={`${CONTAINER} flex flex-col gap-10 md:gap-14`}>
        <div className="flex flex-col gap-3 md:items-center md:text-center">
          <p className={EYEBROW}>{LANDING_PRICING.eyebrow}</p>
          <h2 id="pricing-heading" className={`${SERIF} text-[38px] leading-[1.05] tracking-[-0.02em] xl:text-[56px]`}>
            {LANDING_PRICING.heading}
          </h2>
        </div>
        <div className="mx-auto grid w-full max-w-[1040px] gap-6 md:grid-cols-2">
          {LANDING_PRICING.plans.map((plan, i) => {
            const pro = i === 1;
            return (
              <PlanCard
                key={plan.name}
                tone={pro ? "inverse" : "default"}
                variant={pro ? "surface" : "outlined"}
                shape="rounded"
                headerless
                padding="none"
                className="rounded-[20px] md:rounded-3xl"
              >
                <div className="flex h-full flex-col gap-6 p-6 md:p-9">
                <div className="flex flex-col gap-2">
                  <h3 className="text-xl font-semibold">{plan.name}</h3>
                  <p className="flex items-baseline gap-2">
                    <span className={`${SERIF} text-[56px] leading-none`}>{plan.price}</span>
                    <span className={pro ? "text-[15px] opacity-75" : "text-[15px] text-muted"}>{plan.period}</span>
                  </p>
                </div>
                <ul className="flex flex-col gap-3">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-base">
                      <Check aria-hidden="true" className="mt-1 size-4 shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto">
                  <Button
                    role={pro ? "inverse" : "outline"}
                    size="lg"
                    width="fill"
                    className="w-full"
                    render={<a href={SIGN_IN_PATH} />}
                  >
                    {plan.cta}
                  </Button>
                </div>
                </div>
              </PlanCard>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function LandingFooter() {
  const links: { href: string; label: string }[] = LANDING_FOOTER.columns.flatMap((c) => [...c.links]);
  return (
    <Band as="footer" tone="inverse" spacing="none" className={`${BAND_RESET} overflow-clip pt-14 xl:pt-24`}>
      <div className={CONTAINER}>
        <div className="grid gap-10 pb-10 xl:grid-cols-[1.4fr_1fr_1fr] xl:pb-16">
          <div className="flex flex-col items-start gap-5">
            <h2 className={`${SERIF} text-[32px] leading-[1.08] xl:text-[40px]`}>{LANDING_FOOTER.heading}</h2>
            <Button role="inverse" size="lg" render={<a href={SIGN_IN_PATH} />}>
              {LANDING_CTA}
            </Button>
          </div>
          {LANDING_FOOTER.columns.map((column) => (
            <nav key={column.label} aria-label={column.label} className="hidden flex-col gap-3 xl:flex">
              <p className={`${MONO_LABEL} pb-1 opacity-70`}>{column.label}</p>
              <ul className="flex flex-col gap-3">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <TextLink href={link.href} className={`${TAP} text-[15px]`}>
                      {link.label}
                    </TextLink>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <nav aria-label="Footer" className="xl:hidden">
            <ul className="grid grid-cols-2 gap-x-4">
              {links.map((link) => (
                <li key={link.label}>
                  <TextLink href={link.href} className="inline-block py-2.5 text-[15px]">
                    {link.label}
                  </TextLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p
          aria-hidden="true"
          className={`${SERIF} -ml-3 -mb-[0.13em] select-none whitespace-nowrap text-[min(25vw,372px)] leading-[0.78] tracking-[-0.05em]`}
        >
          {LANDING_FOOTER.wordmark}
        </p>
      </div>
    </Band>
  );
}
