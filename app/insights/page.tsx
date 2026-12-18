import { cookies, headers } from "next/headers";
import { engagementRate, typicalFromPosts } from "@/lib/engagement";
import {
  PREVIEW_FULL_AUDIENCE,
  PREVIEW_FULL_NON_FOLLOWER_PERCENT,
  previewFullReachFollowType,
  fullPreviewDaily,
  fullPreviewPosts,
} from "@/lib/preview-full-insights";
import { redirect } from "next/navigation";
import { KIT_PREVIEW_SIZE_COOKIE, parseKitPreviewSize } from "@/lib/kit-preview-size";
import { OwnerWorkspace } from "@/components/owner-workspace";
import { DEV_CONNECT_PREVIEW_EMAIL, hasLiveAuthSecrets, readSecrets } from "@/lib/env";
import { HIDDEN_COOKIE, parseHiddenOverlay } from "@/lib/hidden-kit";
import { insightsGate, resolveAccountSession, resolveSession, SESSION_COOKIE, SIGN_IN_PATH } from "@/lib/session";
import { loadOwnerHistory } from "@/lib/owner-history-load";
import { canChangeEmail, changeEmailDevPreview } from "@/lib/email-change";
import { loadOwnerPitches } from "@/lib/pitch-page";
import { markOwnerBrowser } from "@/lib/pitch-owner-mark";
import { EMPTY_OWNER_HISTORY, ownerTokenStatus, tokenBanner } from "@/lib/owner-history";
import { sampleDailyRows, sampleOwnerHistory } from "@/lib/seed-history";
import { PREVIEW_LOW_FOLLOWERS, lowPreviewDaily, lowPreviewReachFollowType, lowPreviewPosts, lowPreviewVariant, previewNow } from "@/lib/preview-low-insights";
import { settingsCancelledNote, settingsRefusalCopy } from "@/lib/copy";
import { sanitizeIgHandle } from "@/lib/handle";
import { shellViewFromQuery } from "@/lib/shell-tabs";
import { buildInsightsHistory, dailyPoints, snapshotToday } from "@/lib/week-rows";
import { SAMPLE_AUDIENCE, SAMPLE_EXTRAS, SAMPLE_PAST_BRANDS } from "@/lib/kit-sample";
import { DEMO_HANDLE } from "@/lib/seed";
import { toClientUser } from "@/lib/schema";
import { hiddenOverlayForHandle, loadOwnerKit } from "@/lib/store";

/** Dev/preview only (`?state=midnight`): an instant near midnight UTC. */
const PREVIEW_MIDNIGHT = "2026-11-30T23:30:00.000Z";
const PREVIEW_MIDNIGHT_EARLY = "2026-12-01T00:30:00.000Z";

/** Dev/preview only (`?state=long`): a long display name for the strip and rail. */
const PREVIEW_LONG_NAME = "Alessandra Montgomery-Okonkwo de la Fuente";

/** Dev/preview only: a long sign-in email for the contact offer at 390px. */
const PREVIEW_LONG_EMAIL = "alexandra.konstantinopoulou.collaborations@creative-studio-partners.example.com";

type InsightsProps = {
  searchParams: Promise<{
    grid?: string;
    refresh?: string;
    menu?: string;
    view?: string;
    token?: string;
    history?: string;
    sample?: string;
    contact?: string;
    range?: string;
    /** Preview builds only: `offline` shows the Kit offline state (see OfflineNotice). */
    state?: string;
    /** `/settings` forwards a refused connect here (Account shows the Notice). */
    error?: string;
    handle?: string;
    /** Preview builds only: pin "now" (ISO, or early / mid / late / dst; see RANDY_AT_PRESETS). */
    at?: string;
    /** Local `next dev` with PITCHKIT_DEV_CONNECT_PREVIEW=1 and no Supabase: `preview` fakes Change email. */
    change?: string;
  }>;
};

