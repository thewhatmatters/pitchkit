"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Pencil, Undo2 } from "lucide-react";
import { KitEditSheet, type KitSheet } from "@/components/kit-edit-sheet";
import { KitProfileLayout } from "@/components/kit-profile";
import type { ReactNode } from "react";
import {
  KIT_PAGE_CLASS,
  KIT_THEME_GROUND_CLASS,
  OWNER_BAR_CLASS,
  PATTERN_HEADER_COPY_CLASS,
  PATTERN_HEADER_SECTION_CLASS,
  PATTERN_POST_CARD_CLASS,
  PATTERN_POST_HEADER_START_CLASS,
  PATTERN_POST_IMAGE_CLASS,
  PATTERN_POSTS_HEADER_CLASS,
  PATTERN_POSTS_PANEL_CLASS,
  PATTERN_POSTS_SECTION_CLASS,
  PATTERN_SUPPORTING_CLASS,
  PATTERN_THEME_KIT_CLASS,
  PATTERN_THEME_PICKER_ROW_CLASS,
} from "@/components/pattern-tokens";
import { ShareKitButton } from "@/components/share-kit-button";
import {
  AlertDialog,
  Badge,
  Button,
  Card,
  IconButton,
  MoreMenu,
  Notice,
  PageHeader,
  SegmentedControl,
  cardSubtitleClasses,
  cardTitleClasses,
  toast,
} from "@/components/wmds";
import {
  CONTACT_MISSING_ACTION,
  CONTACT_MISSING_BODY,
  CONTACT_MISSING_TITLE,
  CONTACT_OFFER_OTHER,
  CONTACT_OFFER_SAVING,
  PITCHKIT_OWNER_SUPPORTING,
  PITCHKIT_OWNER_TITLE,
  TOAST_HIDE_FAILED_TITLE,
  TOAST_KIT_SAVED_DESCRIPTION,
  TOAST_KIT_SAVED_TITLE,
  TOAST_KIT_PROFILE_FAILED_DESCRIPTION,
  TOAST_KIT_PROFILE_FAILED_TITLE,
  TOAST_POST_HIDDEN_DESCRIPTION,
  TOAST_POST_HIDDEN_TITLE,
  TOAST_POST_RESTORED_DESCRIPTION,
  TOAST_POST_RESTORED_TITLE,
  TOAST_RESTORE_FAILED_TITLE,
  TOAST_CONTACT_ADDED_TITLE,
  TOAST_THEME_SAVED_TITLE,
  contactOfferBody,
  contactOfferUse,
  toastContactAddedDescription,
  toastThemeSavedDescription,
} from "@/lib/copy";
import type { KitAudience } from "@/lib/kit";
import { kitExtrasFromStored, type FollowerHistoryPoint, type KitRates } from "@/lib/kit-layout";
import { saveKitProfile } from "@/lib/kit-profile-client";
import { publicRates, type RateCard } from "@/lib/rate-card";
import {
  EMPTY_KIT_DETAILS,
  PITCHKIT_THEME_DEFAULT,
  PITCHKIT_THEME_LABELS,
  PITCHKIT_THEMES,
  PITCHKIT_WMDS_THEME,
  contactEmailOffer,
  isPitchKitTheme,
  normalizeIntro,
  type KitDetails,
  type KitProfilePatch,
  type PastBrand,
  type PitchKitTheme,
} from "@/lib/kit-profile";
import {
  clearHiddenFromKit,
  hideFromKit,
  partitionOwnerProofPosts,
  restoreToKit,
  stampHiddenFromKit,
} from "@/lib/kit-visibility";
import { excludeHiddenFromPublicKit, kitPath, selectSixPosts } from "@/lib/kit";
import { formatPostedAt } from "@/lib/posted-at";
import { publicObjectUrl } from "@/lib/r2";
import type { ClientUser, Media } from "@/lib/schema";

export type OwnerPostsUpdater = Media[] | ((current: Media[]) => Media[]);

