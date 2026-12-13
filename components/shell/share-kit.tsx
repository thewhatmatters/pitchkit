"use client";

import { ChevronRight, Link2, Mail, type LucideIcon } from "lucide-react";
import type { ReactElement } from "react";
import { Button, CopyField, Popover, toast } from "@/components/wmds";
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
        align="start"
        className="h-auto min-h-14 w-full py-2"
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
 * Share your kit: Copy link, Email a brand, Add to your Instagram bio, anchored to its trigger on
 * desktop and a bottom sheet on phones (WMDS Popover `phone="sheet"`). Story card and QR code are not
 * built (new features awaiting Product Designer).
 */
export function SharePopover({ kitUrl, trigger }: { kitUrl: string; trigger: ReactElement }) {
  return (
    <Popover phone="sheet">
      <Popover.Trigger render={trigger} />
      <Popover.Content title={SHARE_TITLE} side="bottom" align="start">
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
      </Popover.Content>
    </Popover>
  );
}
