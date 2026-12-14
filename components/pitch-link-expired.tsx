import { ArrowRight } from "lucide-react";
import { SERIF } from "@/components/landing/classes";
import { Avatar, Button, SkipLink, TextLink } from "@/components/wmds";
import {
  LANDING_SKIP,
  MAKE_YOUR_OWN_KIT,
  PITCH_EXPIRED_TITLE,
  pitchExpiredBody,
  pitchExpiredButton,
  SUPPORT_EMAIL,
} from "@/lib/copy";
import { kitPath } from "@/lib/kit";
import { SITE_ORIGIN } from "@/lib/og-card";

/** 44px hit area on a short footer link without moving the layout. */
const TAP = "inline-flex min-h-11 items-center";
const SITE_HOST = new URL(SITE_ORIGIN).host;

/**
 * Archived pitch link (Product Designer's "Pitch Link Expired", Wonder PitchKit → 09 App shell
 * directions, 2026-12-13): the creator closed the pitch, so the brand gets a way to their public kit.
 * Kit paper ground whatever the creator's theme. Never the brand's name, the offer or the price.
 * Static: nothing animates, no script of its own. The brand row is not a link, so the first Tab
 * stop after the skip link is the button.
 */
export function PitchLinkExpired({
  name,
  handle,
  showCreateLink,
}: {
  /** Creator display name, else `@handle`. */
  name: string;
  handle: string;
  /** Make your own kit: signed-out visitors only (same rule as the public kit). */
  showCreateLink: boolean;
}) {
  const kitHref = kitPath(handle);
  return (
    <div data-theme="paper" className="flex min-h-dvh flex-col overflow-x-clip bg-body text-fg">
      <SkipLink target="main">{LANDING_SKIP}</SkipLink>
      <header className="flex h-[60px] shrink-0 items-center px-4 md:h-[72px] md:px-8">
        <span className="flex items-center gap-2.5">
          <span aria-hidden="true" className="size-6 shrink-0 rounded-full bg-fg" />
          <span className="text-[15px] font-semibold">Pitchkit</span>
        </span>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 flex-col px-4 pb-16 pt-16 outline-none md:items-center md:px-8 md:pt-[120px]"
      >
        <div className="flex w-full min-w-0 max-w-[520px] flex-col items-start gap-6 md:items-center md:text-center">
          {/* WMDS Avatar has no 56 / 64px size (lg is 48, xl 128); the class sets the spec's size. */}
          <Avatar name={name} size="lg" className="size-14 md:size-16" />
          <div className="flex w-full min-w-0 flex-col gap-3 md:items-center">
            <h1 className={`${SERIF} text-[36px] leading-[1.08] tracking-[-0.01em] text-balance md:text-[48px]`}>
              {PITCH_EXPIRED_TITLE}
            </h1>
            <p className="text-base [overflow-wrap:anywhere] md:max-w-[440px] md:text-[17px]">{pitchExpiredBody(name)}</p>
          </div>
          <div className="flex w-full flex-col items-center gap-6 md:w-auto">
            <Button
              role="primary"
              size="lg"
              endIcon={<ArrowRight aria-hidden="true" />}
              render={<a href={kitHref} />}
              className="w-full md:w-auto"
            >
              {pitchExpiredButton(name)}
            </Button>
            <p className="max-w-full text-center font-mono text-[13px] text-muted [overflow-wrap:anywhere]">
              {`${SITE_HOST}${kitHref}`}
            </p>
          </div>
        </div>
      </main>
      <footer className="flex min-h-[72px] shrink-0 flex-wrap items-center justify-center gap-x-6 px-4">
        {showCreateLink ? (
          <TextLink href="/signin" className={TAP}>
            {MAKE_YOUR_OWN_KIT}
          </TextLink>
        ) : null}
        <TextLink href="/privacy" className={TAP}>
          Privacy
        </TextLink>
        <TextLink href={`mailto:${SUPPORT_EMAIL}`} className={TAP}>
          Support
        </TextLink>
      </footer>
    </div>
  );
}
