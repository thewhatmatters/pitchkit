"use client";

import { useEffect, useState } from "react";
import { OwnerPastBrands } from "@/components/past-brands";
import { RatesEditor } from "@/components/rates-editor";
import type { KitEditSection } from "@/components/kit-profile";
import { Button, Dialog, Input, TextArea, dialogFooterActionsClasses } from "@/components/wmds";
import {
  PITCHKIT_CITY_MAX,
  PITCHKIT_CONTACT_EMAIL_MAX,
  PITCHKIT_INTRO_HARD_LIMIT,
  PITCHKIT_REPLY_NOTE_MAX,
  PITCHKIT_TOPICS_MAX,
  contactEmailIssue,
  normalizeIntro,
  normalizeKitDetails,
  pitchKitIntroStatus,
  topicsIssue,
  type KitDetails,
  type PastBrand,
} from "@/lib/kit-profile";
import type { RateCard } from "@/lib/rate-card";
import type { Media } from "@/lib/schema";

type Draft = { intro: string; city: string; topics: string; contact_email: string; reply_note: string };

const TITLES: Record<KitEditSection, string> = {
  bio: "Bio",
  topics: "Topics",
  city: "City",
  contact: "Contact",
  rates: "Rates",
  brands: "Past brands",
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

/**
 * Owner edit-in-place: one WMDS Dialog whose body is the editor for the
 * section the owner picked on the kit. Text fields save through the kit
 * profile save path; rates and past brands reuse their existing editors.
 * Placeholder chrome until Product Designer's owner edit-mode spec lands.
 */
export function KitEditDialog({
  section,
  onClose,
  intro,
  details,
  brands,
  rateCard,
  posts,
  onSaveIntro,
  onSaveDetails,
  onBrandsChange,
  onRatesSaved,
}: {
  section: KitEditSection | null;
  onClose: () => void;
  intro: string | null;
  details: KitDetails;
  brands: PastBrand[];
  rateCard: RateCard | null;
  posts: readonly Media[];
  onSaveIntro: (intro: string | null) => Promise<boolean>;
  onSaveDetails: (details: KitDetails) => Promise<boolean>;
  onBrandsChange: (brands: PastBrand[]) => void;
  onRatesSaved: (card: RateCard) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(intro, details));
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  // Each open starts from what is stored.
  useEffect(() => {
    if (section != null) {
      setDraft(toDraft(intro, details));
      setShowErrors(false);
    }
    // Only on open: a save echoing back must not reset the fields mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const emailError = contactEmailIssue(draft.contact_email);
  const topicError = topicsIssue(draft.topics);
  const introTooLong = draft.intro.length > PITCHKIT_INTRO_HARD_LIMIT;
  const invalid =
    (section === "contact" && emailError != null) || (section === "topics" && topicError != null) || (section === "bio" && introTooLong);

  async function save() {
    if (section == null) return;
    if (invalid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    let ok: boolean;
    if (section === "bio") {
      ok = await onSaveIntro(normalizeIntro(draft.intro));
    } else {
      const patch: Partial<KitDetails> =
        section === "city"
          ? { city: draft.city }
          : section === "topics"
            ? { topics: draft.topics.split(",") }
            : { contact_email: draft.contact_email.trim() || null, reply_note: draft.reply_note };
      ok = await onSaveDetails(normalizeKitDetails({ ...details, ...patch }));
    }
    setSaving(false);
    if (ok) onClose();
  }

  const textSection = section === "bio" || section === "city" || section === "topics" || section === "contact";
  const set = (key: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <Dialog open={section != null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <Dialog.Content
        title={section ? TITLES[section] : undefined}
        size={section === "rates" ? "lg" : "md"}
        footer={
          textSection ? (
            <div className={dialogFooterActionsClasses}>
              <Button size="sm" role="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                size="sm"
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
        {section === "bio" ? (
          <TextArea
            label="Bio"
            description="One or two lines on what you make and who it's for. Not your Instagram bio."
            placeholder="What you create and who you create it for"
            value={draft.intro}
            maxLength={PITCHKIT_INTRO_HARD_LIMIT}
            status={pitchKitIntroStatus(draft.intro)}
            rows={4}
            onChange={set("intro")}
          />
        ) : section === "city" ? (
          <Input
            label="City"
            description="Where you're based. Leave empty to hide it."
            maxLength={PITCHKIT_CITY_MAX}
            placeholder="Austin, Texas"
            value={draft.city}
            onChange={set("city")}
          />
        ) : section === "topics" ? (
          <Input
            label="Topics"
            description={`Up to ${PITCHKIT_TOPICS_MAX}, separated by commas.`}
            placeholder="Austin food, Weeknight cooking"
            value={draft.topics}
            status={showErrors && topicError ? "error" : undefined}
            message={showErrors ? (topicError ?? undefined) : undefined}
            onChange={set("topics")}
          />
        ) : section === "contact" ? (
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
        ) : section === "rates" ? (
          <RatesEditor
            card={rateCard}
            posts={posts}
            onSaved={(card) => {
              onRatesSaved(card);
              onClose();
            }}
          />
        ) : section === "brands" ? (
          <OwnerPastBrands brands={brands} onBrandsChange={onBrandsChange} />
        ) : null}
      </Dialog.Content>
    </Dialog>
  );
}
