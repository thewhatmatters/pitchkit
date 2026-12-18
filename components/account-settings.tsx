"use client";

import { useEffect, useId, useRef, useState } from "react";
import { DeleteAccountControl } from "@/components/delete-account-control";
import { DisconnectInstagramDialog } from "@/components/disconnect-instagram-dialog";
import { RefusalNotice } from "@/components/refusal-notice";
import { CreatorIdentityStrip } from "@/components/creator-identity-strip";
import { SupportFooter } from "@/components/support-footer";
import {
  PATTERN_ACCOUNT_MENU_CLASS,
  PATTERN_ACCOUNT_MENU_HEADER_CLASS,
  PATTERN_ACCOUNT_MENU_PANEL_CLASS,
  PATTERN_ACCOUNT_MENU_SEPARATOR_CLASS,
  PATTERN_ACCOUNT_MENU_TRIGGER_CLASS,
  PATTERN_BRAND_CLASS,
  PATTERN_CONNECTION_META_CLASS,
  PATTERN_PAGE_CLASS,
  PATTERN_SETTINGS_BODY_CLASS,
  PATTERN_SETTINGS_CARD_CLASS,
  PATTERN_TOPBAR_BAND_CLASS,
  PATTERN_TOPBAR_CLASS,
  PATTERN_TOPBAR_END_CLASS,
  PATTERN_USER_SETTINGS_BODY_CLASS,
} from "@/components/pattern-tokens";
import { copyKitLink } from "@/components/share-kit-button";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dialog,
  Dropdown,
  Notice,
  cardTitleClasses,
} from "@/components/wmds";
import {
  ACCOUNT_MENU_LABEL,
  ACCOUNT_SETTINGS_ACTION,
  DISCONNECT_INSTAGRAM_TRIGGER,
  RECONNECT_ACTION,
  SIGN_OUT_ACTION,
  type RefusalNoticeCopy,
} from "@/lib/copy";
import { creatorIdentityFromUser } from "@/lib/creator-identity";
import { inventoryLastUpdated } from "@/lib/inventory";
import type { ClientUser, Media } from "@/lib/schema";

type AccountSettingsProps = {
  user: ClientUser;
  posts: Media[];
  /**
   * `/settings?error=oauth_account_connected`: a different Instagram was refused while this one is
   * connected. An error Notice at the top of the dialog, announced and focused.
   */
  refusal?: RefusalNoticeCopy | null;
  /**
   * `/settings?error=oauth_cancelled`: a Reconnect cancelled on Instagram's permission page. A neutral
   * info Notice in the same slot (`role="status"`), not focused, shown once.
   */
  cancelledNote?: string | null;
};

type AccountSettingsDialogProps = AccountSettingsProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens the Disconnect Instagram confirm (owned by `AccountMenu`). */
  onDisconnect: () => void;
  /** Bump to open the Delete account confirm (Disconnect's "Use Delete account"). */
  deleteRequest?: number;
};

type AccountMenuProps = AccountSettingsProps & {
  /** `/settings` lands on the Dialog instead of a blank chrome page. */
  defaultSettingsOpen?: boolean;
  /** Preview/demo-only deep link (`/insights?menu=open`). Server gates it; never true in production. */
  defaultMenuOpen?: boolean;
};

/**
 * Pattern — account settings (owner)
 * (`examples-pitchkit--account-settings-owner` at 9f06fb6).
 * Header Avatar opens a structured Dropdown. Dialog is Connected Instagram
 * plus Reconnect and Disconnect Instagram… (neutral: reversible). Sign out lives
 * on the menu (no confirm). Delete account lives only in the Danger zone at the
 * bottom of settings. Disconnect Instagram… is also on the menu, above Sign out;
 * both open the same confirm (`DisconnectInstagramDialog`).
 */

