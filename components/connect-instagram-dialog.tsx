"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ConnectBenefitCarousel } from "@/components/connect-benefit-carousel";
import { RefusalNotice } from "@/components/refusal-notice";
import { Button, ConnectionList, Dialog, Notice, Sheet, TextLink } from "@/components/wmds";
import {
  CONNECT_ACTION,
  CONNECT_CANCELLED_NOTE,
  CONNECT_DIALOG_SUBTITLE,
  CONNECT_DIALOG_TITLE,
  CONNECT_INSTAGRAM_PENDING,
  CONNECT_PLATFORM_INSTAGRAM,
  CONNECT_PLATFORMS_LABEL,
  DELETE_YOUR_DATA_LINK,
  DISCONNECTED_NOTICE_BODY,
  DISCONNECTED_NOTICE_TITLE,
  RECONNECT_DIALOG_TITLE,
  reconnectDialogSubtitle,
  DISCLOSURE_V2,
  LEGAL_LINKS_LABEL,
  PROFESSIONAL_NOTE,
  SIGN_OUT_ACTION,
  SIGNED_IN_AS,
  SUPPORT_EMAIL,
  type ConnectRefusalCopy,
} from "@/lib/copy";

/** Desktop gets the centred WMDS Dialog; phones (under WMDS `sm`) the WMDS bottom Sheet. */
const DESKTOP_QUERY = "(min-width: 40rem)";

/**
 * Desktop panel: 600px, radius 20 (the links pill is WMDS Dialog.Outside, below the panel).
 * Horizontal insets (32px / 20px) live on our own rows so the
 * carousel can run to the panel's right edge; the WMDS header and body insets are zeroed. Layout-only.
 */
const DIALOG_PANEL_CLASS = [
  "relative gap-0! overflow-visible p-0! max-w-[600px]! rounded-[20px]! max-h-[calc(100dvh-144px)]!",
  "[&>[role=presentation]]:px-8 [&>[role=presentation]]:pb-0 [&>[role=presentation]]:pt-7",
  "[&>div:last-child]:px-0 [&>div:last-child]:pb-0",
].join(" ");

/**
 * Phone sheet: 20px insets (the WMDS sheet panel adds 16px on top), no hairline under the header.
 * The links pill is WMDS Sheet.Outside (12px above the panel; the sheet shrinks to keep it in view).
 * The body is the last child and scrolls. Layout-only.
 */
const SHEET_CONTENT_CLASS = [
  "gap-0! pb-0!",
  "[&>div:first-child]:px-0 [&>div:first-child]:pt-2 [&_hr[aria-hidden]]:hidden",
  "[&>div:first-child>[role=presentation]]:px-5 [&>div:first-child>[role=presentation]]:pb-0",
  "[&>div:last-child]:px-0 [&>div:last-child]:pb-0",
].join(" ");

/** Dialog title: 26px (phone 22px) semibold, -0.01em. Rides on a span inside the WMDS `<h2>` (no `titleClassName`). */
const TITLE_CLASS = "block text-[22px] font-semibold leading-[1.2] tracking-[-0.01em] text-fg sm:text-[26px]";
/** Dialog description: 15px (phone 14px), muted. */
const SUBTITLE_CLASS = "mt-1 block text-sm leading-[1.45] font-normal text-muted sm:mt-1.5 sm:text-[15px] sm:leading-normal";

/**
 * Instagram row: the note / error line is 13px; an error runs the full width of the box under the row
 * on desktop (WMDS keeps it in the name column), so the icon and button no longer span two rows.
 */
const CONNECTION_ITEM_CLASS = [
  "[&>p]:text-[13px] [&>p]:leading-[1.45]",
  "md:[&>p[role=alert]]:col-span-3 md:[&>p[role=alert]]:col-start-1",
  "md:has-[>p[role=alert]]:[&>div:first-child>span:first-child]:row-span-1",
  "md:has-[>p[role=alert]]:[&>div:last-child]:row-span-1",
  "md:has-[>p[role=alert]]:[&>div:first-child>div]:self-center",
].join(" ");

