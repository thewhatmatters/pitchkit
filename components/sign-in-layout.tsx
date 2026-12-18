"use client";


import type { ReactNode } from "react";
import { Avatar, Badge, Card, TextLink } from "@/components/wmds";
import {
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

const SIGN_IN_COLUMN_ID = "sign-in-column";

/**
 * Before the email card and the code card swap in place: pin the form column's content where it is
 * (desktop centres it vertically), so the headline doesn't jump when the card changes height. The
 * card grows or shrinks below it instead.
 */
export function freezeSignInColumn(): void {
  const column = document.getElementById(SIGN_IN_COLUMN_ID);
  const first = column?.firstElementChild;
  if (!column || !first || column.dataset.frozen) return;
  const offset = first.getBoundingClientRect().top - column.getBoundingClientRect().top;
  column.dataset.frozen = "1";
  column.style.justifyContent = "flex-start";
  column.style.paddingTop = `${offset}px`;
}

/**
 * Sign-in page, Product Designer's sample-kit layout (Wonder "01 Sign in", fixes 4 + 5): the form
 * column (460px max) on the light page beside a sample kit in the kit's own paper theme (lg+ only).
 * Phones show the form column alone, with Privacy / Support under the form Card.
 * Every sign-in step (email, code, link confirm, Instagram fallback) renders its form in `children`.
 */
export function SignInLayout({ children, before }: { children: ReactNode; before?: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-body lg:grid-cols-2">
      {before}
      <div id={SIGN_IN_COLUMN_ID} className="flex min-w-0 flex-col gap-6 px-4 pb-6 pt-7 sm:px-10 lg:justify-center lg:gap-9 lg:px-24 lg:py-12">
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
        <nav aria-label="Pitchkit" className="type-body flex gap-5 text-sm">
          <TextLink href="/privacy" className={TAP_TARGET_CLASS}>
            Privacy
          </TextLink>
          <TextLink href="/terms" className={TAP_TARGET_CLASS}>
            Terms
          </TextLink>
          <TextLink href={`mailto:${SUPPORT_EMAIL}`} className={TAP_TARGET_CLASS}>
            Support
          </TextLink>
        </nav>
      </div>

      <div data-theme="paper" className="hidden min-w-0 flex-col justify-center bg-body p-14 text-fg lg:flex">
        <SampleKitCard />
      </div>
    </main>
  );
}

/**
 * Desktop: an illustration of a kit (SAMPLE data, labelled). Nothing in it is interactive.
 */
function SampleKitCard() {
  const s = SIGN_IN_SAMPLE;
  return (
    <figure className="flex flex-col gap-4" aria-label={SAMPLE_KIT_NOTE}>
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