export function AccountMenu({
  user,
  posts,
  refusal = null,
  cancelledNote = null,
  defaultSettingsOpen = false,
  defaultMenuOpen = false,
}: AccountMenuProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [deleteRequest, setDeleteRequest] = useState(0);
  const signOutFormRef = useRef<HTMLFormElement>(null);
  const identity = creatorIdentityFromUser(user, {
    lastSyncedAt: inventoryLastUpdated(posts),
  });
  const avatarName = identity.displayName ?? identity.handle;

  useEffect(() => {
    if (defaultSettingsOpen) {
      setSettingsOpen(true);
    }
  }, [defaultSettingsOpen]);

  useEffect(() => {
    if (defaultMenuOpen) {
      setMenuOpen(true);
    }
  }, [defaultMenuOpen]);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current != null && !rootRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <>
      <div ref={rootRef} className={PATTERN_ACCOUNT_MENU_CLASS}>
        <Button
          type="button"
          role="ghost"
          size="sm"
          className={PATTERN_ACCOUNT_MENU_TRIGGER_CLASS}
          aria-label={ACCOUNT_MENU_LABEL}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Avatar name={avatarName} src={identity.profilePictureUrl} size="md" />
        </Button>
        {menuOpen ? (
          <Dropdown.Menu
            id={menuId}
            role="menu"
            aria-label={ACCOUNT_MENU_LABEL}
            className={PATTERN_ACCOUNT_MENU_PANEL_CLASS}
          >
            <li role="presentation">
              <p className={PATTERN_ACCOUNT_MENU_HEADER_CLASS}>{ACCOUNT_MENU_LABEL}</p>
            </li>
            <li role="presentation">
              <Dropdown.Item
                role="menuitem"
                truncate={false}
                onClick={() => {
                  closeMenu();
                  setSettingsOpen(true);
                }}
              >
                {ACCOUNT_SETTINGS_ACTION}
              </Dropdown.Item>
            </li>
            <li role="presentation">
              <Dropdown.Item
                role="menuitem"
                truncate={false}
                onClick={() => {
                  closeMenu();
                  void copyKitLink(identity.handle);
                }}
              >
                Share kit
              </Dropdown.Item>
            </li>
            <li role="presentation">
              <Dropdown.Item
                role="menuitem"
                truncate={false}
                onClick={() => {
                  closeMenu();
                  // The menu item unmounts; park focus on "My account" so the confirm returns it there.
                  rootRef.current?.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")?.focus();
                  setDisconnectOpen(true);
                }}
              >
                {DISCONNECT_INSTAGRAM_TRIGGER}
              </Dropdown.Item>
            </li>
            <li role="separator" className={PATTERN_ACCOUNT_MENU_SEPARATOR_CLASS} />
            <li role="presentation">
              <Dropdown.Item
                role="menuitem"
                truncate={false}
                onClick={() => {
                  closeMenu();
                  signOutFormRef.current?.requestSubmit();
                }}
              >
                {SIGN_OUT_ACTION}
              </Dropdown.Item>
            </li>
          </Dropdown.Menu>
        ) : null}
      </div>
      <AccountSettingsDialog
        user={user}
        posts={posts}
        refusal={refusal}
        cancelledNote={cancelledNote}
        open={settingsOpen}
        onOpenChange={(next) => {
          setSettingsOpen(next);
          // A later plain open must not reopen the delete confirm.
          if (!next) setDeleteRequest(0);
        }}
        // Settings stays open under the confirm, so Escape / Keep connected return focus to
        // "Disconnect Instagram…" (WMDS restores focus to the element focused at open).
        onDisconnect={() => setDisconnectOpen(true)}
        deleteRequest={deleteRequest}
      />
      <DisconnectInstagramDialog
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        handle={identity.handle}
        onDeleteInstead={() => {
          setSettingsOpen(true);
          setDeleteRequest((n) => n + 1);
        }}
      />
      <form ref={signOutFormRef} action="/auth/sign-out" method="post" hidden />
    </>
  );
}