/** Rows under the carousel share the panel inset. */
const INSET_CLASS = "px-5 sm:px-8";

/** Text-style action in the account row (Sign out): 44px hit area. */
const ACCOUNT_ACTION_CLASS =
  "inline-flex min-h-11 shrink-0 cursor-pointer items-center text-[13.5px] font-medium decoration-current! hover:decoration-2!";

/** Instagram glyph (brand mark; Lucide ships no brand icons). */
export function InstagramGlyph() {
  return (
    <svg viewBox="0 0 448 512" fill="currentColor" aria-hidden="true">
      <path d="M224.1 141c-63.6 0-114.9 51.3-114.9 114.9s51.3 114.9 114.9 114.9S339 319.5 339 255.9 287.7 141 224.1 141zm0 189.6c-41.1 0-74.7-33.5-74.7-74.7s33.5-74.7 74.7-74.7 74.7 33.5 74.7 74.7-33.6 74.7-74.7 74.7zm146.4-194.3c0 14.9-12 26.8-26.8 26.8-14.9 0-26.8-12-26.8-26.8s12-26.8 26.8-26.8 26.8 12 26.8 26.8zm76.1 27.2c-1.7-35.9-9.9-67.7-36.2-93.9-26.2-26.2-58-34.4-93.9-36.2-37-2.1-147.9-2.1-184.9 0-35.8 1.7-67.6 9.9-93.9 36.1s-34.4 58-36.2 93.9c-2.1 37-2.1 147.9 0 184.9 1.7 35.9 9.9 67.7 36.2 93.9s58 34.4 93.9 36.2c37 2.1 147.9 2.1 184.9 0 35.9-1.7 67.7-9.9 93.9-36.2 26.2-26.2 34.4-58 36.2-93.9 2.1-37 2.1-147.8 0-184.8zM398.8 388c-7.8 19.6-22.9 34.7-42.6 42.6-29.5 11.7-99.5 9-132.1 9s-102.7 2.6-132.1-9c-19.6-7.8-34.7-22.9-42.6-42.6-11.7-29.5-9-99.5-9-132.1s-2.6-102.7 9-132.1c7.8-19.6 22.9-34.7 42.6-42.6 29.5-11.7 99.5-9 132.1-9s102.7-2.6 132.1 9c19.6 7.8 34.7 22.9 42.6 42.6 11.7 29.5 9 99.5 9 132.1s2.7 102.7-9 132.1z" />
    </svg>
  );
}

const noopSubscribe = () => () => {};

