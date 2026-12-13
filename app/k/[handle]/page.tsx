import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { KitProfileLayout } from "@/components/kit-profile";
import { KIT_PAGE_CLASS, KIT_THEME_GROUND_CLASS } from "@/components/pattern-tokens";
import { SupportFooter } from "@/components/support-footer";
import { hasLiveAuthSecrets, readSecrets } from "@/lib/env";
import { assemblePublicKit, kitPath } from "@/lib/kit";
import { followerHistoryPoints, kitExtrasFromStored } from "@/lib/kit-layout";
import { kitShareMetadata } from "@/lib/kit-metadata";
import { PITCHKIT_WMDS_THEME } from "@/lib/kit-profile";
import { publicRates } from "@/lib/rate-card";
import {
  parseKitSample,
  SAMPLE_AUDIENCE,
  SAMPLE_EXTRAS,
  SAMPLE_PAST_BRANDS,
  SAMPLE_PITCH,
  SAMPLE_QUOTE,
  sampleFollowerMonths,
} from "@/lib/kit-sample";
import { loadKitFollowerHistory } from "@/lib/owner-history-load";
import { DEMO_HANDLE, seedOwnerMedia } from "@/lib/seed";
import { resolveSession, SESSION_COOKIE } from "@/lib/session";
import { toClientUser } from "@/lib/schema";
import { hiddenOverlayForHandle, loadPublicKit } from "@/lib/store";

type KitPageProps = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ sample?: string; theme?: string }>;
};

export async function generateMetadata({ params }: KitPageProps): Promise<Metadata> {
  const { handle } = await params;
  const overlay = await hiddenOverlayForHandle(handle);
  const kit = await loadPublicKit(handle, new Date(), overlay);
  if (!kit) {
    return { title: "Not found" };
  }

  const title = `${kit.user.name} (@${kit.user.handle})`;
  const description = "Instagram media kit on Pitchkit.";
  return {
    title,
    description,
    ...kitShareMetadata(kit, { title, description, url: kitPath(kit.user.handle) }),
  };
}

export default async function KitPage({ params, searchParams }: KitPageProps) {
  const { handle } = await params;
  const now = new Date();
  const overlay = await hiddenOverlayForHandle(handle);
  const loaded = await loadPublicKit(handle, now, overlay);
  if (!loaded) {
    notFound();
  }

  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");

  // Preview-only sample (seed `demo`, no live Instagram secrets): every section, any theme.
  const query = await searchParams;
  const sample =
    handle === DEMO_HANDLE && !hasLiveAuthSecrets(await readSecrets("page"))
      ? parseKitSample(query.sample, query.theme)
      : null;
  // The sample uses the owner seed rows, which carry example Insights (reach, saves).
  const kit = sample
    ? (assemblePublicKit(loaded.user, seedOwnerMedia, now, { intro: loaded.intro, theme: loaded.theme }) ?? loaded)
    : loaded;
  const theme = sample?.theme ?? kit.theme;
  const storedRates = publicRates(loaded.rate_card, now);
  const followerHistory = sample
    ? followerHistoryPoints(sampleFollowerMonths(now))
    : await loadKitFollowerHistory(kit.user.id);

  return (
    <div data-theme={PITCHKIT_WMDS_THEME[theme]} className={KIT_THEME_GROUND_CLASS}>
      <main className={KIT_PAGE_CLASS}>
        <KitProfileLayout
          user={toClientUser(kit.user)}
          posts={kit.posts}
          engagementRate={kit.engagementRate}
          typicalReach={kit.typicalReach}
          typicalSaves={kit.typicalSaves}
          hasInsights={kit.hasInsights}
          audience={sample ? SAMPLE_AUDIENCE : kit.audience}
          intro={kit.intro}
          pastBrands={sample ? SAMPLE_PAST_BRANDS : kit.past_brands}
          theme={theme}
          followerHistory={followerHistory}
          extras={
            sample
              ? {
                  ...SAMPLE_EXTRAS,
                  // Stored rates win over the sample ones once the demo owner saves some.
                  rates: storedRates ?? (sample.mode === "pitch" ? SAMPLE_QUOTE : SAMPLE_EXTRAS.rates),
                }
              : kitExtrasFromStored({ ...kit, rates: storedRates })
          }
          pitch={sample?.mode === "pitch" ? SAMPLE_PITCH : null}
          showCreateBand={session == null}
        />
        <SupportFooter />
      </main>
    </div>
  );
}
