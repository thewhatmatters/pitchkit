"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { OwnerPastBrands } from "@/components/past-brands";
import { PATTERN_SUPPORTING_CLASS } from "@/components/pattern-tokens";
import { RatesEditor } from "@/components/rates-editor";
import type { KitEditSection } from "@/components/kit-profile";
import { Button, Input, SegmentedControl, Sheet, TextArea, dialogFooterActionsClasses } from "@/components/wmds";
import {
  PITCHKIT_CITY_MAX,
  PITCHKIT_CONTACT_EMAIL_MAX,
  PITCHKIT_INTRO_HARD_LIMIT,
  PITCHKIT_REPLY_NOTE_MAX,
  PITCHKIT_THEME_LABELS,
  PITCHKIT_THEMES,
  PITCHKIT_TOPICS_MAX,
  contactEmailIssue,
  normalizeIntro,
  normalizeKitDetails,
  pitchKitIntroStatus,
  topicsIssue,
  type KitDetails,
  type KitProfilePatch,
  type PastBrand,
  type PitchKitTheme,
} from "@/lib/kit-profile";
import type { RateCard } from "@/lib/rate-card";
import type { Media } from "@/lib/schema";

/** What a sheet can hold: the kit's Edit buttons, plus the phone theme picker. */
export type KitSheet = KitEditSection | "theme";

type Draft = { intro: string; city: string; topics: string; contact_email: string; reply_note: string };

const TITLES: Record<KitSheet, string> = {
  profile: "Profile",
  contact: "Contact",
  rates: "Rates",
  brands: "Past brands",
  theme: "Kit theme",
};

function toDraft(intro: string | null, details: KitDetails): Draft {
  return {
    intro: intro ?? "",
    city: details.city ?? "",
    topics: details.topics.join(", "),
    contact_email: details.contact_email ?? "",
    reply_note: details.reply_note ?? "",
  };
}

const DESKTOP = "(min-width: 1024px)";
function subscribe(callback: () => void) {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** Owner edit-mode spec §2: an end sheet on desktop (lg+), a bottom sheet below. */
function useDesktop() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP).matches,
    () => true,
  );
}

/**
 * Owner edit mode (Product Designer's owner spec §2): each Edit button on the
 * kit opens a WMDS Sheet (side end on desktop, bottom on phones). Profile and
 * contact save one patch through the kit profile path; rates and past brands
 * reuse their editors; on phones the theme picker lives here too.
 */
