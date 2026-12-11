"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/wmds";
import {
  PITCHKIT_CITY_MAX,
  PITCHKIT_CONTACT_EMAIL_MAX,
  PITCHKIT_REPLY_NOTE_MAX,
  PITCHKIT_TOPICS_MAX,
  normalizeContactEmail,
  normalizeKitDetails,
  type KitDetails,
} from "@/lib/kit-profile";

type Draft = { contact_email: string; topics: string; city: string; reply_note: string };

function toDraft(details: KitDetails): Draft {
  return {
    contact_email: details.contact_email ?? "",
    topics: details.topics.join(", "),
    city: details.city ?? "",
    reply_note: details.reply_note ?? "",
  };
}

function sameDetails(a: KitDetails, b: KitDetails): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Owner editor for the kit's contact email, city, topics and reply note.
 * Each field saves when it loses focus; an email that isn't an address is
 * flagged and not saved.
 */
export function KitDetailsEditor({
  details,
  onDetailsChange,
}: {
  details: KitDetails;
  onDetailsChange: (next: KitDetails) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(details));
  const [emailError, setEmailError] = useState(false);
  // Details this editor just saved: echoing them back must not reset a field being typed.
  const committed = useRef<KitDetails>(details);

  useEffect(() => {
    if (sameDetails(details, committed.current)) return;
    committed.current = details;
    setDraft(toDraft(details));
  }, [details]);

  function commit(next: Draft = draft) {
    const emailTyped = next.contact_email.trim();
    const emailBad = emailTyped !== "" && normalizeContactEmail(emailTyped) == null;
    setEmailError(emailBad);
    const clean = normalizeKitDetails({
      contact_email: emailBad ? committed.current.contact_email : emailTyped,
      topics: next.topics.split(","),
      city: next.city,
      reply_note: next.reply_note,
    });
    if (!sameDetails(clean, committed.current)) {
      committed.current = clean;
      onDetailsChange(clean);
    }
  }

  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value }),
    onBlur: () => commit(),
  });

  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <Input
        label="Contact email"
        description="Brands email you here. Shown on your kit and pitch links."
        type="email"
        autoComplete="email"
        maxLength={PITCHKIT_CONTACT_EMAIL_MAX}
        placeholder="you@example.com"
        status={emailError ? "error" : undefined}
        message={emailError ? "Enter an email like name@example.com. Not saved." : undefined}
        {...field("contact_email")}
      />
      <Input
        label="City"
        description="Where you're based."
        maxLength={PITCHKIT_CITY_MAX}
        placeholder="Austin, Texas"
        {...field("city")}
      />
      <Input
        label="Topics"
        description={`Up to ${PITCHKIT_TOPICS_MAX}, separated by commas.`}
        placeholder="Austin food, Weeknight cooking"
        {...field("topics")}
      />
      <Input
        label="Reply note"
        description="Shown under your contact email."
        maxLength={PITCHKIT_REPLY_NOTE_MAX}
        placeholder="Usually replies within 2 days"
        {...field("reply_note")}
      />
    </div>
  );
}
