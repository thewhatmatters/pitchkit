"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, RefreshCwOff, Unlink } from "lucide-react";
import { AlertDialog, Notice, TextLink } from "@/components/wmds";
import {
  DISCONNECT_ACTION,
  DISCONNECT_DELETE_INSTEAD_LINK,
  DISCONNECT_DELETE_INSTEAD_PREFIX,
  DISCONNECT_ERROR,
  DISCONNECT_INSTAGRAM_TITLE,
  DISCONNECT_KEEP,
  DISCONNECT_META_NOTE,
  DISCONNECT_PENDING,
  disconnectConsequences,
  disconnectInstagramDescription,
} from "@/lib/copy";

/** Same path as `AUTH_INSTAGRAM_DISCONNECT_PATH` (lib/session is server-only). */
export const DISCONNECT_INSTAGRAM_ENDPOINT = "/auth/instagram/disconnect";

const ICONS = [Unlink, RefreshCwOff, Archive];

/**
 * Layout-only. 44px actions everywhere (WMDS AlertDialog hard-codes `size="sm"`, 36px), and on phones
 * stacked full-width actions, destructive on top (Product Designer's phone artboard).
 * TODO(wmds): replace with an AlertDialog action size prop and a phone placement (sheet + stacked footer).
 */
const FOOTER_LAYOUT_CLASS =
  "[&_footer>button]:min-h-11 [&_footer>button]:px-5 max-sm:[&_footer]:flex-col-reverse max-sm:[&_footer]:items-stretch max-sm:[&_footer>button]:w-full";

/**
 * Disconnect Instagram confirm (Product Designer, Wonder "08 Account and delete": Disconnect Confirm
 * Desktop / Phone). WMDS AlertDialog, Keep connected focused first (WMDS default), destructive
 * Disconnect Instagram. Three consequence rows (32px icon tile + title + one line; phones show titles
 * only), the Meta note (we can't revoke the permission through the API), and a Delete account link.
 * Pending: the confirm button loads with "Disconnecting…"; Escape and the scrim do nothing. Error:
 * stays open with an error Notice above the buttons, focused. Success: full navigation to the Connect
 * screen (`/signin?disconnected=1`).
 * WMDS gap: AlertDialog has no phone bottom-sheet placement or stacked footer, so phones get the
 * centred dialog.
 */
export function DisconnectInstagramDialog({
  open,
  onOpenChange,
  handle,
  onDeleteInstead,
  navigate = (url: string) => window.location.assign(url),
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  handle: string;
  /** Close this confirm and open the Delete account flow. */
  onDeleteInstead?: () => void;
  /** Full navigation after success (tests pass a spy; jsdom can't stub `location`). */
  navigate?: (url: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (failed) errorRef.current?.focus();
  }, [failed]);

  function setOpen(next: boolean) {
    if (pending) return;
    if (!next) setFailed(false);
    onOpenChange(next);
  }

  async function confirm() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(DISCONNECT_INSTAGRAM_ENDPOINT, {
        method: "POST",
        headers: { accept: "application/json" },
        credentials: "same-origin",
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; location?: string } | null;
      if (response.ok && body?.ok && typeof body.location === "string") {
        navigate(body.location);
        return;
      }
    } catch {
      // Network error: same as a refused disconnect.
    }
    setPending(false);
    setFailed(true);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={setOpen}
      title={DISCONNECT_INSTAGRAM_TITLE}
      description={disconnectInstagramDescription(handle)}
      cancelLabel={DISCONNECT_KEEP}
      confirmLabel={pending ? DISCONNECT_PENDING : DISCONNECT_ACTION}
      confirmRole="destructive"
      confirmStatus={pending ? "loading" : undefined}
      dismissOnEscape={!pending}
      className={FOOTER_LAYOUT_CLASS}
      onConfirm={() => void confirm()}
    >
      <div className="flex flex-col gap-4" data-disconnect-confirm="">
        <ul className="flex flex-col gap-3 sm:gap-4">
          {disconnectConsequences(handle).map((row, i) => {
            const Icon = ICONS[i]!;
            return (
              <li key={row.title} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted-surface text-fg [&>svg]:size-4"
                >
                  <Icon />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 pt-1 sm:pt-0">
                  <span className="text-sm font-medium leading-snug text-fg sm:text-[15px]">{row.title}</span>
                  <span className="hidden text-sm leading-normal text-muted sm:block">{row.body}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <Notice tone="info">{DISCONNECT_META_NOTE}</Notice>
        {onDeleteInstead ? (
          <p className="text-[13.5px] text-muted">
            {DISCONNECT_DELETE_INSTEAD_PREFIX}
            <TextLink
              render={<button type="button" />}
              className="cursor-pointer"
              onClick={() => {
                if (pending) return;
                setFailed(false);
                onOpenChange(false);
                onDeleteInstead();
              }}
            >
              {DISCONNECT_DELETE_INSTEAD_LINK}
            </TextLink>
            .
          </p>
        ) : null}
        {failed ? (
          <div ref={errorRef} tabIndex={-1} className="rounded-[var(--radius-card-shell)] focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
            <Notice tone="error" live="alert">
              {DISCONNECT_ERROR}
            </Notice>
          </div>
        ) : null}
      </div>
    </AlertDialog>
  );
}
