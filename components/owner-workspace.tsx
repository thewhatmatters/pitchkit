"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { KitSheet } from "@/components/kit-edit-sheet";
import { OwnerPitchKit } from "@/components/owner-pitchkit";
import { OwnerPitches } from "@/components/owner-pitches";
import { ProNote } from "@/components/shell/week-table";
import { AccountView } from "@/components/shell/account-view";
import { EditBar, EditRail } from "@/components/shell/edit-rail";
import { InsightsView, RangeControl } from "@/components/shell/insights-view";
import { KitMenuSheet } from "@/components/shell/kit-menu-sheet";
import { KitRail } from "@/components/shell/kit-rail";
import { KitStrip } from "@/components/shell/kit-strip";
import { OfflineNotice } from "@/components/shell/offline-notice";
import { copyKitUrl } from "@/components/shell/share-kit";
import type { ShellKit, ShellKitStatus } from "@/components/shell/shell-kit";
import { NumbersRow, TodayView } from "@/components/shell/today-view";
import { SupportFooter } from "@/components/support-footer";
import { TokenStatusBanner } from "@/components/token-status-banner";
import { AppShell, Badge, Tab, toast } from "@/components/wmds";
import {
  PITCHES_PRO_OPEN_NOTE,
  SHELL_PLAN_FREE,
  SHELL_PLAN_PRO,
  SHELL_PRO_TAG,
  SHELL_RAIL_LABEL,
  SHELL_SKIP_TO_TABS,
  SHELL_TABS_LABEL,
  TOAST_KIT_PROFILE_FAILED_DESCRIPTION,
  TOAST_KIT_PROFILE_FAILED_TITLE,
  TOAST_THEME_SAVED_TITLE,
  railReadingSentence,
  shellRefreshed,
  toastThemeSavedDescription,
  type RefusalNoticeCopy,
} from "@/lib/copy";
import { zonedMonthDay } from "@/lib/date-format";
import { useOwnerZone } from "@/components/use-owner-zone";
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
  /** The server's render time (ISO); every relative time in the shell is measured from it. */
  nowIso: string;
  /** `https://pitchkit.app` (the request origin), so copy works the same on previews. */
  origin: string;
  defaultView?: ShellView;
  defaultRange?: InsightsRange;
  /** Pitch rows when SQL is available; null hides the Pitches tab. */
  pitches?: PitchSummary[] | null;
  /** `/settings?error=oauth_account_connected`: the refusal Notice on Account. */
  refusal?: RefusalNoticeCopy | null;
  /** `/settings?error=oauth_cancelled`: the neutral cancelled-Reconnect note on Account. */
  cancelledNote?: string | null;
  /** Kit offline (Instagram disconnected): preview-only today, see OfflineNotice. */
  offline?: boolean;
  /** Preview/demo deep link (`?menu=open`): opens the phone kit menu. */
  defaultMenuOpen?: boolean;
};