type OwnerPitchKitProps = {
  user: ClientUser;
  posts: Media[];
  onPostsChange: (posts: OwnerPostsUpdater) => void;
  engagementRate: number | null;
  typicalReach?: number | null;
  typicalSaves?: number | null;
  hasInsights?: boolean;
  audience?: Partial<KitAudience> | null;
  intro?: string | null;
  pastBrands?: readonly PastBrand[];
  theme?: PitchKitTheme;
  details?: KitDetails;
  nonFollowerReachPercent?: number | null;
  followerHistory?: readonly FollowerHistoryPoint[];
  rateCard?: RateCard | null;
  /** Demo preview only (`?sample=kit`): rates shown until the demo owner saves some. */
  sampleRates?: KitRates | null;
  /** Token status banner (expiring / dead), shown under the owner bar. */
  tokenBanner?: ReactNode;
  /**
   * The account's sign-in email (email accounts only; null for legacy Instagram-only sessions). With no
   * contact email, the banner offers it with one confirm; nothing is saved until the owner presses it.
   */
  signInEmail?: string | null;
  /**
   * Shell C edit mode: the rail holds Look, Preview and the section buttons, so the owner bar is not
   * drawn; the shell owns which sheet is open, preview, and saving the look.
   */
  inShell?: boolean;
  sheet?: KitSheet | null;
  onSheetChange?: (sheet: KitSheet | null) => void;
  preview?: boolean;
  onPreviewChange?: (preview: boolean) => void;
  onThemeChange?: (theme: PitchKitTheme) => void;
};

/**
 * Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`), built to
 * Product Designer's owner edit-mode spec (2026-12-11): the owner sees the
 * public kit exactly — the same `KitProfileLayout`, full bleed in their theme —
 * plus three owner marks: Edit buttons (each opens `KitEditSheet`; intro owner
 * `examples-pitchkit--intro-owner`, past brands owner
 * `examples-pitchkit--past-brands-owner`), "From Instagram" badges, and
 * "Only you see this" empty cards. Owner bar (WMDS light, sticky on desktop):
 * theme, Preview, Share kit; phones get a bottom bar (Theme, Preview). Preview
 * shows the visitor page with the real visitor bar. Hide from kit sits on each
 * post; hidden posts restore below the kit.
 */
