"use client";

import { forwardRef } from "react";
import { Notice, TextLink } from "@/components/wmds";
import { SUPPORT_EMAIL, type RefusalNoticeCopy } from "@/lib/copy";

/**
 * A refused Instagram connect as a WMDS error Notice (`role="alert"`): title, body and, for a taken
 * Instagram, the support address as a mail link. The wrapper takes programmatic focus (tabIndex -1),
 * the same way the "Instagram disconnected" Notice does. Copy comes from `lib/copy.ts`.
 */
export const RefusalNotice = forwardRef<HTMLDivElement, { copy: RefusalNoticeCopy }>(function RefusalNotice(
  { copy },
  ref,
) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      aria-label={copy.title}
      className="rounded-[var(--radius-card-shell)] outline-none"
      data-refusal-notice=""
    >
      <Notice tone="error" title={copy.title} live="alert">
        {copy.body}
        {copy.supportLead ? (
          <>
            {" "}
            {copy.supportLead} <TextLink href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</TextLink>.
          </>
        ) : null}
      </Notice>
    </div>
  );
});
