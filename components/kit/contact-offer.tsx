"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/wmds";
import {
  CONTACT_MISSING_ACTION,
  CONTACT_MISSING_BODY,
  CONTACT_MISSING_TITLE,
  CONTACT_OFFER_OTHER,
  CONTACT_OFFER_SAVING,
  contactOfferBody,
  contactOfferUse,
} from "@/lib/copy";
import { contactEmailOffer } from "@/lib/kit-profile";

/**
 * "Brands can’t reach you yet", moved from the old edit mode unchanged (main's contact offer): an
 * email account is offered its sign-in email (saved only on **Use {email}**), else **Add your email**.
 * "Use a different email" / "Add your email" open Edit profile.
 */
export function ContactOffer({
  contactEmail,
  signInEmail,
  onUse,
  onOpenProfile,
}: {
  contactEmail: string | null;
  signInEmail: string | null;
  /** Saves the offered email as the contact email; resolves false on failure. */
  onUse: (email: string) => Promise<boolean>;
  onOpenProfile: () => void;
}) {
  const [saving, setSaving] = useState(false);
  if (contactEmail != null) return null;
  const offer = contactEmailOffer(contactEmail, signInEmail);
  return offer ? (
    <Notice
      tone="warning"
      title={CONTACT_MISSING_TITLE}
      action={
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            role="primary"
            size="md"
            className="max-w-full min-w-0 [&>span]:min-w-0 [&>span]:truncate"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onUse(offer);
              setSaving(false);
            }}
          >
            {saving ? CONTACT_OFFER_SAVING : contactOfferUse(offer)}
          </Button>
          <Button role="secondary" size="md" onClick={onOpenProfile}>
            {CONTACT_OFFER_OTHER}
          </Button>
        </div>
      }
    >
      <span className="[overflow-wrap:anywhere]">{contactOfferBody(offer)}</span>
    </Notice>
  ) : (
    <Notice
      tone="warning"
      title={CONTACT_MISSING_TITLE}
      action={
        <Button role="secondary" size="md" onClick={onOpenProfile}>
          {CONTACT_MISSING_ACTION}
        </Button>
      }
    >
      {CONTACT_MISSING_BODY}
    </Notice>
  );
}
