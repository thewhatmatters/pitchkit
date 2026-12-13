"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { KitSheet } from "@/components/kit-edit-sheet";
import { OwnerPitchKit } from "@/components/owner-pitchkit";
import { OwnerPitches } from "@/components/owner-pitches";
import { AccountView } from "@/components/shell/account-view";
import { EditBar, EditRail } from "@/components/shell/edit-rail";
import { InsightsView, RangeControl } from "@/components/shell/insights-view";
import { KitMenuSheet } from "@/components/shell/kit-menu-sheet";
import { KitRail } from "@/components/shell/kit-rail";
import { KitRailFrame } from "@/components/shell/kit-rail-frame";
import { KitStrip } from "@/components/shell/kit-strip";
import { OfflineNotice } from "@/components/shell/offline-notice";
import { ShareKitPanel, copyKitUrl } from "@/components/shell/share-kit";
import type { ShellKit, ShellKitStatus } from "@/components/shell/shell-kit";
import { NumbersRow, TodayView } from "@/components/shell/today-view";
import { SupportFooter } from "@/components/support-footer";
import { TokenStatusBanner } from "@/components/token-status-banner";
import { SkipLink, Tab, toast } from "@/components/wmds";
import {
  SHELL_PLAN_FREE,
  SHELL_PLAN_PRO,
  SHELL_SKIP_TO_TABS,
  SHELL_TABS_LABEL,
  TOAST_KIT_PROFILE_FAILED_DESCRIPTION,
  TOAST_KIT_PROFILE_FAILED_TITLE,
  TOAST_THEME_SAVED_TITLE,
  shellRefreshed,
  toastThemeSavedDescription,
  type RefusalNoticeCopy,
} from "@/lib/copy";
import { hasInsightsReach } from "@/lib/engagement";
import { creatorIdentityFromUser } from "@/lib/creator-identity";
import type { InsightsRange } from "@/lib/insights-range";
import { inventoryLastUpdated } from "@/lib/inventory";
import type { KitAudience } from "@/lib/kit";
import { excludeHiddenFromPublicKit, kitPath, selectSixPosts } from "@/lib/kit";
import { firstName, followerHistoryPoints, type FollowerHistoryPoint, type KitRates } from "@/lib/kit-layout";
import { saveKitProfile } from "@/lib/kit-profile-client";
import {
  EMPTY_KIT_DETAILS,
  PITCHKIT_THEME_DEFAULT,
  PITCHKIT_THEME_LABELS,
  normalizeIntro,
  type KitDetails,
  type PastBrand,
  type PitchKitTheme,
} from "@/lib/kit-profile";
import { EMPTY_OWNER_HISTORY, type OwnerHistory, type TokenBanner } from "@/lib/owner-history";
import type { PitchSummary } from "@/lib/pitch-views";
import { publicObjectUrl } from "@/lib/r2";
import { publicRates, type RateCard } from "@/lib/rate-card";
import type { ReachPoint } from "@/lib/reach-series";
import type { ClientUser, Media } from "@/lib/schema";
import { isShellTab, shellTabLabel, shellTabs, type ShellView } from "@/lib/shell-tabs";
import { doNextRows, railSentence, todayNumbers, todaySentence, todayVariant, type DoNextAction } from "@/lib/shell-today";
import type { InsightsHistory } from "@/lib/week-rows";

type OwnerWorkspaceProps = {
  user: ClientUser;
  ownerPosts: Media[];
  engagementRate: number | null;
  typicalReach: number | null;
  typicalSaves: number | null;
  reachSeries?: ReachPoint[] | null;
  hasInsights: boolean;
  audience?: KitAudience | null;
  intro?: string | null;
  pastBrands?: readonly PastBrand[];
  details?: KitDetails;
  nonFollowerReachPercent?: number | null;
  rateCard?: RateCard | null;
  /** Demo preview only (`?sample=kit`): rates the kit shows until real ones are saved. */
  sampleRates?: KitRates | null;
  /** Demo preview only: the kit's follower history (otherwise from `history.months`). */
  kitFollowerHistory?: FollowerHistoryPoint[];
  theme?: PitchKitTheme;
  gridReady: boolean;
  retrieving?: boolean;
  history?: OwnerHistory;
  insightsHistory: InsightsHistory;
  tokenBanner?: TokenBanner | null;
  /** The account's sign-in email (email accounts only): Account row + the contact offer. */
  signInEmail?: string | null;
  accountEmail?: string | null;
  /** Account plan, display only (the plan label and Account row). Nothing is gated on it; not loaded yet, so Free. */
  plan?: string | null;
  /** `https://pitchkit.app` (the request origin), so copy works the same on previews. */
  origin: string;
  defaultView?: ShellView;
  defaultRange?: InsightsRange;
  /** Pitch rows when SQL is available; null hides the Pitches tab. */
  pitches?: PitchSummary[] | null;
  /** `/settings?error=oauth_account_connected`: the refusal Notice on Account. */
  refusal?: RefusalNoticeCopy | null;
  /** Kit offline (Instagram disconnected): preview-only today, see OfflineNotice. */
  offline?: boolean;
  /** Preview/demo deep link (`?menu=open`): opens the phone kit menu. */
  defaultMenuOpen?: boolean;
};