export function AccountSettingsDialog({
  user,
  posts,
  refusal = null,
  cancelledNote = null,
  open,
  onOpenChange,
  onDisconnect,
  deleteRequest = 0,
}: AccountSettingsDialogProps) {
  const identity = creatorIdentityFromUser(user, {
    lastSyncedAt: inventoryLastUpdated(posts),
  });
  const refusalRef = useRef<HTMLDivElement>(null);
  // Shown once per visit: the query is dropped from the URL so a reload doesn't repeat it, and
  // closing the dialog clears it.
  const [shownRefusal, setShownRefusal] = useState(refusal);
  const [shownCancelled, setShownCancelled] = useState(cancelledNote);

  useEffect(() => {
    if (!refusal && !cancelledNote) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("error") && !url.searchParams.has("handle")) return;
    url.searchParams.delete("error");
    url.searchParams.delete("handle");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [refusal, cancelledNote]);

  // Focus the Notice after the WMDS Dialog's own deferred initial focus (one frame).
  useEffect(() => {
    if (!open || !shownRefusal) return;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => refusalRef.current?.focus());
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [open, shownRefusal]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setShownRefusal(null);
          setShownCancelled(null);
        }
        onOpenChange(next);
      }}
    >
      <Dialog.Content size="md" title="Account settings">
        <div className={PATTERN_USER_SETTINGS_BODY_CLASS}>
          {shownRefusal ? <RefusalNotice ref={refusalRef} copy={shownRefusal} /> : null}
          {shownCancelled && !shownRefusal ? (
            <div data-cancelled-notice="">
              <Notice tone="info" live="status">
                {shownCancelled}
              </Notice>
            </div>
          ) : null}
          <Card
            variant="outlined"
            shape="rounded"
            bodyTerminal
            className={PATTERN_SETTINGS_CARD_CLASS}
          >
            <Card.Header
              start={<h2 className={cardTitleClasses}>Connected Instagram</h2>}
              end={
                identity.connected ? (
                  <Badge variant="success" emphasis="muted" size="sm">
                    Connected
                  </Badge>
                ) : null
              }
            />
            <Card.Body>
              <div className={PATTERN_SETTINGS_BODY_CLASS}>
                <CreatorIdentityStrip
                  identity={identity}
                  nameAs="p"
                  showProfessionalChip
                />
                {identity.lastSyncedLabel != null ? (
                  <p className={PATTERN_CONNECTION_META_CLASS}>
                    Last synced {identity.lastSyncedLabel}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <form action="/auth/instagram" method="post">
                    <Button type="submit" role="outline" size="md" className="min-h-11">
                      {RECONNECT_ACTION}
                    </Button>
                  </form>
                  <Button
                    type="button"
                    role="ghost"
                    size="md"
                    className="min-h-11"
                    data-disconnect-trigger=""
                    onClick={(event) => {
                      // WebKit doesn't focus a clicked button: focus it so Keep connected returns here.
                      event.currentTarget.focus();
                      onDisconnect();
                    }}
                  >
                    {DISCONNECT_INSTAGRAM_TRIGGER}
                  </Button>
                </div>
              </div>
            </Card.Body>
          </Card>
          <DeleteAccountControl
            confirmWord={`@${identity.handle}`}
            onBeforeDelete={() => onOpenChange(false)}
            openRequest={deleteRequest}
          />
        </div>
      </Dialog.Content>
    </Dialog>
  );
}

export function AccountSettings({ user, posts, refusal = null, cancelledNote = null }: AccountSettingsProps) {
  return (
    <main className={PATTERN_PAGE_CLASS}>
      <div className={PATTERN_TOPBAR_BAND_CLASS}>
        <header className={PATTERN_TOPBAR_CLASS}>
          <span className={PATTERN_BRAND_CLASS}>Pitchkit</span>
          <span />
          <span className={PATTERN_TOPBAR_END_CLASS}>
            <AccountMenu user={user} posts={posts} refusal={refusal} cancelledNote={cancelledNote} defaultSettingsOpen />
          </span>
        </header>
      </div>
      <SupportFooter />
    </main>
  );
}
