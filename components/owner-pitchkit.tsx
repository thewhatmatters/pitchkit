"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EyeOff, Undo2 } from "lucide-react";
import { KitDetailsEditor } from "@/components/kit-details-editor";
import { OwnerIntroEditor } from "@/components/kit-intro";
import { KitProfileLayout } from "@/components/kit-profile";
import { OwnerPastBrands } from "@/components/past-brands";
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
import { RatesEditor } from "@/components/rates-editor";
import { ShareKitButton } from "@/components/share-kit-button";
import {
  AlertDialog,
  Badge,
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
import { kitExtrasFromStored, type FollowerHistoryPoint } from "@/lib/kit-layout";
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
  type KitProfile,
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
import { excludeHiddenFromPublicKit, selectSixPosts } from "@/lib/kit";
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
};

/**
 * Pattern — owner PitchKit (`examples-pitchkit--owner-pitch-kit`)
 * plus Pattern — intro (owner) (`examples-pitchkit--intro-owner`)
 * plus Pattern — past brands (owner) (`examples-pitchkit--past-brands-owner`).
 * Header + Paper / Studio / Report theme picker, then the editors (intro,
 * contact email, city, topics, reply note, past brands), then **What brands
 * see**: the public kit's own `KitProfileLayout` in owner mode, painted in the
 * chosen theme, with hide-from-kit on each post. Hidden posts restore below.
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
}: OwnerPitchKitProps) {
  const [rateCard, setRateCard] = useState<RateCard | null>(rateCardProp);
  const [postNotice, setPostNotice] = useState<string | null>(null);
  const [pendingHidePostId, setPendingHidePostId] = useState<string | null>(null);
  const [intro, setIntro] = useState(introProp ?? "");
  const [brands, setBrands] = useState<PastBrand[]>(() => [...pastBrands]);
  const [savedTheme, setSavedTheme] = useState<PitchKitTheme>(themeProp);
  const [details, setDetails] = useState<KitDetails>(detailsProp);
  const introSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setDetails(detailsProp);
  }, [detailsProp]);

  useEffect(() => {
    setIntro(introProp ?? "");
  }, [introProp]);

  useEffect(() => {
    setBrands([...pastBrands]);
  }, [pastBrands]);

  useEffect(() => {
    setSavedTheme(themeProp);
  }, [themeProp]);

  useEffect(() => {
    return () => {
      if (introSaveTimer.current) {
        clearTimeout(introSaveTimer.current);
      }
    };
  }, []);

  const visiblePosts = useMemo(
    () => selectSixPosts(excludeHiddenFromPublicKit(posts)),
    [posts],
  );
  const { hidden } = useMemo(() => partitionOwnerProofPosts(posts), [posts]);

  async function persistProfile(profile: KitProfile, fromIntroTimer = false) {
    // Any other save already carries the current intro: drop a pending intro save.
    if (!fromIntroTimer && introSaveTimer.current) {
      clearTimeout(introSaveTimer.current);
      introSaveTimer.current = null;
    }
    const result = await saveKitProfile(profile);
    if (!result.ok) {
      toast.add({
        title: TOAST_KIT_PROFILE_FAILED_TITLE,
        description: result.error || TOAST_KIT_PROFILE_FAILED_DESCRIPTION,
      });
      return false;
    }
    return true;
  }

  // The profile as of the latest render. A delayed save (the intro timer) reads
  // this when it fires, so it never sends a theme or details from an older render.
  const latestProfile = useRef<KitProfile>({ intro: normalizeIntro(intro), past_brands: brands, theme: savedTheme, details });
  latestProfile.current = { intro: normalizeIntro(intro), past_brands: brands, theme: savedTheme, details };

  function currentProfile(overrides: Partial<KitProfile> = {}): KitProfile {
    return { ...latestProfile.current, ...overrides };
  }

  async function handleDetailsChange(next: KitDetails) {
    const previous = details;
    setDetails(next);
    if (!(await persistProfile(currentProfile({ details: next })))) {
      setDetails(previous);
    }
  }

  function handleIntroChange(value: string) {
    setIntro(value);
    if (introSaveTimer.current) {
      clearTimeout(introSaveTimer.current);
    }
    introSaveTimer.current = setTimeout(() => {
      introSaveTimer.current = null;
      void persistProfile(currentProfile({ intro: normalizeIntro(value) }), true);
    }, 400);
  }

  async function handleThemeChange(value: string) {
    if (!isPitchKitTheme(value) || value === savedTheme) {
      return;
    }
    const previous = savedTheme;
    setSavedTheme(value);
    if (await persistProfile(currentProfile({ theme: value }))) {
      toast.add({
        title: TOAST_THEME_SAVED_TITLE,
        description: toastThemeSavedDescription(PITCHKIT_THEME_LABELS[value]),
      });
    } else {
      setSavedTheme(previous);
    }
  }

  function handleBrandsChange(next: PastBrand[]) {
    setBrands(next);
    void persistProfile(currentProfile({ past_brands: next }));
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
          end={<ShareKitButton handle={user.handle} />}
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

      <Card as="section" variant="outlined" shape="rounded" aria-labelledby="kit-profile-edit" className="col-span-full min-w-0">
        <Card.Header
          start={
            <>
              <h2 id="kit-profile-edit" className={cardTitleClasses}>
                Profile
              </h2>
              <p className={cardSubtitleClasses}>Your intro and how brands reach you. Saved as you go.</p>
            </>
          }
        />
        <Card.Body>
          <div className="flex min-w-0 flex-col gap-4 px-3.5 py-4">
            <OwnerIntroEditor intro={intro} onIntroChange={handleIntroChange} />
            <KitDetailsEditor details={details} onDetailsChange={(next) => void handleDetailsChange(next)} />
          </div>
        </Card.Body>
      </Card>

      <RatesEditor card={rateCard} posts={posts} onSaved={setRateCard} />

      <OwnerPastBrands brands={brands} onBrandsChange={handleBrandsChange} />

      <section aria-labelledby="kit-preview" className="col-span-full flex min-w-0 flex-col gap-3">
        <div>
          <h2 id="kit-preview" className={cardTitleClasses}>
            What brands see
          </h2>
          <p className={PATTERN_SUPPORTING_CLASS}>
            Your public kit in {PITCHKIT_THEME_LABELS[savedTheme]}. Hide a post from its menu.
          </p>
        </div>
        <div data-theme={previewTheme} className={OWNER_KIT_PREVIEW_CLASS}>
          <KitProfileLayout
            mode="owner"
            user={user}
            posts={visiblePosts}
            engagementRate={engagementRate}
            typicalReach={typicalReach}
            typicalSaves={typicalSaves}
            hasInsights={hasInsights}
            audience={audience}
            intro={normalizeIntro(intro)}
            pastBrands={brands}
            theme={savedTheme}
            followerHistory={followerHistory}
            extras={kitExtrasFromStored({ details, nonFollowerReachPercent, rates: publicRates(rateCard) })}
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
