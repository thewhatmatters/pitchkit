"use client";

import { useEffect, useMemo, useState } from "react";
import { EyeOff, Undo2 } from "lucide-react";
import { KitEditDialog } from "@/components/kit-edit-dialog";
import { KitProfileLayout, type KitEditSection } from "@/components/kit-profile";
import {
  OWNER_KIT_PREVIEW_CLASS,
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
  MoreMenu,
  PageHeader,
  SegmentedControl,
  cardSubtitleClasses,
  cardTitleClasses,
  toast,
} from "@/components/wmds";
import {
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
  TOAST_THEME_SAVED_TITLE,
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
};

/**
 * Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`).
 * Header (Share kit, Open public kit, Paper / Studio / Report theme picker),
 * then the public kit's own `KitProfileLayout` in edit mode, painted in the
 * chosen theme: what the owner sees is what visitors see, plus an edit control
 * where each owner-set element sits (bio, topics, city, rates, contact, past
 * brands — `KitEditDialog`, intro owner `examples-pitchkit--intro-owner`, past
 * brands owner `examples-pitchkit--past-brands-owner`), "From Instagram" on
 * synced numbers, and empty states for sections visitors don't see yet.
 * Hide-from-kit sits on each post; hidden posts restore below.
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
}: OwnerPitchKitProps) {
  const [rateCard, setRateCard] = useState<RateCard | null>(rateCardProp);
  const [postNotice, setPostNotice] = useState<string | null>(null);
  const [pendingHidePostId, setPendingHidePostId] = useState<string | null>(null);
  const [intro, setIntro] = useState<string | null>(normalizeIntro(introProp));
  const [brands, setBrands] = useState<PastBrand[]>(() => [...pastBrands]);
  const [savedTheme, setSavedTheme] = useState<PitchKitTheme>(themeProp);
  const [details, setDetails] = useState<KitDetails>(detailsProp);
  const [editing, setEditing] = useState<KitEditSection | null>(null);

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

  function savedToast() {
    toast.add({ title: TOAST_KIT_SAVED_TITLE, description: TOAST_KIT_SAVED_DESCRIPTION });
  }

  async function handleDetailsSave(next: KitDetails) {
    if (!(await persistProfile({ details: next }))) return false;
    setDetails(next);
    savedToast();
    return true;
  }

  async function handleIntroSave(next: string | null) {
    if (!(await persistProfile({ intro: next }))) return false;
    setIntro(next);
    savedToast();
    return true;
  }

  async function handleThemeChange(value: string) {
    if (!isPitchKitTheme(value) || value === savedTheme) {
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

  return (
    <div className={PATTERN_THEME_KIT_CLASS}>
      <section className={PATTERN_HEADER_SECTION_CLASS}>
        <PageHeader
          variant="page"
          title={PITCHKIT_OWNER_TITLE}
          end={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button role="secondary" size="sm" render={<a href={kitPath(user.handle)} target="_blank" rel="noopener" />}>
                Open public kit
              </Button>
              <ShareKitButton handle={user.handle} />
            </div>
          }
        />
        <div className={PATTERN_HEADER_COPY_CLASS}>
          <p className={PATTERN_SUPPORTING_CLASS}>{PITCHKIT_OWNER_SUPPORTING}</p>
        </div>
        <div className={PATTERN_THEME_PICKER_ROW_CLASS}>
          <span className={PATTERN_SUPPORTING_CLASS}>Kit theme</span>
          <SegmentedControl
            aria-label="Kit theme"
            size="sm"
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
        </div>
      </section>

      <section aria-label="Your kit, as visitors see it, with edit controls" className="col-span-full flex min-w-0 flex-col gap-3">
        <p className={PATTERN_SUPPORTING_CLASS}>
          This is your public kit in {PITCHKIT_THEME_LABELS[savedTheme]}, exactly as brands see it. Edit what you set; numbers from
          Instagram update on their own. Sections marked &ldquo;Hidden from visitors&rdquo; show once they have something in them.
        </p>
        <div data-theme={previewTheme} className={OWNER_KIT_PREVIEW_CLASS}>
          <KitProfileLayout
            mode="owner"
            edit={{ onEdit: setEditing }}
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
            extras={kitExtrasFromStored({ details, nonFollowerReachPercent, rates: publicRates(rateCard) ?? sampleRates })}
            postNotice={postNotice}
            renderPostMenu={(post, index) => (
              <MoreMenu
                aria-label={`Manage selected post ${index + 1}, ${formatPostedAt(post.posted_at)}`}
                size="xs"
                items={[
                  {
                    id: "hide",
                    label: "Hide from kit",
                    start: <EyeOff />,
                  },
                ]}
                onAction={(actionId) => handlePostAction(post.id, actionId)}
              />
            )}
          />
        </div>
      </section>

      {hidden.length > 0 ? (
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

      <KitEditDialog
        section={editing}
        onClose={() => setEditing(null)}
        intro={intro}
        details={details}
        brands={brands}
        rateCard={rateCard}
        posts={posts}
        onSaveIntro={handleIntroSave}
        onSaveDetails={handleDetailsSave}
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