export function OwnerPitchKit({
  user,
  posts,
  onPostsChange,
  engagementRate,
  typicalReach = null,
  typicalSaves = null,
  hasInsights = false,
  audience = null,
  intro: introProp = null,
  pastBrands = [],
  theme: themeProp = PITCHKIT_THEME_DEFAULT,
  details: detailsProp = EMPTY_KIT_DETAILS,
  nonFollowerReachPercent = null,
  followerHistory = [],
  rateCard: rateCardProp = null,
  sampleRates = null,
  tokenBanner = null,
  signInEmail = null,
  inShell = false,
  sheet: sheetProp,
  onSheetChange,
  preview: previewProp,
  onPreviewChange,
  onThemeChange,
}: OwnerPitchKitProps) {
  const [rateCard, setRateCard] = useState<RateCard | null>(rateCardProp);
  const [postNotice, setPostNotice] = useState<string | null>(null);
  const [pendingHidePostId, setPendingHidePostId] = useState<string | null>(null);
  const [intro, setIntro] = useState<string | null>(normalizeIntro(introProp));
  const [brands, setBrands] = useState<PastBrand[]>(() => [...pastBrands]);
  const [savedTheme, setSavedTheme] = useState<PitchKitTheme>(themeProp);
  const [details, setDetails] = useState<KitDetails>(detailsProp);
  const [sheetState, setSheetState] = useState<KitSheet | null>(null);
  const [previewState, setPreviewState] = useState(false);
  const sheet = sheetProp !== undefined ? sheetProp : sheetState;
  const setSheet = onSheetChange ?? setSheetState;
  const preview = previewProp ?? previewState;
  const setPreview = onPreviewChange ?? setPreviewState;
  const [savingOffer, setSavingOffer] = useState(false);
  // After the offer is confirmed the banner (and the focused button) goes: focus moves to the kit's
  // Contact section, which now shows the email, on its "Edit contact" button.
  const focusContactEdit = useRef(false);

  useEffect(() => {
    setDetails(detailsProp);
  }, [detailsProp]);

  useEffect(() => {
    setIntro(normalizeIntro(introProp));
  }, [introProp]);

  useEffect(() => {
    setBrands([...pastBrands]);
  }, [pastBrands]);

  useEffect(() => {
    setSavedTheme(themeProp);
  }, [themeProp]);

  const visiblePosts = useMemo(
    () => selectSixPosts(excludeHiddenFromPublicKit(posts)),
    [posts],
  );
  const { hidden } = useMemo(() => partitionOwnerProofPosts(posts), [posts]);

  // Each save sends only its own field (a patch), so a save never rewrites other fields
  // from an older render, and the demo `?sample=kit` preview never stores its sample data.
  async function persistProfile(patch: KitProfilePatch) {
    const result = await saveKitProfile(patch);
    if (!result.ok) {
      toast.add({
        title: TOAST_KIT_PROFILE_FAILED_TITLE,
        description: result.error || TOAST_KIT_PROFILE_FAILED_DESCRIPTION,
      });
      return false;
    }
    return true;
  }

  const offerEmail = contactEmailOffer(details.contact_email, signInEmail);

  // Same save path as the Contact sheet (`/api/kit/profile`: same-origin, session, same email check).
  async function confirmSignInEmail() {
    if (offerEmail == null || savingOffer) return;
    setSavingOffer(true);
    const ok = await persistProfile({ details: { contact_email: offerEmail } });
    setSavingOffer(false);
    if (!ok) return;
    focusContactEdit.current = true;
    setDetails((current) => ({ ...current, contact_email: offerEmail }));
    toast.add({ title: TOAST_CONTACT_ADDED_TITLE, description: toastContactAddedDescription(offerEmail) });
  }

  useEffect(() => {
    if (!focusContactEdit.current || details.contact_email == null) return;
    focusContactEdit.current = false;
    const target = document.querySelector<HTMLElement>('[data-owner-kit] [data-kit-edit="contact"]');
    target?.focus();
    target?.scrollIntoView({ block: "center" });
  }, [details.contact_email]);

  function savedToast() {
    toast.add({ title: TOAST_KIT_SAVED_TITLE, description: TOAST_KIT_SAVED_DESCRIPTION });
  }

  async function handleProfileSave(patch: Pick<KitProfilePatch, "intro" | "details">) {
    if (!(await persistProfile(patch))) return false;
    if (patch.intro !== undefined) setIntro(patch.intro);
    if (patch.details !== undefined) setDetails({ ...details, ...patch.details });
    savedToast();
    return true;
  }

  async function handleThemeChange(value: string) {
    if (!isPitchKitTheme(value) || value === savedTheme) {
      return;
    }
    if (onThemeChange) {
      onThemeChange(value);
      return;
    }
    const previous = savedTheme;
    setSavedTheme(value);
    if (await persistProfile({ theme: value })) {
      toast.add({
        title: TOAST_THEME_SAVED_TITLE,
        description: toastThemeSavedDescription(PITCHKIT_THEME_LABELS[value]),
      });
    } else {
      setSavedTheme(previous);
    }
  }

  function handleBrandsChange(next: PastBrand[]) {
    const previous = brands;
    setBrands(next);
    void persistProfile({ past_brands: next }).then((ok) => {
      if (ok) savedToast();
      else setBrands(previous);
    });
  }
  function handlePostAction(postId: string, actionId: string) {
    if (actionId === "hide") {
      setPendingHidePostId(postId);
      return;
    }
    if (actionId === "restore") {
      const hiddenPost = posts.find((post) => post.id === postId);
      if (hiddenPost != null) {
        void restoreHiddenPost(hiddenPost);
      }
    }
  }

  async function hidePendingPost() {
    if (pendingHidePostId == null) {
      return;
    }
    const hiddenPost = visiblePosts.find((post) => post.id === pendingHidePostId);
    if (hiddenPost == null) {
      setPendingHidePostId(null);
      return;
    }

    const optimisticHiddenAt = new Date().toISOString();
    onPostsChange((current) => stampHiddenFromKit(current, hiddenPost.id, optimisticHiddenAt));
    setPostNotice("Post hidden from the shareable kit.");
    setPendingHidePostId(null);

    const result = await hideFromKit(hiddenPost.id);
    if (!result.ok) {
      onPostsChange((current) => clearHiddenFromKit(current, hiddenPost.id));
      setPostNotice(null);
      toast.add({
        title: TOAST_HIDE_FAILED_TITLE,
        description: result.error,
      });
      return;
    }

    const hiddenFromKitAt = result.hiddenFromKitAt;
    if (hiddenFromKitAt != null) {
      onPostsChange((current) =>
        stampHiddenFromKit(current, hiddenPost.id, hiddenFromKitAt),
      );
    }

    toast.add({
      title: TOAST_POST_HIDDEN_TITLE,
      description: TOAST_POST_HIDDEN_DESCRIPTION,
      duration: 6000,
      action: {
        label: "Undo",
        onClick: () => {
          void restoreHiddenPost({
            ...hiddenPost,
            hidden_from_kit_at: result.hiddenFromKitAt,
          });
        },
      },
    });
  }

  async function restoreHiddenPost(hiddenPost: Media) {
    const previousHiddenAt = hiddenPost.hidden_from_kit_at;
    onPostsChange((current) => clearHiddenFromKit(current, hiddenPost.id));
    setPostNotice("Post restored to the shareable kit.");
    const result = await restoreToKit(hiddenPost.id);
    if (!result.ok) {
      if (previousHiddenAt != null) {
        onPostsChange((current) =>
          stampHiddenFromKit(current, hiddenPost.id, previousHiddenAt),
        );
      }
      setPostNotice("Post hidden from the shareable kit.");
      toast.add({
        title: TOAST_RESTORE_FAILED_TITLE,
        description: result.error,
      });
      return;
    }

    toast.add({
      title: TOAST_POST_RESTORED_TITLE,
      description: TOAST_POST_RESTORED_DESCRIPTION,
    });
  }

  const previewTheme = PITCHKIT_WMDS_THEME[savedTheme];
  const extras = kitExtrasFromStored({ details, nonFollowerReachPercent, rates: publicRates(rateCard) ?? sampleRates });
  const kitHost = `pitchkit.app${kitPath(user.handle)}`;
  const themeLabel = PITCHKIT_THEME_LABELS[savedTheme];

  return (
    <div className="min-w-0" data-owner-kit={preview ? "preview" : "edit"}>
      {/* Owner bar: app chrome in WMDS light, outside the kit's theme. Sticky on desktop. */}
      {inShell ? null : <div
        data-theme="light"
        className="border-b border-border bg-surface pt-[env(safe-area-inset-top,0px)] lg:sticky lg:top-0 lg:z-20"
      >
        <div className={OWNER_BAR_CLASS}>
          <div className="col-span-full flex min-w-0 items-center justify-between gap-4 py-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="type-heading-4 text-fg">{preview ? "Brand preview" : PITCHKIT_OWNER_TITLE}</h2>
              {preview ? (
                <p className={PATTERN_SUPPORTING_CLASS}>Exactly what brands see.</p>
              ) : (
                <p className={`${PATTERN_SUPPORTING_CLASS} truncate`}>
                  <span className="hidden lg:inline">Brands see this at </span>
                  <span className="text-fg">{kitHost}</span>
                  <span className="hidden lg:inline">. Changes save as you go.</span>
                </p>
              )}
            </div>
            {preview ? (
              <Button role="secondary" size="lg" icon={<Pencil />} onClick={() => setPreview(false)}>
                Back to editing
              </Button>
            ) : (
              <div className="flex shrink-0 items-center gap-2">
                <div className="hidden items-center gap-2 lg:flex">
                  <SegmentedControl
                    aria-label="Kit theme"
                    size="lg"
                    value={savedTheme}
                    onValueChange={(value) => {
                      void handleThemeChange(value);
                    }}
                  >
                    {PITCHKIT_THEMES.map((theme) => (
                      <SegmentedControl.Item key={theme} value={theme}>
                        {PITCHKIT_THEME_LABELS[theme]}
                      </SegmentedControl.Item>
                    ))}
                  </SegmentedControl>
                  <Button role="secondary" size="lg" icon={<Eye />} onClick={() => setPreview(true)}>
                    Preview
                  </Button>
                  <ShareKitButton handle={user.handle} role="primary" size="lg" />
                </div>
                <div className="lg:hidden">
                  <ShareKitButton handle={user.handle} iconOnly />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>}

      {!preview && (details.contact_email == null || tokenBanner != null) ? (
        <div data-theme="light" className={inShell ? "bg-surface" : "bg-body"}>
          <div className={`${OWNER_BAR_CLASS} gap-y-3 py-3`}>
            {tokenBanner}
            {details.contact_email == null ? (
              <div className="col-span-full min-w-0">
                {offerEmail ? (
                  <Notice
                    tone="warning"
                    title={CONTACT_MISSING_TITLE}
                    action={
                      <div className="flex min-w-0 flex-wrap gap-2">
                        {/* A long address truncates on the button; the full one is in the copy above
                            and in the button's text (its accessible name). */}
                        <Button
                          role="primary"
                          size="md"
                          className="max-w-full min-w-0 [&>span]:min-w-0 [&>span]:truncate"
                          disabled={savingOffer}
                          onClick={() => void confirmSignInEmail()}
                        >
                          {savingOffer ? CONTACT_OFFER_SAVING : contactOfferUse(offerEmail)}
                        </Button>
                        <Button role="secondary" size="md" onClick={() => setSheet("contact")}>
                          {CONTACT_OFFER_OTHER}
                        </Button>
                      </div>
                    }
                  >
                    <span className="[overflow-wrap:anywhere]">{contactOfferBody(offerEmail)}</span>
                  </Notice>
                ) : (
                  <Notice
                    tone="warning"
                    title={CONTACT_MISSING_TITLE}
                    action={
                      <Button role="secondary" size="md" onClick={() => setSheet("contact")}>
                        {CONTACT_MISSING_ACTION}
                      </Button>
                    }
                  >
                    {CONTACT_MISSING_BODY}
                  </Notice>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <div data-theme={previewTheme} data-kit="" className={KIT_THEME_GROUND_CLASS}>
        {/* Not a labelled region: the kit's own <aside> must sit directly in the page's <main> (axe
            landmark-complementary-is-top-level), the same as on the public kit. */}
        <div className={KIT_PAGE_CLASS}>
          <KitProfileLayout
            mode={preview ? "public" : "owner"}
            edit={preview ? null : { onEdit: setSheet }}
            user={user}
            posts={visiblePosts}
            engagementRate={engagementRate}
            typicalReach={typicalReach}
            typicalSaves={typicalSaves}
            hasInsights={hasInsights}
            audience={audience}
            intro={intro}
            pastBrands={brands}
            theme={savedTheme}
            followerHistory={followerHistory}
            extras={extras}
            postNotice={preview ? null : postNotice}
            renderPostMenu={
              preview
                ? undefined
                : (post, index) => (
                    <IconButton
                      size="md"
                      icon={<EyeOff />}
                      aria-label={`Hide from kit: selected post ${index + 1}, ${formatPostedAt(post.posted_at)}`}
                      title="Hide from kit"
                      onClick={() => handlePostAction(post.id, "hide")}
                    />
                  )
            }
          />
        </div>
      </div>

      {preview ? null : (
        // Phone owner bar: replaces the visitor's fixed bar in edit mode.
        <div
          data-theme="light"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] lg:hidden"
        >
          <div className="mx-auto grid max-w-xl grid-cols-2 gap-3 px-4 pt-3">
            <Button role="secondary" size="lg" onClick={() => setSheet("theme")}>
              Theme: {themeLabel}
            </Button>
            <Button role="primary" size="lg" icon={<Eye />} onClick={() => setPreview(true)}>
              Preview
            </Button>
          </div>
        </div>
      )}

      <div className={`${OWNER_BAR_CLASS} pb-28 lg:pb-0`}>
      {!preview && hidden.length > 0 ? (
        <section className={PATTERN_POSTS_SECTION_CLASS}>
          <div className={PATTERN_POSTS_HEADER_CLASS}>
            <div>
              <h2 className={cardTitleClasses}>Hidden from kit</h2>
              <p className={PATTERN_SUPPORTING_CLASS}>
                Restore a post to show it on your public kit.
              </p>
            </div>
          </div>
          <div className={PATTERN_POSTS_PANEL_CLASS}>
            {hidden.map((post) => (
              <Card
                key={post.id}
                variant="outlined"
                shape="rounded"
                className={`${PATTERN_POST_CARD_CLASS} text-muted`}
              >
                <Card.Header
                  start={
                    <span className={PATTERN_POST_HEADER_START_CLASS}>
                      <Badge variant="neutral" emphasis="muted" size="sm">
                        Hidden
                      </Badge>
                      <span className={cardSubtitleClasses}>{formatPostedAt(post.posted_at)}</span>
                    </span>
                  }
                  end={
                    <MoreMenu
                      aria-label="Manage hidden post"
                      size="xs"
                      items={[
                        {
                          id: "restore",
                          label: "Restore to kit",
                          start: <Undo2 />,
                        },
                      ]}
                      onAction={(actionId) => handlePostAction(post.id, actionId)}
                    />
                  }
                />
                <Card.Body>
                  <img
                    className={PATTERN_POST_IMAGE_CLASS}
                    src={publicObjectUrl(post.r2_key)}
                    alt=""
                  />
                </Card.Body>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      </div>

      <KitEditSheet
        sheet={sheet}
        onClose={() => setSheet(null)}
        handle={user.handle}
        displayName={user.name ?? null}
        intro={intro}
        details={details}
        brands={brands}
        rateCard={rateCard}
        posts={posts}
        theme={savedTheme}
        onThemeChange={(value) => void handleThemeChange(value)}
        onSaveProfile={handleProfileSave}
        onBrandsChange={handleBrandsChange}
        onRatesSaved={setRateCard}
      />

      <AlertDialog
        open={pendingHidePostId != null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingHidePostId(null);
          }
        }}
        title="Hide this post from Pitchkit?"
        description="It will no longer appear in the shareable Pitchkit. You can add it back later."
        cancelLabel="Keep post"
        confirmLabel="Hide from kit"
        onConfirm={() => {
          void hidePendingPost();
        }}
      />
    </div>
  );
}
