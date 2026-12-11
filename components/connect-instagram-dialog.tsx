"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ConnectButton } from "@/components/connect-button";
import { AlertDialog, Dialog, Notice, TextLink } from "@/components/wmds";
import {
  CONNECT_INSTAGRAM_PROMPT,
  CONNECT_INSTAGRAM_TITLE,
  DELETE_ACCOUNT_ACTION,
  DELETE_ACCOUNT_CANCEL,
  DELETE_ACCOUNT_TITLE,
  DELETE_ACCOUNT_TRIGGER,
  DISCLOSURE_V2,
  EMAIL_ACCOUNT_DELETE_LINE,
  PROFESSIONAL_NOTE,
  SIGN_OUT_ACTION,
} from "@/lib/copy";

/** Text-style action in the account row (Sign out, Delete account…): 44px hit area. */
const ACCOUNT_ACTION_CLASS =
  "inline-flex min-h-11 cursor-pointer items-center type-supporting decoration-current! hover:decoration-2!";

/**
 * Dialog title at heading size (mock ~20px: `type-heading-2`). WMDS `Dialog.Content` / `AlertDialog` have no
 * `titleClassName`, so the size rides on a span inside their title `<h2>` (WMDS gap).
 */
const TITLE_CLASS = "type-heading-2 text-fg";

/** Mock panel width (~440px): between WMDS `sm` (384px) and `md` (512px). Layout-only. */
const PANEL_WIDTH_CLASS = "max-w-[440px]!";

/**
 * Connect step for a creator signed in by email with no Instagram yet, over `OwnerAdminSkeleton`.
 * WMDS Dialog that can't be dismissed (no close, Escape and scrim do nothing: there's nothing usable
 * behind it). Delete account… swaps it for a WMDS AlertDialog (one dialog at a time); Cancel comes
 * back with focus on Delete account…. Same posts as the old card: `/auth/instagram`, sign out,
 * `/auth/disconnect` with `confirm=delete`.
 */
const noopSubscribe = () => () => {};

export function ConnectInstagramDialog({
  email,
  failCopy,
  paths,
}: {
  email: string | null;
  failCopy: string | null;
  /** `AUTH_CONNECT_PATH` / `AUTH_SIGNOUT_PATH` / `AUTH_DISCONNECT_PATH` from the server page (lib/session is server-only). */
  paths: { connect: string; signOut: string; disconnect: string };
}) {
  // WMDS Dialog portals render nothing on the server, so mount the dialogs after hydration
  // (as the Account settings Dialog does); the first paint is the skeleton alone.
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [deleting, setDeleting] = useState(false);
  const [pending, setPending] = useState(false);
  const [focusDelete, setFocusDelete] = useState(false);
  const continueRef = useRef<HTMLDivElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const deleteFormRef = useRef<HTMLFormElement>(null);

  // Back/forward cache restores the page with the spinner still on.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // Initial focus on Continue (WMDS would pick the scroll body first when a short phone makes it
  // scroll); after Cancel in the delete AlertDialog, back on Delete account…. Runs after the WMDS
  // overlay effect, whose deferred focus then leaves this choice alone.
  useEffect(() => {
    if (!hydrated || deleting) return;
    if (focusDelete) {
      deleteRef.current?.focus();
      setFocusDelete(false);
      return;
    }
    continueRef.current?.querySelector<HTMLButtonElement>("button[type=submit]")?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, deleting]);

  if (!hydrated) return null;

  return (
    <>
      <Dialog open={!deleting} onOpenChange={() => {}} dismissOnBackdrop={false} dismissOnEscape={false}>
        <Dialog.Content
          size="sm"
          className={PANEL_WIDTH_CLASS}
          showClose={false}
          title={<span className={TITLE_CLASS}>{CONNECT_INSTAGRAM_TITLE}</span>}
          description={<span className="mt-1.5 block type-body text-fg">{CONNECT_INSTAGRAM_PROMPT}</span>}
        >
          <div className="flex flex-col gap-4" data-connect-dialog="">
            <p className="text-muted">{DISCLOSURE_V2}</p>
            {failCopy ? (
              <Notice tone="error" live="alert">
                {failCopy}
              </Notice>
            ) : (
              <p className="text-muted">{PROFESSIONAL_NOTE}</p>
            )}
            <form action={paths.connect} method="post" onSubmit={() => setPending(true)}>
              <div ref={continueRef}>
                <ConnectButton pending={pending} size="lg" className="w-full" />
              </div>
            </form>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border pt-2">
              {email ? (
                <p className="type-supporting min-w-0 text-muted">
                  Signed in as <span className="break-all">{email}</span>
                </p>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-4">
                <form action={paths.signOut} method="post">
                  <TextLink render={<button type="submit" />} className={ACCOUNT_ACTION_CLASS}>
                    {SIGN_OUT_ACTION}
                  </TextLink>
                </form>
                <TextLink
                  render={<button ref={deleteRef} type="button" onClick={() => setDeleting(true)} />}
                  className={`${ACCOUNT_ACTION_CLASS} text-error!`}
                >
                  {DELETE_ACCOUNT_TRIGGER}
                </TextLink>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog>

      <AlertDialog
        open={deleting}
        onOpenChange={(open) => {
          if (!open) {
            setFocusDelete(true);
            setDeleting(false);
          }
        }}
        title={<span className={TITLE_CLASS}>{DELETE_ACCOUNT_TITLE}</span>}
        description={
          <span className="flex flex-col gap-2">
            <span>{EMAIL_ACCOUNT_DELETE_LINE}</span>
            <span>This can’t be undone.</span>
          </span>
        }
        cancelLabel={DELETE_ACCOUNT_CANCEL}
        confirmLabel={DELETE_ACCOUNT_ACTION}
        confirmRole="destructive"
        onConfirm={() => deleteFormRef.current?.requestSubmit()}
      />
      <form ref={deleteFormRef} action={paths.disconnect} method="post" hidden>
        {/* Set only by this confirm step; the route refuses deletes without it. */}
        <input type="hidden" name="confirm" value="delete" />
      </form>
    </>
  );
}
