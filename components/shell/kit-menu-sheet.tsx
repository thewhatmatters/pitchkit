"use client";

import { ExternalLink, LogOut, Pencil, Settings } from "lucide-react";
import { useRef } from "react";
import { ListRow } from "@/components/shell/share-kit";
import type { ShellKit } from "@/components/shell/shell-kit";
import { Avatar, Sheet } from "@/components/wmds";
import {
  SHELL_ACCOUNT,
  SHELL_MENU_ACCOUNT_BODY,
  SHELL_MENU_EDIT_KIT,
  SHELL_MENU_EDIT_KIT_BODY,
  SHELL_MENU_OPEN_KIT,
  SHELL_MENU_OPEN_KIT_BODY,
  SHELL_STATUS_LIVE,
  SIGN_OUT_ACTION,
  shellKitTitle,
} from "@/lib/copy";

/** Phone kit menu (menu button or the name in the strip): Open kit, Edit kit, Account, Sign out. */
export function KitMenuSheet({
  kit,
  open,
  onOpenChange,
  onEdit,
  onAccount,
}: {
  kit: ShellKit;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onAccount: () => void;
}) {
  const signOut = useRef<HTMLFormElement>(null);
  const close = (then: () => void) => () => {
    onOpenChange(false);
    then();
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <Sheet.Content
        side="bottom"
        title={shellKitTitle(kit.name)}
        description={`${kit.status === "live" ? `${SHELL_STATUS_LIVE} · ` : ""}${kit.planLabel} · ${kit.kitHost}`}
        headerStart={<Avatar name={kit.name} src={kit.avatarUrl} size="lg" />}
      >
        <ul className="flex flex-col">
          <ListRow icon={ExternalLink} title={SHELL_MENU_OPEN_KIT} body={SHELL_MENU_OPEN_KIT_BODY} href={kit.kitPath} />
          <ListRow icon={Pencil} title={SHELL_MENU_EDIT_KIT} body={SHELL_MENU_EDIT_KIT_BODY} onClick={close(onEdit)} />
          <ListRow icon={Settings} title={SHELL_ACCOUNT} body={SHELL_MENU_ACCOUNT_BODY} onClick={close(onAccount)} />
          <ListRow icon={LogOut} title={SIGN_OUT_ACTION} chevron={false} onClick={() => signOut.current?.requestSubmit()} />
        </ul>
        <form ref={signOut} action="/auth/sign-out" method="post" hidden />
      </Sheet.Content>
    </Sheet>
  );
}
