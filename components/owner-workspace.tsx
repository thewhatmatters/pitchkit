"use client";

import type { ReachFollowType } from "@/lib/reach-follow-type";
import { kitLocationLine } from "@/lib/places-label";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EditProfileDialog, PastBrandsDialog, RatesDialog } from "@/components/kit/kit-dialogs";
import { KitPage, type KitDialog } from "@/components/kit/kit-page";
import { OwnerFrame } from "@/components/owner-frame";
import { PostsDialog } from "@/components/kit/posts-dialog";
import { OwnerPitches } from "@/components/owner-pitches";
import { ProNote } from "@/components/shell/week-table";
import { AccountView } from "@/components/shell/account-view";
import { InsightsView } from "@/components/shell/insights-view";
import { copyKitUrl } from "@/components/shell/share-kit";
import type { ShellKit, ShellKitStatus } from "@/components/shell/shell-kit";
import { TokenStatusBanner } from "@/components/token-status-banner";
import { ContactOffer } from "@/components/kit/contact-offer";
import { toast } from "@/components/wmds";
import {
  PITCHES_PRO_OPEN_NOTE,
  PROFILE_SAVED_TOAST,
  PROFILE_SAVED_TOAST_BODY,
  SHELL_PLAN_FREE,
  SHELL_PLAN_PRO,
  TOAST_KIT_PROFILE_FAILED_DESCRIPTION,
  TOAST_KIT_PROFILE_FAILED_TITLE,
  TOAST_KIT_SAVED_DESCRIPTION,
  TOAST_KIT_SAVED_TITLE,
  TOAST_CONTACT_ADDED_TITLE,
  TOAST_THEME_SAVED_TITLE,
  railReadingSentence,
  toastContactAddedDescription,
  toastThemeSavedDescription,
  type RefusalNoticeCopy,
} from "@/lib/copy";
import { coverageDay, utcMonthDay, zonedMonthDay } from "@/lib/date-format";
import { useOwnerZone } from "@/components/use-owner-zone";
import { creatorIdentityFromUser } from "@/lib/creator-identity";
import type { InsightsRange } from "@/lib/insights-range";
import { inventoryLastUpdated } from "@/lib/inventory";
import type { KitAudience } from "@/lib/kit";
import { excludeHiddenFromPublicKit, kitPath, kitTypicalReachPosts, selectSixPosts } from "@/lib/kit";
import { firstName, formatKitDate, type KitRates } from "@/lib/kit-layout";
import type { KitPreviewTarget } from "@/lib/kit-preview-frame";
import { saveKitProfile } from "@/lib/kit-profile-client";
import {
  EMPTY_KIT_DETAILS,
  PITCHKIT_THEME_DEFAULT,
  PITCHKIT_THEME_LABELS,
  normalizeIntro,
  type KitDetails,
  type KitProfileSavePatch,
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
import { doNextRows, railSentence, todaySentence, todayVariant, type DoNextAction } from "@/lib/shell-today";
import type { InsightsHistory } from "@/lib/week-rows";
import type { KitPreviewSize } from "@/lib/kit-preview-size";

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
  /** Instagram's own 28-day follower / non-follower reach counts (owner Insights only). */
  reachFollowType?: ReachFollowType | null;
  rateCard?: RateCard | null;
  /** Demo preview only (`?sample=kit`): the Kit page's frame loads `/kit-preview?sample=kit`. */
  kitSample?: boolean;
  /** Demo preview only (`?sample=kit`): rates the kit shows until real ones are saved. */
  sampleRates?: KitRates | null;
  theme?: PitchKitTheme;
  gridReady: boolean;
  retrieving?: boolean;
  history?: OwnerHistory;
  insightsHistory: InsightsHistory;
  tokenBanner?: TokenBanner | null;
  /** The account's sign-in email (email accounts only): Account row + the contact offer. */
  signInEmail?: string | null;
  accountEmail?: string | null;
  /** Account → Email shows Change email. */
  canChangeEmail?: boolean;
  /** Account plan, display only (the plan label and Account row). Nothing is gated on it; not loaded yet, so Free. */
  plan?: string | null;
  /** The server's render time (ISO); every relative time in the shell is measured from it. */
  nowIso: string;
  /** `https://pitchkit.app` (the request origin), so copy works the same on previews. */
  origin: string;
  defaultView?: ShellView;
  defaultRange?: InsightsRange;
  /** `?view=edit` / old `?view=pitchkit`: open the Kit page in edit mode. */
  defaultEditing?: boolean;
  /** `?view=edit&full=1`: the parked full-kit edit mode (hide/restore posts, section Edit buttons). */
  /** Pitch rows when SQL is available; null hides the Pitches tab. */
  pitches?: PitchSummary[] | null;
  /** The server's real clock when the page rendered (never `?at=`): the Pitches "Expired" label follows the public link. */
  pitchesNowIso?: string;
  /** `/settings?error=oauth_account_connected`: the refusal Notice on Account. */
  refusal?: RefusalNoticeCopy | null;
  /** `/settings?error=oauth_cancelled`: the neutral cancelled-Reconnect note on Account. */
  cancelledNote?: string | null;
  /** Kit offline (Instagram disconnected): preview-only today, see OfflineNotice. */
  offline?: boolean;
  /** Preview/demo deep link (`?menu=open`); the kit menu sheet is gone, kept for old links. */
  defaultMenuOpen?: boolean;
  /** Kit page Phone / Desktop, from its cookie (`KIT_PREVIEW_SIZE_COOKIE`). */
  previewSize?: KitPreviewSize;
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
    gridReady,
    retrieving = false,
    history = EMPTY_OWNER_HISTORY,
    insightsHistory,
    tokenBanner = null,
    pitches = null,
    pitchesNowIso,
    origin,
  } = props;
  const [view, setView] = useState<ShellView>(props.defaultView ?? "insights");
  const [editing, setEditing] = useState(props.defaultEditing ?? false);
  const [range, setRange] = useState<InsightsRange>(props.defaultRange ?? "30d");
  // Compare to previous period: on by default, kept for the session like the range (Product Designer, 2026-12-18).
  const [compare, setCompare] = useState(true);
  const [posts, setPosts] = useState(ownerPosts);
  const [dialog, setDialog] = useState<KitDialog | null>(null);
  const [profileFocusContact, setProfileFocusContact] = useState(false);
  // The Kit page's preview reloads after each save and scrolls to what changed.
  const [previewReload, setPreviewReload] = useState<{ version: number; target: KitPreviewTarget | null }>({ version: 0, target: null });
  const reloadPreview = (target: KitPreviewTarget) => setPreviewReload((r) => ({ version: r.version + 1, target }));
  const [theme, setTheme] = useState<PitchKitTheme>(props.theme ?? PITCHKIT_THEME_DEFAULT);
  const [intro, setIntro] = useState(normalizeIntro(props.intro ?? null));
  const [details, setDetails] = useState<KitDetails>(props.details ?? EMPTY_KIT_DETAILS);
  const [brands, setBrands] = useState<PastBrand[]>(() => [...(props.pastBrands ?? [])]);
  const [rateCard, setRateCard] = useState<RateCard | null>(props.rateCard ?? null);
  // The server's clock, so "6 min ago" renders the same on the server and in the browser.
  const now = useMemo(() => new Date(props.nowIso), [props.nowIso]);
  // Days and clock times switch to the owner's zone after hydration (UTC until then).
  const zone = useOwnerZone();

  useEffect(() => setPosts(ownerPosts), [ownerPosts]);

  // Edit kit swaps the kit link card for the Edit card: focus moves to the Edit card's heading on
  // open and back to Edit kit on Done.
  const previous = useRef({ editing });
  useEffect(() => {
    const before = previous.current;
    previous.current = { editing };
    if (before.editing === editing) return;
    let target: string | null = null;
    if (editing && !before.editing) target = "[data-edit-focus]";
    else if (!editing && before.editing) target = "[data-edit-trigger]";
    if (target == null) return;
    const id = window.requestAnimationFrame(() => {
      const visible = [...document.querySelectorAll<HTMLElement>(target)].find((el) => el.getClientRects().length > 0);
      visible?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [editing]);

  // Keep the open view in the address bar so a reload or a shared link lands on the same page.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", view === "kit" && editing ? "edit" : view);
    if (view === "insights" && range !== "30d") url.searchParams.set("range", range);
    else url.searchParams.delete("range");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [view, range, editing]);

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
      subline: [`@${user.handle}`, details.topics[0], kitLocationLine(details)].filter(Boolean).join(" · "),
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

  const variant = todayVariant({ gridReady, connectedAt: user.connected_at, now });
  const hasRates = publicRates(rateCard) != null || props.sampleRates != null;

  function navigate(next: ShellView) {
    setView(next);
    if (next !== "kit") setEditing(false);
  }

  function openEdit(next: KitDialog | null = null) {
    setView("kit");
    setEditing(true);
    if (next) setDialog(next);
  }

  async function saveTheme(next: PitchKitTheme) {
    const previousTheme = theme;
    setTheme(next);
    const result = await saveKitProfile({ theme: next });
    if (result.ok) {
      toast.add({ title: TOAST_THEME_SAVED_TITLE, description: toastThemeSavedDescription(PITCHKIT_THEME_LABELS[next]) });
    } else {
      setTheme(previousTheme);
      toast.add({ title: TOAST_KIT_PROFILE_FAILED_TITLE, description: result.error || TOAST_KIT_PROFILE_FAILED_DESCRIPTION });
    }
  }

  // Same request as main's profile and contact saves (`/api/kit/profile`, a patch of what changed).
  async function saveProfile(patch: Pick<KitProfileSavePatch, "intro" | "details">) {
    const result = await saveKitProfile(patch);
    if (!result.ok) return false;
    if (patch.intro !== undefined) setIntro(patch.intro);
    if (patch.details !== undefined) {
      // The place comes back resolved (names + kit line) from the server; the rest is what was sent.
      const { place: _sent, ...sent } = patch.details;
      const saved = result.profile.details;
      setDetails((current) => ({ ...current, ...sent, place: saved.place, city: saved.city }));
    }
    reloadPreview("profile");
    toast.add({ title: PROFILE_SAVED_TOAST, description: PROFILE_SAVED_TOAST_BODY });
    return true;
  }

  async function useSignInEmail(email: string) {
    const result = await saveKitProfile({ details: { contact_email: email } });
    if (!result.ok) {
      toast.add({ title: TOAST_KIT_PROFILE_FAILED_TITLE, description: result.error || TOAST_KIT_PROFILE_FAILED_DESCRIPTION });
      return false;
    }
    setDetails((current) => ({ ...current, contact_email: email }));
    reloadPreview("contact");
    toast.add({ title: TOAST_CONTACT_ADDED_TITLE, description: toastContactAddedDescription(email) });
    return true;
  }

  function saveBrands(next: PastBrand[]) {
    const previousBrands = brands;
    setBrands(next);
    void saveKitProfile({ past_brands: next }).then((result) => {
      if (result.ok) {
        reloadPreview("brands");
        toast.add({ title: TOAST_KIT_SAVED_TITLE, description: TOAST_KIT_SAVED_DESCRIPTION });
      }
      else {
        setBrands(previousBrands);
        toast.add({ title: TOAST_KIT_PROFILE_FAILED_TITLE, description: result.error || TOAST_KIT_PROFILE_FAILED_DESCRIPTION });
      }
    });
  }

  function onDoNext(id: DoNextAction) {
    if (id === "copy") void copyKitUrl(kitUrl);
    else if (id === "intro") openEdit("profile");
    else if (id === "rates") openEdit("rates");
    else openEdit();
  }

  const refreshed = relativeAgo(inventoryLastUpdated(posts), now.getTime(), zone);

  // The whole public kit, framed on the Kit page (the iframe reads the saved kit; see KitFullPreview).
  const kitPreview = {
    version: previewReload.version,
    target: previewReload.target,
    sample: props.kitSample ?? false,
    savedOn: formatKitDate(inventoryLastUpdated(posts)),
    holdScroll: dialog != null,
    identity: { name: kit.name, handle: user.handle, avatarUrl: kit.avatarUrl, intro },
  };

  let content: ReactNode;
  if (view === "kit") {
    content = (
      <KitPage
        kit={kit}
        sentence={todaySentence({
          variant,
          firstName: firstName(user.name, user.handle),
          posts,
          typicalReach,
          typicalPosts: kitTypicalReachPosts(posts, now).length,
          reach30: insightsHistory.summaries["30d"].reach,
          reach7: insightsHistory.summaries["7d"].reach,
          reach7Partial: reach7Partial(insightsHistory),
          now,
          timeZone: zone,
        })}
        refreshed={refreshed}
        rows={doNextRows({ variant, hasIntro: intro != null, hasRates, typicalReach })}
        reading={!gridReady}
        offline={props.offline ?? false}
        editing={editing}
        theme={theme}
        onAction={onDoNext}
        onEdit={() => openEdit()}
        onDone={() => setEditing(false)}
        onThemeChange={(t) => void saveTheme(t)}
        onDialog={setDialog}
        onDeleteData={() => navigate("account")}
        editExtra={
          <ContactOffer
            contactEmail={details.contact_email}
            signInEmail={props.signInEmail ?? null}
            onUse={useSignInEmail}
            onOpenProfile={() => {
              setProfileFocusContact(true);
              setDialog("profile");
            }}
          />
        }
        kitPreview={kitPreview}
        initialPreviewSize={props.previewSize}
      />
    );
  } else if (view === "account") {
    content = (
      <AccountView
        kit={kit}
        email={props.accountEmail ?? null}
        canChangeEmail={props.canChangeEmail ?? false}
        connectedAt={user.connected_at}
        plan={props.plan ?? null}
        refusal={props.refusal ?? null}
        cancelledNote={props.cancelledNote ?? null}
      />
    );
  } else if (view === "pitches" && pitches != null) {
    content = (
      <div className="flex flex-col gap-6">
        <OwnerPitches initialPitches={pitches} rateCard={rateCard} serverNowIso={pitchesNowIso} />
        <ProNote>{PITCHES_PRO_OPEN_NOTE}</ProNote>
      </div>
    );
  } else {
    content = (
      <InsightsView
        range={range}
        onRangeChange={setRange}
        compare={compare}
        onCompareChange={setCompare}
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
        plan={props.plan ?? null}
        reachFollowType={props.reachFollowType ?? null}
        offline={props.offline ?? false}
        now={now}
        refreshed={refreshed}
      />
    );
  }

  const onTab = isShellTab(view);
  return (
    <OwnerFrame
      tabs={tabs}
      view={onTab ? view : ""}
      onNavigate={navigate}
      name={kit.name}
      handle={user.handle}
      avatarUrl={kit.avatarUrl}
      kitUrl={kitUrl}
      kitPath={kit.kitPath}
      onAccount={() => navigate("account")}
    >
      {onTab ? <h1 className="sr-only">{shellTabLabel(view)}</h1> : null}
      <div className="flex min-w-0 flex-col gap-8">
        {tokenBanner ? <TokenStatusBanner banner={tokenBanner} /> : null}
        {content}
      </div>
      <EditProfileDialog
        open={dialog === "profile"}
        focusContact={profileFocusContact}
        onClose={() => {
          setDialog(null);
          setProfileFocusContact(false);
        }}
        name={user.name ?? null}
        handle={user.handle}
        avatarUrl={kit.avatarUrl}
        intro={intro}
        details={details}
        onSave={saveProfile}
      />
      <RatesDialog
        open={dialog === "rates"}
        onClose={() => setDialog(null)}
        rateCard={rateCard}
        posts={posts}
        onSaved={(card) => {
          setRateCard(card);
          reloadPreview("rates");
        }}
      />
      <PostsDialog
        open={dialog === "posts"}
        onClose={() => setDialog(null)}
        posts={posts}
        onPostsChange={setPosts}
        onSaved={() => reloadPreview("posts")}
      />
      <PastBrandsDialog open={dialog === "brands"} onClose={() => setDialog(null)} brands={brands} onBrandsChange={saveBrands} />
    </OwnerFrame>
  );
}

/** The Kit sentence's dates when the 7-day reach is a partial total (same words as the Insights headline). */
function reach7Partial(history: InsightsHistory): { start: string; end: string; missing: number } | null {
  const p = history.summaries["7d"].partial;
  return p ? { start: coverageDay(p.start, history.today.day), end: utcMonthDay(p.end), missing: p.missingDays } : null;
}