export default async function InsightsPage({ searchParams }: InsightsProps) {
  const {
    grid,
    refresh,
    menu,
    view,
    token,
    history: historyParam,
    sample: sampleParam,
    contact: contactParam,
    range: rangeParam,
    state: stateParam,
    error: errorParam,
    handle: refusedHandle,
    at: atParam,
    change: changeParam,
  } = await searchParams;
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

  const realNow = new Date();
  const loaded = await loadOwnerHistory(session.userId, realNow, "page");
  const pitches = await loadOwnerPitches(session.userId, session.handle, realNow, "page");
  if (pitches != null) {
    // Their own taps on pitch links from this network are not counted (see pitch-owner-mark).
    await markOwnerBrowser(session.userId, (await headers()).get("cf-connecting-ip"), "page", realNow);
  }

  // Preview/demo builds only: production has live Instagram secrets, so these stay off there.
  const previewOnly = !hasLiveAuthSecrets(await readSecrets("page"));
  // `?at=` (preview builds only): pin "now" for the date-state checks (docs/QA.md, the Randy fixture).
  const now = (previewOnly ? previewNow(atParam) : null) ?? realNow;
  const menuOpenOnLoad = menu === "open" && previewOnly;
  const previewToken = previewOnly && (token === "expiring" || token === "dead") ? token : null;
  // `?state=full` (preview builds, seed demo): every briefing part filled (lib/preview-full-insights.ts).
  // `?state=full-pending`: the same account the morning after a day (yesterday not sent, today in
  // progress), so the Daily reach tile shows the like-with-like comparison (QA CP-14).
  const fullPending = stateParam === "full-pending";
  const full = previewOnly && session.handle === DEMO_HANDLE && (stateParam === "full" || fullPending);
  const fullPosts = full ? fullPreviewPosts(ownerKit.posts, now) : null;
  const fullRecent = fullPosts ? fullPosts.filter((p) => now.getTime() - Date.parse(p.posted_at) <= 30 * 86_400_000) : null;
  // `?state=low` (preview builds, seed demo): an account like Randy's (lib/preview-low-insights.ts).
  // `low` = yesterday still pending (the Randy check); `low-gap` adds a real gap; `low-complete` has every day.
  const lowVariant = lowPreviewVariant(stateParam);
  const low = previewOnly && session.handle === DEMO_HANDLE && lowVariant != null;
  const lowPosts = low ? lowPreviewPosts(ownerKit.posts, now, lowVariant === "small" ? "in-range" : "real") : null;
  const sampleHistory = previewOnly && !low && (historyParam === "sample" || full);
  // `?history=empty` (preview builds only): no stored days, for the week table's empty state (QA HI-2).
  const emptyHistory = previewOnly && historyParam === "empty";
  const history = sampleHistory ? sampleOwnerHistory(now) : emptyHistory ? EMPTY_OWNER_HISTORY : loaded.history;
  const insightsHistory = buildInsightsHistory({
    daily: low ? dailyPoints(lowPreviewDaily(now, "demo", lowVariant ?? "pending")) : full ? dailyPoints(fullPreviewDaily(now, "demo", { pending: fullPending })) : sampleHistory ? dailyPoints(sampleDailyRows(now)) : emptyHistory ? [] : loaded.daily,
    media: emptyHistory ? [] : (lowPosts ?? fullPosts ?? ownerKit.posts),
    reachSeries: low ? null : ownerKit.reach_series,
    // Today = Instagram's current day (the Pacific date), the rule every series is keyed by.
    today: snapshotToday(now),
  });
  // Default tab: Insights; Kit during the first sync (no numbers yet) and when the kit is offline.
  const shell = shellViewFromQuery(view, rangeParam, {
    pitches: pitches != null,
    kitFirst: !gridReady || (previewOnly && stateParam === "offline"),
  });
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
        place: null,
      }
    : ownerKit.details;
  // `?view=pitchkit&contact=offer` (or `offer-long`): preview/demo builds only, the sign-in-email
  // contact offer on the seed demo (shown as if it had no contact email; confirming saves to the demo).
  const previewOffer =
    previewOnly && session.handle === DEMO_HANDLE && (contactParam === "offer" || contactParam === "offer-long")
      ? contactParam === "offer"
        ? DEV_CONNECT_PREVIEW_EMAIL
        : PREVIEW_LONG_EMAIL
      : null;
  const shownDetails = previewOffer ? { ...details, contact_email: null } : details;
  // Email accounts only (legacy Instagram-only sessions have no sign-in email). Read only when the kit
  // has no contact email, so an account that set one never has the offer looked up.
  // Email accounts only (legacy Instagram-only sessions have no sign-in email): the Account row.
  const accountSession = await resolveAccountSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  const devChangeEmail = changeParam === "preview" && (await changeEmailDevPreview());
  const accountEmail = devChangeEmail ? DEV_CONNECT_PREVIEW_EMAIL : (accountSession?.email ?? null);
  const changeEmail =
    devChangeEmail ||
    (await canChangeEmail(
      accountSession ? { email: accountSession.email, authUserId: accountSession.authUserId ?? null } : null,
    ));
  const signInEmail = previewOffer ?? (shownDetails.contact_email == null ? accountEmail : null);
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "pitchkit.app";
  const proto = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const banner = tokenBanner(
    previewToken ??
      ownerTokenStatus({ stored: loaded.storedTokenStatus, tokenExpiresAt: ownerKit.user.token_expires_at, now }),
  );

  // Preview builds only: `?state=first` (connected just now → Today first run) and `?state=long`
  // (a long name, for truncation checks). Display only; nothing is saved.
  // Preview builds only: `?state=midnight` pins every zoned value to an instant near midnight UTC
  // (connected / refreshed Nov 30 23:30 UTC, a hot post two days ago at 23:30 UTC) for the time-zone check.
  // `?state=midnight-early` is the same at 00:30 UTC (the day before in Los Angeles).
  const midnight = previewOnly && (stateParam === "midnight" || stateParam === "midnight-early");
  const midnightAt = stateParam === "midnight-early" ? PREVIEW_MIDNIGHT_EARLY : PREVIEW_MIDNIGHT;
  const midnightPostDay = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  const shownPosts = lowPosts
    ? lowPosts
    : fullPosts
    ? fullPosts
    : midnight
    ? ownerKit.posts.map((post, i) => ({
        ...post,
        fetched_at: midnightAt,
        ...(i === 0 ? { posted_at: `${midnightPostDay}${midnightAt.slice(10)}`, reach: (ownerKit.typicalReach ?? 1000) * 3 } : {}),
      }))
    : ownerKit.posts;
  const previewUser =
    low
      ? { ...ownerKit.user, followers: PREVIEW_LOW_FOLLOWERS }
      : midnight
      ? { ...ownerKit.user, connected_at: midnightAt }
      : previewOnly && stateParam === "first"
      ? { ...ownerKit.user, connected_at: now.toISOString() }
      : previewOnly && stateParam === "long"
        ? { ...ownerKit.user, name: PREVIEW_LONG_NAME, followers: 1_412_906 }
        : ownerKit.user;

  return (
    <OwnerWorkspace
      defaultMenuOpen={menuOpenOnLoad}
      previewSize={parseKitPreviewSize(cookieStore.get(KIT_PREVIEW_SIZE_COOKIE)?.value)}
      user={toClientUser(previewUser)}
      ownerPosts={shownPosts}
      engagementRate={lowPosts ? engagementRate(lowPosts) : fullRecent ? engagementRate(fullRecent) : ownerKit.engagementRate}
      typicalReach={lowPosts ? typicalFromPosts(lowPosts).typicalReach : fullRecent ? typicalFromPosts(fullRecent).typicalReach : ownerKit.typicalReach}
      typicalSaves={lowPosts ? typicalFromPosts(lowPosts).typicalSaves : fullRecent ? typicalFromPosts(fullRecent).typicalSaves : ownerKit.typicalSaves}
      reachSeries={low ? null : ownerKit.reach_series}
      hasInsights={ownerKit.hasInsights}
      audience={low ? null : full ? PREVIEW_FULL_AUDIENCE : sample ? SAMPLE_AUDIENCE : ownerKit.audience}
      intro={ownerKit.intro}
      pastBrands={sample ? SAMPLE_PAST_BRANDS : ownerKit.past_brands}
      theme={ownerKit.theme}
      details={shownDetails}
      signInEmail={signInEmail}
      nonFollowerReachPercent={
        low ? null : full ? PREVIEW_FULL_NON_FOLLOWER_PERCENT : sample ? (SAMPLE_EXTRAS.nonFollowerReachPercent ?? null) : ownerKit.nonFollowerReachPercent
      }
      reachFollowType={low ? (lowVariant === "none" ? null : lowPreviewReachFollowType(now)) : full || sample ? previewFullReachFollowType(now) : (ownerKit.reachFollowType ?? null)}
      rateCard={ownerKit.rate_card}
      sampleRates={sample ? (SAMPLE_EXTRAS.rates ?? null) : null}
      kitSample={sample}
      gridReady={gridReady}
      retrieving={retrieving}
      history={history}
      insightsHistory={insightsHistory}
      tokenBanner={banner}
      accountEmail={accountEmail}
      canChangeEmail={changeEmail}
      origin={`${proto}://${host}`}
      nowIso={now.toISOString()}
      defaultView={shell.view}
      defaultRange={shell.range}
      defaultEditing={shell.editing}
      refusal={settingsRefusalCopy(errorParam, sanitizeIgHandle(refusedHandle))}
      cancelledNote={settingsCancelledNote(errorParam, ownerKit.user.disconnected_at == null)}
      offline={previewOnly && stateParam === "offline"}
      pitches={pitches}
      pitchesNowIso={realNow.toISOString()}
    />
  );
}
