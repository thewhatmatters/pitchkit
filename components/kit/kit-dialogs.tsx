"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LOCATION_SPACER_ATTR, LocationFields, locationFromPlace, locationSelection, sameLocation, type LocationValue } from "@/components/kit/location-fields";
import { OwnerPastBrands } from "@/components/past-brands";
import { RatesEditor } from "@/components/rates-editor";
import { AlertDialog, Avatar, Button, Dialog, IconButton, Input, Notice, TextArea } from "@/components/wmds";
import {
  DIALOG_CLOSE,
  DIALOG_SAVE,
  DIALOG_SAVING,
  DISCARD_CONFIRM,
  DISCARD_KEEP,
  DISCARD_TITLE,
  KIT_EDIT_BRANDS,
  KIT_EDIT_RATES,
  PROFILE_DIALOG_TITLE,
  PROFILE_IDENTITY_NOTE,
  PROFILE_SAVE_FAILED,
  profileIdentityLine,
} from "@/lib/copy";
import {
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
  type KitProfileSavePatch,
  type PastBrand,
} from "@/lib/kit-profile";
import type { RateCard } from "@/lib/rate-card";
import type { Media } from "@/lib/schema";

/** Focus an element after the WMDS Dialog's own initial focus (two frames). */
export function focusAfterOpen(get: () => HTMLElement | null | undefined) {
  let second = 0;
  const first = window.requestAnimationFrame(() => {
    second = window.requestAnimationFrame(() => get()?.focus());
  });
  return () => {
    window.cancelAnimationFrame(first);
    window.cancelAnimationFrame(second);
  };
}

/**
 * The bar-header dialog every Edit kit and pitch form uses (edit-profile-dialog spec): WMDS Dialog,
 * centred (`size`), full screen on phones, close X at the left, the title, the action at the right,
 * no footer; the body scrolls. Closing with unsaved changes asks first ("Discard your changes?"), so
 * the scrim and Escape are handled here rather than by the Dialog.
 */
export function BarDialog({
  open,
  onClose,
  title,
  description,
  dirty,
  action,
  size = "md",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Unsaved changes: closing asks first. */
  dirty: boolean;
  /** The header action (Save, Create…); omit for editors that save on their own. */
  action?: ReactNode;
  size?: "md" | "lg";
  children: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  // The element that opened the dialog, read while rendering the open (before the dialog moves focus),
  // so every close (Save, X, Escape, scrim, Discard) can put focus back on it. Why Edit profile lost it:
  // after Discard the AlertDialog hands focus back to the field it came from inside the closing dialog
  // (City), and when the dialog's node is removed focus falls to body; the dialog's own return had
  // already run. This watches until the dialog is gone instead of relying on that order.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== "undefined") {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  wasOpen.current = open;
  useEffect(() => {
    if (open) return;
    const el = opener.current;
    if (!el) return;
    // Watch focus while the dialog animates out (up to ~1 s): if it drops to body or main (or stays in
    // the closing dialog, whose node then goes), put it back on the opener. If something outside the
    // dialog takes focus on purpose (New pitch → the new row), leave it.
    let frame = 0;
    let count = 0;
    const tick = () => {
      const active = document.activeElement;
      const lost = !active || active === document.body || active.tagName === "MAIN" || !active.isConnected;
      if (lost) {
        if (el.isConnected) el.focus();
        opener.current = null;
        return;
      }
      const inDialog = active.closest('[role="dialog"], [role="alertdialog"]') != null;
      if (!inDialog || ++count > 60) {
        opener.current = null;
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [open]);
  // True while the confirm is open and for one frame after it closes, so the Escape that closes the
  // confirm (Keep editing) can't also reach the dialog underneath and ask again.
  const confirmOpen = useRef(false);
  const returnTo = useRef<HTMLElement | null>(null);
  // X, Escape and the scrim all come here (WMDS Dialog reports Escape and scrim through onOpenChange).
  const closeButton = useRef<HTMLButtonElement>(null);
  const requestClose = (from?: HTMLElement | null) => {
    if (confirmOpen.current) return;
    if (!dirty) return onClose();
    // Where focus was: the field or body for Escape and the scrim; X for X (WebKit doesn't focus a
    // clicked button, so it's named explicitly).
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    returnTo.current = from ?? (active?.closest('[role="dialog"]') ? active : closeButton.current);
    confirmOpen.current = true;
    setConfirming(true);
  };
  const keepEditing = () => {
    setConfirming(false);
    const el = returnTo.current;
    // After the confirm's own focus return: back to the field (or button) the person was on.
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        confirmOpen.current = false;
        el?.focus();
      }),
    );
  };
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
      >
        <Dialog.Content
          size={size}
          fullOnMobile
          headerLayout="bar"
          showClose={false}
          title={title}
          description={description}
          headerStart={
            <IconButton
              ref={closeButton}
              role="ghost"
              size="md"
              icon={<X />}
              aria-label={DIALOG_CLOSE}
              onClick={() => requestClose(closeButton.current)}
            />
          }
          headerEnd={action}
        >
          {children}
        </Dialog.Content>
      </Dialog>
      <AlertDialog
        open={confirming}
        onOpenChange={(next) => {
          if (!next) keepEditing();
        }}
        title={DISCARD_TITLE}
        cancelLabel={DISCARD_KEEP}
        confirmLabel={DISCARD_CONFIRM}
        onConfirm={() => {
          setConfirming(false);
          confirmOpen.current = false;
          onClose();
        }}
      />
    </>
  );
}

