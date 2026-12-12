import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { OwnerWorkspace } from "@/components/owner-workspace";
import { hasLiveAuthSecrets, readSecrets } from "@/lib/env";
import { HIDDEN_COOKIE, parseHiddenOverlay } from "@/lib/hidden-kit";
import { insightsGate, resolveSession, SESSION_COOKIE, SIGN_IN_PATH } from "@/lib/session";
import { loadOwnerHistory } from "@/lib/owner-history-load";
import { loadOwnerPitches } from "@/lib/pitch-page";
import { markOwnerBrowser } from "@/lib/pitch-owner-mark";
import { ownerTokenStatus, tokenBanner } from "@/lib/owner-history";
import { sampleOwnerHistory } from "@/lib/seed-history";
import { followerHistoryPoints } from "@/lib/kit-layout";
import { SAMPLE_AUDIENCE, SAMPLE_EXTRAS, SAMPLE_PAST_BRANDS, sampleFollowerMonths } from "@/lib/kit-sample";
import { DEMO_HANDLE } from "@/lib/seed";
import { toClientUser } from "@/lib/schema";
import { hiddenOverlayForHandle, loadOwnerKit } from "@/lib/store";

type InsightsProps = {
  searchParams: Promise<{
    grid?: string;
    refresh?: string;
    menu?: string;
    view?: string;
    token?: string;
    history?: string;
    sample?: string;
  }>;
};

export default async function InsightsPage({ searchParams }: InsightsProps) {
  const { grid, refresh, menu, view, token, history: historyParam, sample: sampleParam } = await searchParams;
  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (!insightsGate(session)) {
    redirect(SIGN_IN_PATH);
  }

  const gridReady = grid !== "pulling";
  const retrieving = grid === "retrieving";
  const overlay = await hiddenOverlayForHandle(
    session.handle,
    parseHiddenOverlay(cookieStore.get(HIDDEN_COOKIE)?.value),
  );
  const ownerKit = await loadOwnerKit(session.handle, new Date(), overlay, {
    refresh: refresh === "1",
    access: "page",
  });
  if (!ownerKit) {
    redirect(SIGN_IN_PATH);
  }

  const now = new Date();
  const loaded = await loadOwnerHistory(session.userId, now, "page");
  const pitches = await loadOwnerPitches(session.userId, session.handle, now, "page");
  if (pitches != null) {
    // Their own taps on pitch links from this network are not counted (see pitch-owner-mark).
    await markOwnerBrowser(session.userId, (await headers()).get("cf-connecting-ip"), "page", now);
  }

  // Preview/demo builds only: production has live Instagram secrets, so these stay off there.
  const previewOnly = !hasLiveAuthSecrets(await readSecrets("page"));
  const menuOpenOnLoad = menu === "open" && previewOnly;
  const previewToken = previewOnly && (token === "expiring" || token === "dead") ? token : null;
  const history = previewOnly && historyParam === "sample" ? sampleOwnerHistory(now) : loaded.history;
  // `?sample=kit`: same gate as `/k/demo?sample=kit` (seed `demo`, no live secrets). Fills the
  // PitchKit tab with the kit sample (display only: saves still go to the demo's real profile).
  const sample = previewOnly && session.handle === DEMO_HANDLE && sampleParam === "kit";
  // The sample is exactly the public `/k/demo?sample=kit` fixture, so the two views compare one to one.
  const details = sample
    ? {
        contact_email: SAMPLE_EXTRAS.contactEmail ?? null,
        topics: [...(SAMPLE_EXTRAS.topics ?? [])],
        city: SAMPLE_EXTRAS.city ?? null,
        reply_note: SAMPLE_EXTRAS.replyNote ?? null,
      }
    : ownerKit.details;
  const banner = tokenBanner(
    previewToken ??
      ownerTokenStatus({ stored: loaded.storedTokenStatus, tokenExpiresAt: ownerKit.user.token_expires_at, now }),
  );

  return (
    <OwnerWorkspace
      defaultMenuOpen={menuOpenOnLoad}
      user={toClientUser(ownerKit.user)}
      ownerPosts={ownerKit.posts}
      engagementRate={ownerKit.engagementRate}
      typicalReach={ownerKit.typicalReach}
      typicalSaves={ownerKit.typicalSaves}
      reachSeries={ownerKit.reach_series}
      hasInsights={ownerKit.hasInsights}
      audience={sample ? SAMPLE_AUDIENCE : ownerKit.audience}
      intro={ownerKit.intro}
      pastBrands={sample ? SAMPLE_PAST_BRANDS : ownerKit.past_brands}
      theme={ownerKit.theme}
      details={details}
      nonFollowerReachPercent={sample ? (SAMPLE_EXTRAS.nonFollowerReachPercent ?? null) : ownerKit.nonFollowerReachPercent}
      rateCard={ownerKit.rate_card}
      sampleRates={sample ? (SAMPLE_EXTRAS.rates ?? null) : null}
      kitFollowerHistory={sample ? followerHistoryPoints(sampleFollowerMonths(now)) : undefined}
      gridReady={gridReady}
      retrieving={retrieving}
      history={history}
      tokenBanner={banner}
      defaultView={
        view === "history" || view === "pitchkit" || (view === "pitches" && pitches != null) ? view : "insights"
      }
      pitches={pitches}
    />
  );
}