function useDesktop(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(DESKTOP_QUERY);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

/**
 * Connect step for a creator signed in by email with no Instagram yet, over `OwnerAdminSkeleton`
 * (Product Designer's restyle, Wonder "02b Connect Instagram dialog"). A WMDS Dialog (desktop) or
 * bottom Sheet (phone) that can't be dismissed: no close; Escape and scrim do nothing, as there's
 * nothing usable behind it. Top to bottom: title, subtitle, benefit carousel, the platform list (one
 * Instagram row whose Connect posts `/auth/instagram`), the disclosure and the account row (Sign out
 * only). Delete moved out of the dialog to `/delete`, linked from the pill outside the panel.
 * Initial focus is on Connect.
 *
 * Returning variant (after Disconnect Instagram, `returningHandle` set): "Connect Instagram to bring
 * your kit back" + the saved-history subtitle. Right after the disconnect (`justDisconnected`, the
 * `?disconnected=1` flag) a success Notice replaces the carousel, takes initial focus, and the flag is
 * dropped from the URL so a reload shows the carousel again.
 *
 * Cancelled on Instagram's permission page (`cancelled`, `?error=oauth_cancelled`, either variant): a
 * neutral info Notice (`role="status"`) takes the carousel's slot so Connect stays in view; focus stays
 * on Connect. It wins over the disconnected Notice (one Notice at a time: the cancel is the newer
 * event). `error` is dropped from the URL once shown, so the next attempt (or a reload) starts clean.
 */
export function ConnectInstagramDialog({
  email,
  failCopy,
  refusal = null,
  paths,
  returningHandle = null,
  justDisconnected = false,
  cancelled = false,
}: {
  email: string | null;
  failCopy: string | null;
  /**
   * A refused connect (`oauth_account_taken` / `oauth_account_connected`): the error names the refused
   * @handle and the reason, the button says what to do instead ("Try another account"), and initial
   * focus lands on the error rather than on the button.
   */
  refusal?: ConnectRefusalCopy | null;
  /** Handle of the disconnected kit; null for a first connect. */
  returningHandle?: string | null;
  /** First render after Disconnect Instagram. */
  justDisconnected?: boolean;
  /** Back from a cancel on Instagram's permission page (`?error=oauth_cancelled`). */
  cancelled?: boolean;
  /** `AUTH_CONNECT_PATH` / `AUTH_SIGNOUT_PATH` from the server page (lib/session is server-only). */
  paths: { connect: string; signOut: string };
}) {
  // WMDS overlay portals render nothing on the server, so mount after hydration (as the Account
  // settings Dialog does); the first paint is the skeleton alone.
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const desktop = useDesktop();
  const [pending, setPending] = useState(false);
  const connectRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const refusalRef = useRef<HTMLDivElement>(null);
  // Snapshot the flag: the URL is cleaned below, the Notice stays for this visit.
  const [showCancelled, setShowCancelled] = useState(cancelled);
  const [showDisconnected] = useState(justDisconnected && !cancelled);

  useEffect(() => {
    if (!cancelled) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("error") !== "oauth_cancelled") return;
    url.searchParams.delete("error");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [cancelled]);

  useEffect(() => {
    if (!justDisconnected) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("disconnected")) return;
    url.searchParams.delete("disconnected");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [justDisconnected]);

  // Back/forward cache restores the page with Connect still pending.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setPending(false);
      // Back from Instagram without finishing: that was the next attempt, so the old note goes.
      setShowCancelled(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // Initial focus on Connect, not the carousel or the scroll body WMDS would pick first. Two frames,
  // so it lands after the WMDS overlay's own deferred initial focus (one frame).
  useEffect(() => {
    if (!hydrated) return;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        if (showDisconnected && noticeRef.current) {
          noticeRef.current.focus();
          return;
        }
        if (refusalRef.current) {
          refusalRef.current.focus();
          return;
        }
        connectRef.current?.querySelector<HTMLButtonElement>("button[type=submit]")?.focus();
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [hydrated, desktop, showDisconnected, refusal]);

  if (!hydrated) return null;

  const title = <span className={TITLE_CLASS}>{returningHandle ? RECONNECT_DIALOG_TITLE : CONNECT_DIALOG_TITLE}</span>;
  const description = (
    <span className={SUBTITLE_CLASS}>
      {returningHandle ? reconnectDialogSubtitle(returningHandle) : CONNECT_DIALOG_SUBTITLE}
    </span>
  );
  const body: ReactNode = (
    <div className="flex flex-col pt-3 sm:pt-5" data-connect-dialog="">
      {showCancelled ? (
        // Cancelled on Instagram: not an error. A neutral note in the carousel's slot; focus stays on Connect.
        <div className={`${INSET_CLASS} pt-1`} data-cancelled-notice="">
          <Notice tone="info" live="status">
            {CONNECT_CANCELLED_NOTE}
          </Notice>
        </div>
      ) : showDisconnected ? (
        <div className={`${INSET_CLASS} pt-1`}>
          <div
            ref={noticeRef}
            tabIndex={-1}
            aria-label={DISCONNECTED_NOTICE_TITLE}
            className="rounded-[var(--radius-card-shell)] outline-none"
          >
            <Notice tone="success" title={DISCONNECTED_NOTICE_TITLE} live="status">
              {DISCONNECTED_NOTICE_BODY}
            </Notice>
          </div>
        </div>
      ) : refusal ? (
        // Refused connect: the error Notice takes the carousel's slot, at the top, focused.
        <div className={`${INSET_CLASS} pt-1`}>
          <RefusalNotice ref={refusalRef} copy={refusal} />
        </div>
      ) : (
        <ConnectBenefitCarousel desktop={desktop} />
      )}

      <div className={`${INSET_CLASS} mt-2 sm:mt-5`}>
        <ConnectionList aria-label={CONNECT_PLATFORMS_LABEL}>
          <ConnectionList.Item
            icon={<InstagramGlyph />}
            name={CONNECT_PLATFORM_INSTAGRAM}
            description={PROFESSIONAL_NOTE}
            // A refusal is the Notice above; the row keeps its normal look. Other errors replace the note.
            status={failCopy && !refusal ? "error" : pending ? "pending" : "idle"}
            error={refusal ? null : failCopy}
            className={CONNECTION_ITEM_CLASS}
            action={({ "aria-describedby": describedBy }) => (
              <form action={paths.connect} method="post" onSubmit={() => setPending(true)}>
                <div ref={connectRef}>
                  {/* Plain Button, not the status morph: the morph reserves the pending label's width. */}
                  <Button
                    type="submit"
                    size="md"
                    className="min-h-11 px-5 text-[15px]"
                    aria-describedby={describedBy}
                    aria-busy={pending || undefined}
                    disabled={pending}
                  >
                    {pending ? (
                      CONNECT_INSTAGRAM_PENDING
                    ) : refusal ? (
                      refusal.action
                    ) : (
                      <>
                        {CONNECT_ACTION}
                        <span className="sr-only"> {CONNECT_PLATFORM_INSTAGRAM}</span>
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
          />
        </ConnectionList>
      </div>

      <p className={`${INSET_CLASS} pt-3 text-[12.5px] leading-[1.55] text-muted sm:pt-4 sm:text-[13px]`}>{DISCLOSURE_V2}</p>

      <div className={INSET_CLASS}>
        <div className="mt-3 flex items-center justify-between gap-4 border-t border-border pb-1 sm:mt-5 sm:py-1.5">
          {email ? (
            <p className="min-w-0 break-all text-[13px] text-muted sm:text-[13.5px]">
              {SIGNED_IN_AS} {email}
            </p>
          ) : (
            <span />
          )}
          <form action={paths.signOut} method="post">
            <TextLink render={<button type="submit" />} className={ACCOUNT_ACTION_CLASS}>
              {SIGN_OUT_ACTION}
            </TextLink>
          </form>
        </div>
      </div>
    </div>
  );


  if (!desktop) {
    return (
      <Sheet open onOpenChange={() => {}} dismissOnBackdrop={false} dismissOnEscape={false}>
        <Sheet.Content
          side="bottom"
          size="lg"
          showClose={false}
          className={SHEET_CONTENT_CLASS}
          title={title}
          description={description}
        >
          {body}
        </Sheet.Content>
        <Sheet.Outside as="nav" aria-label={LEGAL_LINKS_LABEL}>
          <TextLink href="/privacy">Privacy</TextLink>
          <TextLink href={`mailto:${SUPPORT_EMAIL}`}>Support</TextLink>
          <TextLink href="/delete">{DELETE_YOUR_DATA_LINK}</TextLink>
        </Sheet.Outside>
      </Sheet>
    );
  }

  return (
    <Dialog open onOpenChange={() => {}} dismissOnBackdrop={false} dismissOnEscape={false}>
      <Dialog.Content
        size="md"
        className={DIALOG_PANEL_CLASS}
        showClose={false}
        title={title}
        description={description}
      >
        {body}
      </Dialog.Content>
      <Dialog.Outside as="nav" aria-label={LEGAL_LINKS_LABEL}>
        <TextLink href="/privacy">Privacy</TextLink>
        <TextLink href={`mailto:${SUPPORT_EMAIL}`}>Support</TextLink>
        <TextLink href="/delete">{DELETE_YOUR_DATA_LINK}</TextLink>
      </Dialog.Outside>
    </Dialog>
  );
}
