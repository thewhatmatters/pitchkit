"use client";

import { ChevronRight, Link2, Mail, type LucideIcon } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { Button, CopyField, Dialog, Sheet, toast } from "@/components/wmds";
import {
  SHARE_BIO,
  SHARE_BIO_BODY,
  SHARE_BIO_TOAST_DESCRIPTION,
  SHARE_BIO_TOAST_TITLE,
  SHARE_EMAIL,
  SHARE_EMAIL_BODY,
  SHARE_EMAIL_SUBJECT,
  SHARE_FOOTNOTE,
  SHARE_TITLE,
  SHELL_COPIED,
  SHELL_COPY_LINK,
  SHELL_KIT_LINK_LABEL,
  TOAST_KIT_COPIED_DESCRIPTION,
  TOAST_KIT_COPIED_TITLE,
  TOAST_KIT_COPY_FAILED_DESCRIPTION,
  TOAST_KIT_COPY_FAILED_TITLE,
  shareEmailBody,
} from "@/lib/copy";

/** Copies the kit URL with the same toasts as Share kit. */
export async function copyKitUrl(url: string, toastCopy = { title: TOAST_KIT_COPIED_TITLE, description: TOAST_KIT_COPIED_DESCRIPTION }) {
  try {
    await navigator.clipboard.writeText(url);
    toast.add(toastCopy);
    return true;
  } catch {
    toast.add({ title: TOAST_KIT_COPY_FAILED_TITLE, description: TOAST_KIT_COPY_FAILED_DESCRIPTION });
    return false;
  }
}

const DESKTOP = "(min-width: 1024px)";

/** True from 1024px (the rail breakpoint); false on the server and below it. */
export function useDesktop(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(DESKTOP);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

/** A full-width row in a share or menu list: icon, title, one line, chevron. 44px+ tall. */
export function ListRow({
  icon: Icon,
  title,
  body,
  onClick,
  href,
  chevron = true,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  onClick?: () => void;
  href?: string;
  chevron?: boolean;
}) {
  return (
    <li className="border-t border-border first:border-t-0">
      <Button
        role="ghost"
        size="lg"
        className="h-auto min-h-14 w-full justify-start py-2 text-start"
        icon={<Icon />}
        endIcon={chevron ? <ChevronRight /> : undefined}
        onClick={onClick}
        render={href ? <a href={href} /> : undefined}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="type-label text-fg">{title}</span>
          {body ? <span className="type-caption font-normal text-muted">{body}</span> : null}
        </span>
      </Button>
    </li>
  );
}

/**
 * Share your kit: Copy link, Email a brand, Add to your Instagram bio. Story card and QR code are not
 * built (new features awaiting Product Designer).
 *
 * TODO(wmds-gap): the spec's desktop share is a popover anchored to Share; WMDS has no Popover yet, so
 * desktop uses a Dialog and phones the bottom Sheet the artboard shows.
 */
export function ShareKitPanel({ open, onOpenChange, kitUrl }: { open: boolean; onOpenChange: (open: boolean) => void; kitUrl: string }) {
  const desktop = useDesktop();
  const body: ReactNode = (
    <div className="flex flex-col gap-4">
      <CopyField aria-label={SHELL_KIT_LINK_LABEL} value={kitUrl} copyLabel={SHELL_COPY_LINK} copiedLabel={SHELL_COPIED} />
      <ul className="flex flex-col">
        <ListRow
          icon={Mail}
          title={SHARE_EMAIL}
          body={SHARE_EMAIL_BODY}
          href={`mailto:?subject=${encodeURIComponent(SHARE_EMAIL_SUBJECT)}&body=${encodeURIComponent(shareEmailBody(kitUrl))}`}
        />
        <ListRow
          icon={Link2}
          title={SHARE_BIO}
          body={SHARE_BIO_BODY}
          onClick={() => void copyKitUrl(kitUrl, { title: SHARE_BIO_TOAST_TITLE, description: SHARE_BIO_TOAST_DESCRIPTION })}
        />
      </ul>
      <p className="type-caption text-muted">{SHARE_FOOTNOTE}</p>
    </div>
  );
  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <Dialog.Content size="sm" title={SHARE_TITLE}>
          {body}
        </Dialog.Content>
      </Dialog>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <Sheet.Content side="bottom" title={SHARE_TITLE}>
        {body}
      </Sheet.Content>
    </Sheet>
  );
}
