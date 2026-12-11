import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { notFound } from "next/navigation";
import {
  CREATOR_INSIGHTS_BODY_BAND_CLASS,
  CREATOR_INSIGHTS_BODY_INNER_CLASS,
  CREATOR_INSIGHTS_HEADER_BAND_CLASS,
  CREATOR_INSIGHTS_PAGE_CLASS,
  PATTERN_BRAND_CLASS,
  PATTERN_TOPBAR_CLASS,
} from "@/components/pattern-tokens";
import { PitchBand, PitchViewsNote } from "@/components/pitch-band";
import { PitchBeacon } from "@/components/pitch-beacon";
import { ShareableKit } from "@/components/shareable-kit";
import { SupportFooter } from "@/components/support-footer";
import { kitPath } from "@/lib/kit";
import { formatValidUntil, loadPitchPage, pitchTitle } from "@/lib/pitch-page";
import { pitchPath } from "@/lib/pitches";
import { resolveSession, SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

type PitchPageProps = {
  params: Promise<{ handle: string; slug: string }>;
};

const NOINDEX = { index: false, follow: false, nocache: true } as const;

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
  const title = pitchTitle(page.kit, page.pitch);
  const description = page.pitch
    ? `Instagram media kit prepared for ${page.pitch.brand_name} on Pitchkit.`
    : "Instagram media kit on Pitchkit.";
  return {
    title,
    description,
    robots: NOINDEX,
    openGraph: {
      title,
      description,
      url: page.pitch ? pitchPath(page.kit.user.handle, page.pitch.slug) : kitPath(page.kit.user.handle),
    },
  };
}

export default async function PitchPage({ params }: PitchPageProps) {
  const { handle, slug } = await params;
  const page = await loadForRequest(handle, slug);
  if (!page) {
    notFound();
  }
  const { kit, pitch } = page;

  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");

  return (
    <main data-theme={kit.theme} className={CREATOR_INSIGHTS_PAGE_CLASS}>
      <div className={CREATOR_INSIGHTS_HEADER_BAND_CLASS}>
        <header className={PATTERN_TOPBAR_CLASS}>
          <span className={PATTERN_BRAND_CLASS}>Pitchkit</span>
        </header>
      </div>
      <div className={CREATOR_INSIGHTS_BODY_BAND_CLASS}>
        <div className={CREATOR_INSIGHTS_BODY_INNER_CLASS}>
          {pitch ? (
            <PitchBand
              brandName={pitch.brand_name}
              note={pitch.note}
              validUntil={pitch.valid_until ? formatValidUntil(pitch.valid_until) : null}
            />
          ) : null}
          <ShareableKit
            user={kit.user}
            posts={kit.posts}
            engagementRate={kit.engagementRate}
            typicalReach={kit.typicalReach}
            typicalSaves={kit.typicalSaves}
            reachSeries={kit.reach_series}
            hasInsights={kit.hasInsights}
            countries={kit.audience?.country}
            intro={kit.intro}
            pastBrands={kit.past_brands}
            showCreateBand={session == null}
          />
          {pitch ? <PitchViewsNote creatorName={kit.user.name || `@${kit.user.handle}`} /> : null}
        </div>
      </div>
      <SupportFooter />
      {/* Tracked only on a live pitch, never for a signed-in Pitchkit user (owner views are not counted). */}
      {pitch && session == null ? <PitchBeacon slug={pitch.slug} /> : null}
    </main>
  );
}