export function KitEditSheet({
  sheet,
  onClose,
  handle,
  displayName,
  intro,
  details,
  brands,
  rateCard,
  posts,
  theme,
  onThemeChange,
  onSaveProfile,
  onBrandsChange,
  onRatesSaved,
}: {
  sheet: KitSheet | null;
  onClose: () => void;
  handle: string;
  displayName: string | null;
  intro: string | null;
  details: KitDetails;
  brands: PastBrand[];
  rateCard: RateCard | null;
  posts: readonly Media[];
  theme: PitchKitTheme;
  onThemeChange: (theme: string) => void;
  onSaveProfile: (patch: Pick<KitProfilePatch, "intro" | "details">) => Promise<boolean>;
  onBrandsChange: (brands: PastBrand[]) => void;
  onRatesSaved: (card: RateCard) => void;
}) {
  const desktop = useDesktop();
  const [draft, setDraft] = useState<Draft>(() => toDraft(intro, details));
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  // Each open starts from what is stored.
  useEffect(() => {
    if (sheet != null) {
      setDraft(toDraft(intro, details));
      setShowErrors(false);
    }
    // Only on open: a save echoing back must not reset the fields mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  const emailError = contactEmailIssue(draft.contact_email);
  const topicError = topicsIssue(draft.topics);
  const invalid =
    (sheet === "contact" && emailError != null) ||
    (sheet === "profile" && (topicError != null || draft.intro.length > PITCHKIT_INTRO_HARD_LIMIT));

  async function save() {
    if (sheet !== "profile" && sheet !== "contact") return;
    if (invalid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    const ok =
      sheet === "profile"
        ? await onSaveProfile({
            intro: normalizeIntro(draft.intro),
            details: normalizeKitDetails({ ...details, city: draft.city, topics: draft.topics.split(",") }),
          })
        : await onSaveProfile({
            details: normalizeKitDetails({
              ...details,
              contact_email: draft.contact_email.trim() || null,
              reply_note: draft.reply_note,
            }),
          });
    setSaving(false);
    if (ok) onClose();
  }

  const set = (key: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((prev) => ({ ...prev, [key]: event.target.value }));
  const hasForm = sheet === "profile" || sheet === "contact";

  return (
    <Sheet open={sheet != null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <Sheet.Content
        side={desktop ? "end" : "bottom"}
        size={sheet === "rates" ? "lg" : "md"}
        title={sheet ? TITLES[sheet] : undefined}
        footer={
          hasForm ? (
            <div className={dialogFooterActionsClasses}>
              <Button role="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                role="primary"
                status={saving ? "loading" : undefined}
                statusLabels={{ loading: "Saving…" }}
                onClick={() => void save()}
              >
                Save
              </Button>
            </div>
          ) : undefined
        }
      >
        {sheet === "profile" ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <p className="type-label text-fg">
                {displayName ? `${displayName} · ` : ""}@{handle}
              </p>
              <p className={PATTERN_SUPPORTING_CLASS}>From Instagram. Change them there.</p>
            </div>
            <Input
              label="City"
              description="Where you're based. Leave empty to hide it."
              maxLength={PITCHKIT_CITY_MAX}
              placeholder="Austin, Texas"
              value={draft.city}
              onChange={set("city")}
            />
            <Input
              label="Topics"
              description={`Up to ${PITCHKIT_TOPICS_MAX}, separated by commas.`}
              placeholder="Austin food, Weeknight cooking"
              value={draft.topics}
              status={showErrors && topicError ? "error" : undefined}
              message={showErrors ? (topicError ?? undefined) : undefined}
              onChange={set("topics")}
            />
            <TextArea
              label="About you"
              description="A line on what you make and who it's for. Not your Instagram bio."
              placeholder="What you create and who you create it for"
              value={draft.intro}
              maxLength={PITCHKIT_INTRO_HARD_LIMIT}
              status={pitchKitIntroStatus(draft.intro)}
              rows={4}
              onChange={set("intro")}
            />
          </div>
        ) : sheet === "contact" ? (
          <div className="flex flex-col gap-4">
            <Input
              label="Contact email"
              description="Brands email you here. Shown on your kit and pitch links. Leave empty to hide it."
              type="email"
              autoComplete="email"
              maxLength={PITCHKIT_CONTACT_EMAIL_MAX}
              placeholder="you@example.com"
              value={draft.contact_email}
              status={showErrors && emailError ? "error" : undefined}
              message={showErrors ? (emailError ?? undefined) : undefined}
              onChange={set("contact_email")}
            />
            <Input
              label="Reply note"
              description="Shown under your contact email."
              maxLength={PITCHKIT_REPLY_NOTE_MAX}
              placeholder="Usually replies within 2 days"
              value={draft.reply_note}
              onChange={set("reply_note")}
            />
          </div>
        ) : sheet === "rates" ? (
          <RatesEditor
            card={rateCard}
            posts={posts}
            onSaved={(card) => {
              onRatesSaved(card);
              onClose();
            }}
          />
        ) : sheet === "brands" ? (
          <OwnerPastBrands brands={brands} onBrandsChange={onBrandsChange} />
        ) : sheet === "theme" ? (
          <div className="flex flex-col gap-3">
            <SegmentedControl aria-label="Kit theme" size="lg" layout="stretch" value={theme} onValueChange={onThemeChange}>
              {PITCHKIT_THEMES.map((t) => (
                <SegmentedControl.Item key={t} value={t}>
                  {PITCHKIT_THEME_LABELS[t]}
                </SegmentedControl.Item>
              ))}
            </SegmentedControl>
            <p className={PATTERN_SUPPORTING_CLASS}>
              Your kit keeps this theme whatever light or dark setting a visitor uses.
            </p>
          </div>
        ) : null}
      </Sheet.Content>
    </Sheet>
  );
}