/** "N min ago" / "N h ago" (zone-free), else the calendar day in the owner's zone after hydration. */
function relativeAgo(iso: string | null, now: number, timeZone: string | undefined): string | null {
  if (!iso) return null;
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return zonedMonthDay(iso, timeZone);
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
  // `?menu=open` (preview aid) opens the kit menu after mount, so server and client render the same tree.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (props.defaultMenuOpen) setMenuOpen(true);
  }, [props.defaultMenuOpen]);
  const [sheet, setSheet] = useState<KitSheet | null>(null);
  const [preview, setPreview] = useState(false);
  const [theme, setTheme] = useState<PitchKitTheme>(props.theme ?? PITCHKIT_THEME_DEFAULT);
  const [intro, setIntro] = useState(normalizeIntro(props.intro ?? null));
  // The server's clock, so "6 min ago" and the Today numbers render the same on the server and in the
  // browser (a fresh `new Date()` in each could land on different minutes and break hydration).
  const now = useMemo(() => new Date(props.nowIso), [props.nowIso]);
  // Days and clock times switch to the owner's zone after hydration (UTC until then).
  const zone = useOwnerZone();

  useEffect(() => setPosts(ownerPosts), [ownerPosts]);

  // Edit kit swaps the rail (and the phone strip), so the control that opened it unmounts: move focus
  // into the editor on open, back to Edit (or the phone kit menu) on Done, and to a control that exists
  // when Preview / Back to editing swap the buttons.
  const previous = useRef({ view, preview });
  useEffect(() => {
    const before = previous.current;
    previous.current = { view, preview };
    if (before.view === view && before.preview === preview) return;
    let target: string | null = null;
    if (view === "edit" && before.view !== "edit") target = "[data-edit-focus]";
    else if (before.view === "edit" && view !== "edit") target = "[data-edit-trigger]";
    else if (view === "edit" && preview && !before.preview) target = "[data-preview-exit], [data-edit-focus]";
    else if (view === "edit" && !preview && before.preview) target = "[data-edit-focus]";
    if (target == null) return;
    const id = window.requestAnimationFrame(() => {
      const visible = [...document.querySelectorAll<HTMLElement>(target)].find((el) => el.getClientRects().length > 0);
      // Only when the swap dropped focus (the pressed control unmounted); a control that stays keeps it.
      // (A closing Sheet hands focus back to <main> when its trigger is gone: that counts as lost too.)
      const a = document.activeElement;
      const lost = a == null || a === document.body || a.tagName === "MAIN";
      if (visible && lost) visible.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [view, preview]);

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
      sentence:
        status === "reading"
          ? railReadingSentence(firstName(user.name, user.handle))
          : railSentence({ typicalReach, nonFollowerReachPercent: props.nonFollowerReachPercent ?? null, followers: user.followers }),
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
      onEdit={() => openEdit()}
      onAccount={() => setView("account")}
      accountCurrent={view === "account"}
    />
  );

  const strip = editing ? (
    <EditBar title={shellTabLabel("edit")} preview={preview} onPreviewChange={setPreview} onDone={() => setView("today")} />
  ) : (
    <KitStrip kit={kit} resting={view === "today"} onMenu={() => setMenuOpen(true)} />
  );

  const refreshed = relativeAgo(inventoryLastUpdated(posts), now.getTime(), zone);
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
        cancelledNote={props.cancelledNote ?? null}
        onBack={() => setView("today")}
      />
    );
  } else if (view === "pitches" && pitches != null) {
    content = (
      <div className="flex flex-col gap-6">
        <OwnerPitches initialPitches={pitches} rateCard={props.rateCard} />
        <ProNote>{PITCHES_PRO_OPEN_NOTE}</ProNote>
      </div>
    );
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
          <NumbersRow numbers={numbers} />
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
          timeZone: zone,
        })}
        rows={doNextRows({ variant, hasIntro: intro != null, hasRates, typicalReach })}
        numbers={numbers}
        onAction={onDoNext}
        onSeeInsights={() => setView("insights")}
      />
    );
  }

  const tabList = (value: string, withPanel: boolean) => (
    <Tab.Group aria-label={SHELL_TABS_LABEL} size="md" className="min-w-0 flex-1" value={value} onValueChange={(next) => isShellTab(next) && setView(next)}>
      {tabs.map((tab) => (
        <Tab
          key={tab.id}
          value={tab.id}
          panelId={withPanel ? "shell-panel" : undefined}
          end={
            tab.proTag ? (
              <Badge size="sm" emphasis="outline" mono>
                {SHELL_PRO_TAG}
              </Badge>
            ) : undefined
          }
        >
          {tab.label}
        </Tab>
      ))}
    </Tab.Group>
  );

  return (
    <>
      {/* AppShell owns <main> and the skip link to it, which jumps past the rail to the tabs. */}
      {/* insetBelowLg={false}: under 1024 the strip and the white side run edge to edge (artboard C Kit
          Rail Phone); the inset card over paper stays from 1024. */}
      <AppShell
        height="viewport"
        insetBelowLg={false}
        labels={{ rail: SHELL_RAIL_LABEL, skipToContent: SHELL_SKIP_TO_TABS }}
        rail={rail}
        railStrip={strip}
      >
        <div className={`[--font-display:var(--font-serif)] ${editing ? "min-w-0" : "flex min-w-0 flex-col"}`}>
          {editing ? null : (
            <div
              className={`flex min-w-0 items-center justify-between gap-4 border-b border-border bg-surface max-lg:sticky max-lg:top-[60px] max-lg:z-10 ${view === "account" ? "max-lg:hidden" : ""}`}
            >
              {/* Account is not a tab: the row stays on desktop with no tab selected. */}
              {tabList(view === "account" ? "" : view, view !== "account")}
              {/* Desktop only: an empty wrapper on phones would still take the row's 16px gap from the tabs. */}
              {tabsEnd ? <div className="shrink-0 max-lg:hidden">{tabsEnd}</div> : null}
            </div>
          )}
          {onTab ? <h1 className="sr-only">{shellTabLabel(view)}</h1> : null}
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
        </div>
      </AppShell>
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
