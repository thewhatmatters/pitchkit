import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { notFound } from "next/navigation";
import { KitProfileLayout } from "@/components/kit-profile";
import { KIT_PAGE_CLASS, KIT_THEME_GROUND_CLASS } from "@/components/pattern-tokens";
import { PitchPreviewBar, PitchViewsNote } from "@/components/pitch-band";
import { PitchBeacon } from "@/components/pitch-beacon";
import { PitchLinkExpired } from "@/components/pitch-link-expired";
import { SupportFooter } from "@/components/support-footer";
import { kitPath } from "@/lib/kit";
import { kitExtrasFromStored } from "@/lib/kit-layout";
import { PITCHKIT_WMDS_THEME } from "@/lib/kit-profile";
import { quoteRates } from "@/lib/pitch-quote";
import { publicRates } from "@/lib/rate-card";
import { loadKitFollowerHistory } from "@/lib/owner-history-load";
import { formatValidUntil, loadPitchPage, pitchTitle } from "@/lib/pitch-page";
import { pitchPath } from "@/lib/pitches";
import { toClientUser } from "@/lib/schema";
import { resolveSession, SESSION_COOKIE } from "@/lib/session";
import { kitShareMetadata } from "@/lib/kit-metadata";
import { PITCH_EXPIRED_TITLE } from "@/lib/copy";
import { OG_CARD_SIZE, OG_DEFAULT_ALT, OG_DEFAULT_PATH } from "@/lib/og-card";
import { setResponseStatus } from "@/lib/response-status";

export const dynamic = "force-dynamic";

type PitchPageProps = {
  params: Promise<{ handle: string; slug: string }>;
  searchParams?: Promise<{ preview?: string }>;
};

const NOINDEX = { index: false, follow: false, nocache: true } as const;

/**
 * Archived pitch: the static default share card and this page's title. Never the brand, the offer,
 * the price or the kit card.
 */
const EXPIRED_TITLE = `${PITCH_EXPIRED_TITLE} · Pitchkit`;
const EXPIRED_METADATA: Metadata = {
  title: { absolute: EXPIRED_TITLE },
  robots: NOINDEX,
  openGraph: {
    title: EXPIRED_TITLE,
    siteName: "Pitchkit",
    type: "website",
    images: [{ url: OG_DEFAULT_PATH, ...OG_CARD_SIZE, alt: OG_DEFAULT_ALT, type: "image/png" }],
  },
  twitter: { card: "summary_large_image", title: EXPIRED_TITLE, images: [{ url: OG_DEFAULT_PATH, alt: OG_DEFAULT_ALT }] },
};

/** One lookup (and one rate token) per request: metadata and page share it. */
const loadForRequest = cache(async (handle: string, slug: string) => {
  const ip = (await headers()).get("cf-connecting-ip");
  return loadPitchPage(handle, slug, new Date(), { ip: ip ?? "unknown" });
});

export async function generateMetadata({ params }: PitchPageProps): Promise<Metadata> {
  const { handle, slug } = await params;
  const page = await loadForRequest(handle, slug);
  if (!page) {
    return { title: "Not found", robots: NOINDEX };
  }
  if (!page.pitch) return EXPIRED_METADATA;
  const title = pitchTitle(page.kit, page.pitch);
  const description = page.pitch
    ? `Instagram media kit prepared for ${page.pitch.brand_name} on Pitchkit.`
    : "Instagram media kit on Pitchkit.";
  return {
    title,
    description,
    robots: NOINDEX,
    ...kitShareMetadata(page.kit, {
      title,
      description,
      url: page.pitch ? pitchPath(page.kit.user.handle, page.pitch.slug) : kitPath(page.kit.user.handle),
    }),
  };
}

export default async function PitchPage({ params, searchParams }: PitchPageProps) {
  const { handle, slug } = await params;
  const page = await loadForRequest(handle, slug);
  if (!page) {
    notFound();
  }
  const { kit, pitch } = page;

  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");

  // Archived (kit still live): "This link has expired", 410 (worker.ts), no beacon, so never an open.
  // Ordering guarantee: for an HTML request Next sends the status only once the shell has rendered,
  // and this page is in the shell (no loading.tsx, template or Suspense above it), the same rule that
  // gives notFound() its 404. So this call runs before handler.fetch resolves. Keep it that way
  // (lib/pitch-link-expired.test.ts checks). RSC requests stream at once and stay 200, as Next's
  // own notFound() does for them; the client router still renders this page.
  if (!pitch) {
    setResponseStatus(410);
    return (
      <PitchLinkExpired name={kit.user.name || `@${kit.user.handle}`} handle={kit.user.handle} showCreateLink={session == null} />
    );
  }

  const followerHistory = await loadKitFollowerHistory(kit.user.id);
  // Owner preview (Pitches tab → Preview): the owner's own session, so nothing is counted.
  const preview = (await searchParams)?.preview === "1" && session?.userId === kit.user.id;
  const pitchValidUntil = pitch?.valid_until ? formatValidUntil(pitch.valid_until) : null;
  // Quote for this brand, else the kit's own rates.
  const rates = pitch?.quote ? quoteRates(pitch.quote, pitchValidUntil) : publicRates(kit.rate_card);

  return (
    <div data-theme={PITCHKIT_WMDS_THEME[kit.theme]} className={KIT_THEME_GROUND_CLASS}>
      {preview ? <PitchPreviewBar /> : null}
      <main className={KIT_PAGE_CLASS}>
        <KitProfileLayout
          user={toClientUser(kit.user)}
          posts={kit.posts}
          postsPick={kit.postsPick}
          postsAt={kit.postsAt}
          engagementRate={kit.engagementRate}
          typicalReach={kit.typicalReach}
          typicalSaves={kit.typicalSaves}
          hasInsights={kit.hasInsights}
          audience={kit.audience}
          intro={kit.intro}
          pastBrands={kit.past_brands}
          theme={kit.theme}
          followerHistory={followerHistory}
          extras={kitExtrasFromStored({ ...kit, rates })}
          pitch={
            pitch
              ? {
                  brandName: pitch.brand_name,
                  note: pitch.note,
                  validUntil: pitchValidUntil,
                }
              : null
          }
          footnote={pitch ? <PitchViewsNote creatorName={kit.user.name || `@${kit.user.handle}`} /> : null}
          showCreateBand={session == null}
        />
        <SupportFooter />
        {/* Tracked only on a live pitch, never for a signed-in Pitchkit user (owner views are not counted). */}
        {pitch && session == null && !preview ? <PitchBeacon slug={pitch.slug} /> : null}
      </main>
    </div>
  );
}