type ProfileDraft = { intro: string; topics: string; contact_email: string; reply_note: string };

function toDraft(intro: string | null, details: KitDetails): ProfileDraft {
  return {
    intro: intro ?? "",
    topics: details.topics.join(", "),
    contact_email: details.contact_email ?? "",
    reply_note: details.reply_note ?? "",
  };
}

/**
 * Edit profile: profile and contact in one dialog, one Save (one `/api/kit/profile` patch with
 * `intro` and `details`, the same request the two sheets sent between them).
 */
export function EditProfileDialog({
  open,
  onClose,
  name,
  handle,
  avatarUrl,
  intro,
  details,
  onSave,
  focusContact = false,
}: {
  open: boolean;
  onClose: () => void;
  /** "Add your email" / "Use a different email": open with focus on Contact email. */
  focusContact?: boolean;
  name: string | null;
  handle: string;
  avatarUrl: string | undefined;
  intro: string | null;
  details: KitDetails;
  /** Saves the patch; resolves false when the server refused it. */
  onSave: (patch: Pick<KitProfileSavePatch, "intro" | "details">) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<ProfileDraft>(() => toDraft(intro, details));
  const [location, setLocation] = useState<LocationValue>(() => locationFromPlace(details.place));
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(false);
  const [failed, setFailed] = useState(false);
  const introRef = useRef<HTMLTextAreaElement>(null);
  const topicsRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(toDraft(intro, details));
    setLocation(locationFromPlace(details.place));
    setChecked(false);
    setFailed(false);
    return focusAfterOpen(() => (focusContact ? emailRef.current : introRef.current));
    // Only on open: a save echoing back must not reset the fields mid-edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const initial = toDraft(intro, details);
  const locationChanged = !sameLocation(location, locationFromPlace(details.place));
  const dirty = locationChanged || (Object.keys(draft) as (keyof ProfileDraft)[]).some((key) => draft[key] !== initial[key]);
  const topicError = topicsIssue(draft.topics);
  const emailError = contactEmailIssue(draft.contact_email);
  const introTooLong = draft.intro.length > PITCHKIT_INTRO_HARD_LIMIT;

  async function save() {
    if (saving) return;
    if (introTooLong || topicError || emailError) {
      setChecked(true);
      (introTooLong ? introRef : topicError ? topicsRef : emailRef).current?.focus();
      return;
    }
    setSaving(true);
    setFailed(false);
    const { place: _storedPlace, ...kept } = normalizeKitDetails({
      ...details,
      topics: draft.topics.split(","),
      contact_email: draft.contact_email.trim() || null,
      reply_note: draft.reply_note,
    });
    const ok = await onSave({
      intro: normalizeIntro(draft.intro),
      // Location only when it changed: ids (the server fills names and the kit line). Picking or
      // clearing it also drops the old free-text city, so "clear all three" hides the line.
      details: locationChanged ? { ...kept, city: null, place: locationSelection(location) } : kept,
    });
    setSaving(false);
    if (ok) onClose();
    else setFailed(true);
  }

  const set = (key: keyof ProfileDraft) => (event: { target: { value: string } }) =>
    setDraft((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <BarDialog
      open={open}
      onClose={onClose}
      title={PROFILE_DIALOG_TITLE}
      dirty={dirty}
      action={
        <Button
          role="primary"
          size="md"
          disabled={!dirty}
          status={saving ? "loading" : undefined}
          statusLabels={{ loading: DIALOG_SAVING }}
          onClick={() => void save()}
        >
          {DIALOG_SAVE}
        </Button>
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        {failed ? (
          <Notice tone="error" live="alert">
            {PROFILE_SAVE_FAILED}
          </Notice>
        ) : null}
        <div data-theme="paper" className="flex min-w-0 items-center gap-3 rounded-[var(--radius-control-box)] bg-surface p-3 text-fg">
          <Avatar name={name ?? handle} src={avatarUrl} size="lg" />
          <div className="flex min-w-0 flex-col">
            <p className="truncate type-label text-fg">{profileIdentityLine(name, handle)}</p>
            <p className="type-supporting text-muted">{PROFILE_IDENTITY_NOTE}</p>
          </div>
        </div>
        <TextArea
          ref={introRef}
          label="About you"
          description="A line on what you make and who it’s for. Not your Instagram bio."
          value={draft.intro}
          maxLength={PITCHKIT_INTRO_HARD_LIMIT}
          status={pitchKitIntroStatus(draft.intro)}
          rows={4}
          onChange={set("intro")}
        />
        <Input
          ref={topicsRef}
          label="Topics"
          description={`Up to ${PITCHKIT_TOPICS_MAX}, separated by commas.`}
          value={draft.topics}
          status={checked && topicError ? "error" : undefined}
          message={checked ? (topicError ?? undefined) : undefined}
          onChange={set("topics")}
        />
        <LocationFields value={location} onChange={setLocation} oldText={details.place ? null : details.city} />
        <Input
          ref={emailRef}
          label="Contact email"
          description="Brands email you here. Shown on your kit and pitch links. Leave empty to hide it."
          type="email"
          autoComplete="email"
          maxLength={PITCHKIT_CONTACT_EMAIL_MAX}
          value={draft.contact_email}
          status={checked && emailError ? "error" : undefined}
          message={checked ? (emailError ?? undefined) : undefined}
          onChange={set("contact_email")}
        />
        <Input
          label="Reply note"
          description="Shown under your contact email."
          maxLength={PITCHKIT_REPLY_NOTE_MAX}
          value={draft.reply_note}
          onChange={set("reply_note")}
        />
        {/* Room for Location's list above a phone keyboard; sized only while Location has focus. */}
        <div aria-hidden className="-mt-5 shrink-0" style={{ height: 0 }} {...{ [LOCATION_SPACER_ATTR]: "" }} />
      </div>
    </BarDialog>
  );
}

/** Rates: the Rates editor as built, in the bar dialog (it saves with its own button, so only the X). */
export function RatesDialog({
  open,
  onClose,
  rateCard,
  posts,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  rateCard: RateCard | null;
  posts: readonly Media[];
  onSaved: (card: RateCard) => void;
}) {
  return (
    <RatesEditor
      // Remount on open so a discarded draft never comes back.
      key={open ? "open" : "closed"}
      card={rateCard}
      posts={posts}
      onSaved={(card) => {
        onSaved(card);
        onClose();
      }}
    >
      {({ body, save, dirty }) => (
        <BarDialog open={open} onClose={onClose} title={KIT_EDIT_RATES} dirty={dirty} size="lg" action={save}>
          {body}
        </BarDialog>
      )}
    </RatesEditor>
  );
}

/** Past brands: the past brands editor as built (saves on each change), in the bar dialog. */
export function PastBrandsDialog({
  open,
  onClose,
  brands,
  onBrandsChange,
}: {
  open: boolean;
  onClose: () => void;
  brands: PastBrand[];
  onBrandsChange: (brands: PastBrand[]) => void;
}) {
  return (
    <BarDialog open={open} onClose={onClose} title={KIT_EDIT_BRANDS} dirty={false}>
      <OwnerPastBrands showTitle={false} brands={brands} onBrandsChange={onBrandsChange} />
    </BarDialog>
  );
}
