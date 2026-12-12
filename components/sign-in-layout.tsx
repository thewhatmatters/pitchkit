"use client";


import type { ReactNode } from "react";
import { Avatar, Badge, Card, TextLink } from "@/components/wmds";
import {
  SAMPLE_KIT_LINE,
  SAMPLE_KIT_LINK,
  SAMPLE_KIT_NOTE,
  SIGN_IN_HEADLINE,
  SIGN_IN_SAMPLE,
  SIGN_IN_SUPPORTING,
  SIGN_IN_SUPPORTING_PHONE,
  SUPPORT_EMAIL,
} from "@/lib/copy";

/**
 * 44px hit area for a 14px text link (20px line + 12px above and below), type size unchanged; the
 * negative margin keeps the layout where it was.
 */
const TAP_TARGET_CLASS = "inline-block py-3 -my-3";

/** The public demo kit: what "See a sample kit" opens. */
export const SAMPLE_KIT_HREF = "/k/demo";

/**
 * Sign-in page, Product Designer's sample-kit layout (Wonder "01 Sign in", fixes 4 + 5): the form
 * column (460px max) on the light page beside a sample kit in the kit's own paper theme. Phones
 * stack the form first, then a paper strip with a "See a sample kit" row and Privacy / Support.
 * Every sign-in step (email, code, link confirm, Instagram fallback) renders its form in `children`.
 */
export function SignInLayout({ children, before }: { children: ReactNode; before?: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-body lg:grid-cols-2 lg:grid-rows-none">
      {before}
      <div className="flex min-w-0 flex-col gap-6 px-4 pb-6 pt-7 sm:px-10 lg:justify-center lg:gap-9 lg:px-24 lg:py-12">
        <p className="flex items-center gap-2 text-fg">
          <span aria-hidden="true" className="size-[22px] shrink-0 rounded-md bg-primary lg:size-6 lg:rounded-[7px]" />
          <span className="type-heading-4 text-base font-semibold lg:text-[17px]">Pitchkit</span>
        </p>
        <div className="flex max-w-[460px] flex-col gap-2.5 lg:gap-3.5">
          <h1 className="type-display-1 text-balance text-fg [--font-display:var(--font-serif)] [--font-display-weight:400] [--text-display-1-leading:1.05] [--text-display-1-size:2.375rem] [letter-spacing:-0.02em] lg:[--text-display-1-size:3.5rem]">
            {SIGN_IN_HEADLINE}
          </h1>
          <p className="type-body text-base text-muted lg:hidden">{SIGN_IN_SUPPORTING_PHONE}</p>
          <p className="type-body hidden text-muted lg:block lg:text-[17px]">{SIGN_IN_SUPPORTING}</p>
        </div>
        <Card variant="outlined" shape="rounded" headerless padding="none" className="max-w-[460px]">
          <Card.Body>
            <div className="flex flex-col gap-3 p-4 lg:gap-3.5 lg:p-5">{children}</div>
          </Card.Body>
        </Card>
        <nav aria-label="Pitchkit" className="type-body hidden gap-5 text-sm lg:flex">
          <TextLink href={SAMPLE_KIT_HREF} className={TAP_TARGET_CLASS}>
            {SAMPLE_KIT_LINK}
          </TextLink>
          <FooterLinks />
        </nav>
      </div>

      <div data-theme="paper" className="flex min-w-0 flex-col gap-3 bg-body px-4 py-5 text-fg lg:justify-center lg:gap-4 lg:p-14">
        <SampleKitRow />
        <nav aria-label="Pitchkit" className="type-body flex justify-center gap-5 text-sm lg:hidden">
          <FooterLinks />
        </nav>
        <SampleKitCard />
      </div>
    </main>
  );
}

function FooterLinks() {
  return (
    <>
      <TextLink href="/privacy" className={TAP_TARGET_CLASS}>
        Privacy
      </TextLink>
      <TextLink href={`mailto:${SUPPORT_EMAIL}`} className={TAP_TARGET_CLASS}>
        Support
      </TextLink>
    </>
  );
}

/** Phones: one tappable row to the sample kit. */
function SampleKitRow() {
  return (
    <a
      href={SAMPLE_KIT_HREF}
      className="flex items-center gap-3 rounded-2xl bg-surface p-3 text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-body lg:hidden"
    >
      <img src={SIGN_IN_SAMPLE.thumb} alt="" width={56} height={70} className="h-[70px] w-14 shrink-0 rounded-[10px] object-cover" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="type-label font-semibold">{SAMPLE_KIT_LINK}</span>
        <span className="type-supporting text-[13px] text-muted">{SAMPLE_KIT_LINE}</span>
      </span>
    </a>
  );
}

/**
 * Desktop: an illustration of a kit (SAMPLE data, labelled). Nothing in it is interactive; the
 * "See a sample kit" link in the form column opens the real demo kit.
 */
function SampleKitCard() {
  const s = SIGN_IN_SAMPLE;
  return (
    <figure className="hidden flex-col gap-4 lg:flex" aria-label={SAMPLE_KIT_NOTE}>
      <Card variant="surface" shape="rounded" headerless padding="none" className="shadow-[0_24px_60px_rgb(42_36_28/0.12)]">
        <Card.Body>
          <div className="flex flex-col gap-5 p-6">
            <div className="flex items-center gap-3">
              <Avatar name={s.name} size="md" />
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="type-label font-semibold">{s.name}</p>
                <p className="type-supporting text-muted">{s.byline}</p>
              </div>
              <Badge variant="success" emphasis="muted">
                {s.badge}
              </Badge>
            </div>
            <p className="type-display-3 text-pretty [--font-display-weight:400]">{s.sentence}</p>
            <dl className="grid grid-cols-3 gap-2">
              {s.stats.map((stat) => (
                <div key={stat.label} className="flex flex-col gap-0.5 rounded-xl bg-muted-surface px-3 py-2.5">
                  <dt className="type-caption text-[11px] font-medium uppercase tracking-[0.08em] text-muted">{stat.label}</dt>
                  <dd className="type-heading-4 text-xl font-semibold">{stat.value}</dd>
                </div>
              ))}
            </dl>
            <div className="grid grid-cols-3 gap-2">
              {s.posts.map((post) => (
                <img
                  key={post.src}
                  src={post.src}
                  alt={post.alt}
                  width={400}
                  height={483}
                  className="h-[170px] w-full rounded-[10px] object-cover"
                />
              ))}
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="type-supporting text-muted">{s.rates}</p>
              <span
                aria-hidden="true"
                className="type-label inline-flex h-10 items-center rounded-full bg-[var(--color-brand-surface)] px-[18px] font-medium text-[var(--color-on-brand-surface)]"
              >
                {s.email}
              </span>
            </div>
          </div>
        </Card.Body>
      </Card>
      <figcaption className="type-supporting text-center text-[13px] text-muted">{SAMPLE_KIT_NOTE}</figcaption>
    </figure>
  );
}