function relativeAgo(iso: string | null, now: number): string | null {
  if (!iso) return null;
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Shell C "Kit rail" (Product Designer spec-c, Randy 2026-12-13). Desktop: the kit rail beside the
 * private side; phones: the kit strip over the tabs. Tabs come from `lib/shell-tabs.ts`. Account and
 * Edit kit are reached from the rail (or the phone kit menu). Every flow the old workspace had still
 * runs here: hide/restore and the editors (Edit kit), pitches, Refresh, Reconnect / Disconnect / Delete
 * and Sign out (Account), share.
 */
export function OwnerWorkspace(props: OwnerWorkspaceProps) {
  const {
    user,
    ownerPosts,
    engagementRate,
    typicalReach,
    typicalSaves,
    hasInsights,
    details = EMPTY_KIT_DETAILS,
    gridReady,
    retrieving = false,
    history = EMPTY_OWNER_HISTORY,
    insightsHistory,
    tokenBanner = null,
    pitches = null,
    origin,
  } = props;
  const [view, setView] = useState<ShellView>(props.defaultView ?? "today");
  const [range, setRange] = useState<InsightsRange>(props.defaultRange ?? "30d");
  const [posts, setPosts] = useState(ownerPosts);
  const [shareOpen, setShareOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(props.defaultMenuOpen ?? false);
  const [sheet, setSheet] = useState<KitSheet | null>(null);
  const [preview, setPreview] = useState(false);
  const [theme, setTheme] = useState<PitchKitTheme>(props.theme ?? PITCHKIT_THEME_DEFAULT);
  const [intro, setIntro] = useState(normalizeIntro(props.intro ?? null));
  const [now] = useState(() => new Date());

  useEffect(() => setPosts(ownerPosts), [ownerPosts]);

  // Keep the open view in the address bar so a reload or a shared link lands on the same tab.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (view === "today") url.searchParams.delete("view");
    else url.searchParams.set("view", view);
    if (view === "insights" && range !== "30d") url.searchParams.set("range", range);
    else url.searchParams.delete("range");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [view, range]);

  const tabs = shellTabs({ pitches: pitches != null });
  const identity = creatorIdentityFromUser(user, { lastSyncedAt: inventoryLastUpdated(posts) });
  const status: ShellKitStatus = !gridReady ? "reading" : props.offline ? "offline" : "live";
  const kitUrl = `${origin}${kitPath(user.handle)}`;

  const kit: ShellKit = useMemo(() => {
    const visible = selectSixPosts(excludeHiddenFromPublicKit(posts), now);
    return {
      handle: user.handle,
      name: identity.displayName ?? `@${user.handle}`,
      avatarUrl: identity.profilePictureUrl,
      subline: [`@${user.handle}`, details.topics[0], details.city].filter(Boolean).join(" · "),
      status,
      sentence: railSentence({ typicalReach, nonFollowerReachPercent: props.nonFollowerReachPercent ?? null, followers: user.followers }),
      followers: user.followers,
      typicalReach,
      engagementRate,
      posts: visible.slice(0, 3).map((p) => publicObjectUrl(p.r2_key)),
      kitUrl,
      kitHost: kitUrl.replace(/^https?:\/\//, ""),
      kitPath: kitPath(user.handle),
      themeLabel: PITCHKIT_THEME_LABELS[theme],
      planLabel: props.plan === "paid" ? SHELL_PLAN_PRO : SHELL_PLAN_FREE,
    };
  }, [posts, now, user, identity.displayName, identity.profilePictureUrl, details, status, typicalReach, engagementRate, props.nonFollowerReachPercent, props.plan, kitUrl, theme]);

  const insightsPostCount = posts.filter(hasInsightsReach).length;
  const variant = todayVariant({ gridReady, connectedAt: user.connected_at, now });
  const hasRates = publicRates(props.rateCard ?? null) != null || props.sampleRates != null;

  function openEdit(next: KitSheet | null = null) {
    setPreview(false);
    setView("edit");
    setSheet(next);
  }

  async function saveTheme(next: PitchKitTheme) {
    const previous = theme;
    setTheme(next);
    const result = await saveKitProfile({ theme: next });
    if (result.ok) {
      toast.add({ title: TOAST_THEME_SAVED_TITLE, description: toastThemeSavedDescription(PITCHKIT_THEME_LABELS[next]) });
    } else {
      setTheme(previous);
      toast.add({ title: TOAST_KIT_PROFILE_FAILED_TITLE, description: result.error || TOAST_KIT_PROFILE_FAILED_DESCRIPTION });
    }
  }

  function onDoNext(id: DoNextAction) {
    if (id === "copy") void copyKitUrl(kitUrl);
    else if (id === "intro") openEdit("profile");
    else if (id === "rates") openEdit("rates");
    else openEdit("theme");
  }

  const editing = view === "edit";
  const onTab = isShellTab(view);

  const rail = editing ? (
    <EditRail
      theme={theme}
      onThemeChange={(t) => void saveTheme(t)}
      onSheet={setSheet}
      preview={preview}
      onPreviewChange={setPreview}
      onDone={() => setView("today")}
    />
  ) : (
    <KitRail
      kit={kit}
      onShare={() => setShareOpen(true)}
      onEdit={() => openEdit()}
      onAccount={() => setView("account")}
      accountCurrent={view === "account"}
    />
  );

  const strip = editing ? (
    <EditBar title={shellTabLabel("edit")} preview={preview} onPreviewChange={setPreview} onDone={() => setView("today")} />
  ) : (
    <KitStrip kit={kit} resting={view === "today"} onMenu={() => setMenuOpen(true)} onShare={() => setShareOpen(true)} />
  );

  const refreshed = relativeAgo(inventoryLastUpdated(posts), now.getTime());
  const tabsEnd =
    view === "insights" ? (
      <RangeControl value={range} onChange={setRange} className="max-lg:hidden" />
    ) : view === "today" && refreshed && gridReady ? (
      <p className="type-eyebrow text-muted max-lg:hidden">{shellRefreshed(refreshed)}</p>
    ) : null;

  const followerHistory =
    props.kitFollowerHistory ??
    followerHistoryPoints(history.months.map((m) => ({ month: m.month, followersEnd: m.followersEnd, partial: m.partial })));

  let content: ReactNode;
  if (editing) {
    content = (
      <OwnerPitchKit
        inShell
        sheet={sheet}
        onSheetChange={setSheet}
        preview={preview}
        onPreviewChange={setPreview}
        onThemeChange={(t) => void saveTheme(t)}
        user={user}
        posts={posts}
        onPostsChange={setPosts}
        engagementRate={engagementRate}
        typicalReach={typicalReach}
        typicalSaves={typicalSaves}
        hasInsights={hasInsights}
        audience={props.audience}
        intro={intro}
        pastBrands={props.pastBrands}
        theme={theme}
        details={details}
        rateCard={props.rateCard}
        sampleRates={props.sampleRates}
        nonFollowerReachPercent={props.nonFollowerReachPercent}
        followerHistory={followerHistory}
        tokenBanner={tokenBanner ? <TokenStatusBanner banner={tokenBanner} /> : null}
        signInEmail={props.signInEmail}
      />
    );
  } else if (view === "account") {
    content = (
      <AccountView
        kit={kit}
        email={props.accountEmail ?? null}
        connectedAt={user.connected_at}
        plan={props.plan ?? null}
        refusal={props.refusal ?? null}
        onBack={() => setView("today")}
      />
    );
  } else if (view === "pitches" && pitches != null) {
    content = <OwnerPitches initialPitches={pitches} rateCard={props.rateCard} />;
  } else if (view === "insights") {
    content = (
      <InsightsView
        range={range}
        onRangeChange={setRange}
        history={insightsHistory}
        user={user}
        posts={posts}
        onPostsChange={setPosts}
        engagementRate={engagementRate}
        typicalReach={typicalReach}
        typicalSaves={typicalSaves}
        reachSeries={props.reachSeries}
        hasInsights={hasInsights}
        audience={props.audience}
        gridReady={gridReady}
        retrieving={retrieving}
        insightsPostCount={insightsPostCount}
        plan={props.plan ?? null}
      />
    );
  } else {
    const summary30 = insightsHistory.summaries["30d"];
    const numbers = todayNumbers({
      variant: props.offline ? "first" : variant,
      followers: user.followers,
      typicalReach,
      engagementRate,
      insightsPostCount,
      summary30,
      summary7: insightsHistory.summaries["7d"],
      posts,
      now,
    });
    content = props.offline ? (
      <div className="flex flex-col gap-8">
        <OfflineNotice onDelete={() => setView("account")}>
          <NumbersRow numbers={numbers} muted />
        </OfflineNotice>
      </div>
    ) : (
      <TodayView
        variant={variant}
        sentence={todaySentence({
          variant,
          firstName: firstName(user.name, user.handle),
          posts,
          typicalReach,
          reach30: summary30.reach,
          reach7: insightsHistory.summaries["7d"].reach,
          now,
        })}
        rows={doNextRows({ variant, hasIntro: intro != null, hasRates, typicalReach })}
        numbers={numbers}
        onAction={onDoNext}
        onSeeInsights={() => setView("insights")}
      />
    );
  }

  return (
    <>
      <SkipLink target="shell-tabs">{SHELL_SKIP_TO_TABS}</SkipLink>
      <KitRailFrame rail={rail} strip={strip}>
        <main className={editing ? "min-w-0" : "min-w-0 px-4 pb-11 sm:px-8 lg:px-14"}>
          <div id="shell-tabs" tabIndex={-1} className="focus-visible:outline-none">
            {editing || (view === "account") ? null : (
              <div className="flex min-w-0 items-end justify-between gap-4 border-b border-border pt-2 lg:pt-6">
                <Tab.Group
                  aria-label={SHELL_TABS_LABEL}
                  size="lg"
                  value={view}
                  onValueChange={(next) => {
                    if (isShellTab(next)) setView(next);
                  }}
                >
                  {tabs.map((tab) => (
                    // TODO(wmds-gap): the Pro tag on Pitches waits for a Tab `end` slot; label only until then.
                    <Tab key={tab.id} value={tab.id} panelId="shell-panel">
                      {tab.label}
                    </Tab>
                  ))}
                </Tab.Group>
                {tabsEnd ? <div className="shrink-0 pb-2">{tabsEnd}</div> : null}
              </div>
            )}
            {view === "account" ? (
              <div className="max-lg:hidden flex min-w-0 items-end gap-4 border-b border-border pt-6">
                <Tab.Group aria-label={SHELL_TABS_LABEL} size="lg" value="" onValueChange={(next) => isShellTab(next) && setView(next)}>
                  {tabs.map((tab) => (
                    <Tab key={tab.id} value={tab.id}>
                      {tab.label}
                    </Tab>
                  ))}
                </Tab.Group>
              </div>
            ) : null}
          </div>
          {onTab && view !== "pitches" ? <h1 className="sr-only">{shellTabLabel(view)}</h1> : null}
          <div
            id={onTab ? "shell-panel" : undefined}
            role={onTab ? "tabpanel" : undefined}
            aria-label={onTab ? shellTabLabel(view) : undefined}
            className={
              editing
                ? "min-w-0"
                : "grid-page min-w-0 gap-y-8 pt-8 [--grid-column-gap:8px] [--grid-max:none] [--grid-pad:0px] [padding-inline:0]"
            }
          >
            {!editing && tokenBanner ? (
              <div className="col-span-full min-w-0">
                <TokenStatusBanner banner={tokenBanner} />
              </div>
            ) : null}
            {editing || view === "insights" ? content : <div className="col-span-full min-w-0">{content}</div>}
          </div>
          {editing ? null : <SupportFooter />}
        </main>
      </KitRailFrame>
      <ShareKitPanel open={shareOpen} onOpenChange={setShareOpen} kitUrl={kitUrl} />
      <KitMenuSheet
        kit={kit}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        onEdit={() => openEdit()}
        onAccount={() => setView("account")}
      />
    </>
  );
}
