"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  PATTERN_DANGER_ZONE_CLASS,
  PATTERN_DANGER_ZONE_RULE_CLASS,
  PATTERN_DANGER_ZONE_TITLE_CLASS,
} from "@/components/pattern-tokens";
import { AlertDialog, Button, Input, cardBodyTextClasses } from "@/components/wmds";
import {
  DANGER_ZONE_CAPTION,
  DANGER_ZONE_LINE,
  DELETE_ACCOUNT_ACTION,
  DELETE_ACCOUNT_CANCEL,
  DELETE_ACCOUNT_CONFIRM,
  DELETE_ACCOUNT_TITLE,
  DELETE_ACCOUNT_TRIGGER,
  DELETE_ACCOUNT_TYPE_PREFIX,
  DELETE_ACCOUNT_TYPE_SUFFIX,
  deleteConfirmMatches,
} from "@/lib/copy";

/**
 * Danger zone: flat section at the bottom of Account settings. Uses the full
 * erase path (`/auth/disconnect` → `eraseCreatorData`). Focus opens on Cancel
 * (WMDS AlertDialog default — do not override).
 * TODO(#69): swap the heading for WMDS SectionCaption once the WMDS pin moves
 * past 3b75f96 (SectionCaption isn't in the pinned build).
 */
export function DeleteAccountControl({
  confirmWord,
  confirmLine = DELETE_ACCOUNT_CONFIRM,
  onBeforeDelete,
  openRequest = 0,
}: {
  /**
   * What the creator types to confirm, shown in bold: `@handle` for a kit owner; for an email-only
   * account (no Instagram yet) the sign-in email, or `DELETE` when there's no email.
   */
  confirmWord: string;
  /** Consequence line above the field. Email-only accounts pass `EMAIL_ACCOUNT_DELETE_CONFIRM`. */
  confirmLine?: string;
  onBeforeDelete?: () => void;
  /** Bump to open the confirm from elsewhere (the Instagram confirm's "Use Delete account" link). */
  openRequest?: number;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const matches = deleteConfirmMatches(typed, confirmWord);

  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // `/settings#danger-zone`: the settings Dialog mounts after load, so scroll once it exists.
    if (window.location.hash === "#danger-zone") {
      const id = window.setTimeout(() => sectionRef.current?.scrollIntoView({ block: "center" }), 150);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);

  function setDialogOpen(next: boolean) {
    setOpen(next);
    if (!next) setTyped("");
  }
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <section ref={sectionRef} id="danger-zone" aria-labelledby="danger-zone-caption" className={PATTERN_DANGER_ZONE_CLASS}>
      <hr className={PATTERN_DANGER_ZONE_RULE_CLASS} />
      <h2 id="danger-zone-caption" className={PATTERN_DANGER_ZONE_TITLE_CLASS}>
        {DANGER_ZONE_CAPTION}
      </h2>
      <p className={cardBodyTextClasses}>{DANGER_ZONE_LINE}</p>
      <Button
        role="destructive"
        size="md"
        type="button"
        onClick={(event) => {
          // WebKit doesn't focus a clicked button, so the AlertDialog would have nothing to return
          // focus to on Cancel (it fell to main). Same fix as Change email's opener.
          event.currentTarget.focus();
          setOpen(true);
        }}
      >
        {DELETE_ACCOUNT_TRIGGER}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={setDialogOpen}
        title={DELETE_ACCOUNT_TITLE}
        description={confirmLine}
        confirmDisabled={!matches}
        cancelLabel={DELETE_ACCOUNT_CANCEL}
        confirmLabel={DELETE_ACCOUNT_ACTION}
        confirmRole="destructive"
        placement="sheet-on-mobile"
        onConfirm={() => {
          if (!matches) return;
          setDialogOpen(false);
          onBeforeDelete?.();
          formRef.current?.requestSubmit();
        }}
      >
        {/* The field goes in children, outside the description <p> (a <div> can't sit in a <p>). */}
        <Input
          id={inputId}
          size="md"
          label={
            <>
              {DELETE_ACCOUNT_TYPE_PREFIX}
              <strong className="break-all">{confirmWord}</strong>
              {DELETE_ACCOUNT_TYPE_SUFFIX}
            </>
          }
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </AlertDialog>
      <form ref={formRef} action="/auth/disconnect" method="post" hidden>
        {/* Set only by this confirm step; the route refuses deletes without it. */}
        <input type="hidden" name="confirm" value="delete" />
      </form>
    </section>
  );
}
