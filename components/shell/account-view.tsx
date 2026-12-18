"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { zonedMonthDay } from "@/lib/date-format";
import { useOwnerZone } from "@/components/use-owner-zone";
import { DeleteAccountControl } from "@/components/delete-account-control";
import { DisconnectInstagramDialog } from "@/components/disconnect-instagram-dialog";
import { RefusalNotice } from "@/components/refusal-notice";
import { ChangeEmailDialog } from "@/components/shell/change-email-dialog";
import { copyKitUrl } from "@/components/shell/share-kit";
import type { ShellKit } from "@/components/shell/shell-kit";
import { Button, Notice } from "@/components/wmds";
import {
  ACCOUNT_DEVICE,
  ACCOUNT_EMAIL,
  ACCOUNT_EMAIL_BODY,
  ACCOUNT_INSTAGRAM,
  ACCOUNT_INSTAGRAM_BODY,
  ACCOUNT_KIT_ADDRESS,
  ACCOUNT_KIT_ADDRESS_BODY,
  ACCOUNT_PLAN,
  ACCOUNT_PLAN_BODY,
  ACCOUNT_PLAN_FREE,
  ACCOUNT_PLAN_PRO,
  ACCOUNT_TITLE,
  CHANGE_EMAIL_ACTION,
  DISCONNECT_INSTAGRAM_TRIGGER,
  RECONNECT_ACTION,
  SHELL_COPY_LINK,
  SIGN_OUT_ACTION,
  accountInstagramLine,
  type RefusalNoticeCopy,
} from "@/lib/copy";

function Row({ label, value, body, action }: { label: string; value?: ReactNode; body?: string; action?: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-2 border-b border-border py-5 md:grid-cols-[160px_minmax(0,1fr)_auto] md:items-center">
      <h2 className="type-supporting text-muted">{label}</h2>
      <div className="flex min-w-0 flex-col gap-0.5">
        {value ? <p className="type-label text-fg [overflow-wrap:anywhere]">{value}</p> : null}
        {body ? <p className="type-supporting text-muted">{body}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

/**
 * Account (rail → Account; phones: kit menu → Account). Same controls as the old Account settings
 * dialog: Reconnect, Disconnect Instagram… (its confirm), Sign out, Delete account (its confirm and
 * full erase), and Change email (its dialog; only when `canChangeEmail`). The plan is shown, never sold here.
 */
export function AccountView({
  kit,
  email,
  connectedAt,
  plan,
  refusal,
  cancelledNote = null,
  canChangeEmail = false,
}: {
  kit: ShellKit;
  email: string | null;
  /** Email account with Change email available (service key set, not the QA account). */
  canChangeEmail?: boolean;
  connectedAt: string | null;
  plan: string | null;
  refusal: RefusalNoticeCopy | null;
  /** Reconnect cancelled on Instagram (`?error=oauth_cancelled`): a neutral note, not an error. */
  cancelledNote?: string | null;
}) {
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [shownEmail, setShownEmail] = useState(email);
  const [deleteRequest, setDeleteRequest] = useState(0);
  const refusalRef = useRef<HTMLDivElement>(null);
  const signOut = useRef<HTMLFormElement>(null);
  const [shownRefusal] = useState(refusal);
  const [shownCancelled] = useState(refusal ? null : cancelledNote);

  // `/settings?error=oauth_account_connected`: announce and focus the refusal once, then drop the query.
  useEffect(() => {
    if (!shownRefusal && !shownCancelled) return;
    refusalRef.current?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.searchParams.delete("handle");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [shownRefusal, shownCancelled]);

  const zone = useOwnerZone();
  const connected = connectedAt
    ? zonedMonthDay(connectedAt, zone)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="type-display-3 font-normal text-fg [--font-display-weight:400]">{ACCOUNT_TITLE}</h1>
      {shownRefusal ? <RefusalNotice ref={refusalRef} copy={shownRefusal} /> : null}
      {shownCancelled ? (
        <Notice tone="info" live="status" className="max-w-3xl">
          {shownCancelled}
        </Notice>
      ) : null}
      <div className="flex max-w-3xl flex-col border-t border-border">
        {shownEmail ? (
          <Row
            label={ACCOUNT_EMAIL}
            value={shownEmail}
            body={ACCOUNT_EMAIL_BODY}
            action={
              canChangeEmail ? (
                <Button
                  role="outline"
                  size="lg"
                  onClick={(event) => {
                    // WebKit doesn't focus a clicked button; the dialog returns focus to whatever had it.
                    event.currentTarget.focus();
                    setChangeOpen(true);
                  }}
                >
                  {CHANGE_EMAIL_ACTION}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <Row
          label={ACCOUNT_INSTAGRAM}
          value={accountInstagramLine(kit.handle, connected)}
          body={ACCOUNT_INSTAGRAM_BODY}
          action={
            <>
              <form action="/auth/instagram" method="post">
                <Button type="submit" role="outline" size="lg">
                  {RECONNECT_ACTION}
                </Button>
              </form>
              <Button
                role="ghost"
                size="lg"
                data-disconnect-trigger=""
                onClick={(event) => {
                  // WebKit doesn't focus a clicked button, so the AlertDialog had nothing to return focus
                  // to on Keep connected (it fell to main). Same fix as Delete account and Change email.
                  event.currentTarget.focus();
                  setDisconnectOpen(true);
                }}
              >
                {DISCONNECT_INSTAGRAM_TRIGGER}
              </Button>
            </>
          }
        />
        <Row label={ACCOUNT_PLAN} value={plan === "paid" ? ACCOUNT_PLAN_PRO : ACCOUNT_PLAN_FREE} body={ACCOUNT_PLAN_BODY} />
        <Row
          label={ACCOUNT_KIT_ADDRESS}
          value={kit.kitHost}
          body={ACCOUNT_KIT_ADDRESS_BODY}
          action={
            <Button role="outline" size="lg" onClick={() => void copyKitUrl(kit.kitUrl)}>
              {SHELL_COPY_LINK}
            </Button>
          }
        />
        <Row
          label={ACCOUNT_DEVICE}
          action={
            <Button role="outline" size="lg" onClick={() => signOut.current?.requestSubmit()}>
              {SIGN_OUT_ACTION}
            </Button>
          }
        />
        <form ref={signOut} action="/auth/sign-out" method="post" hidden />
      </div>
      <div className="max-w-3xl">
        <DeleteAccountControl confirmWord={`@${kit.handle}`} openRequest={deleteRequest} />
      </div>
      {canChangeEmail && shownEmail ? (
        <ChangeEmailDialog
          open={changeOpen}
          onClose={() => setChangeOpen(false)}
          currentEmail={shownEmail}
          onChanged={setShownEmail}
        />
      ) : null}
      <DisconnectInstagramDialog
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        handle={kit.handle}
        onDeleteInstead={() => setDeleteRequest((n) => n + 1)}
      />
    </div>
  );
}
