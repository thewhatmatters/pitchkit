"use client";

import type { ReactNode } from "react";
import { Button, Notice, TextLink } from "@/components/wmds";
import { OFFLINE_BODY, OFFLINE_DELETE_ACTION, OFFLINE_DELETE_LINE, OFFLINE_RECONNECT, OFFLINE_TITLE } from "@/lib/copy";

/**
 * Kit offline (Instagram disconnected): Reconnect, the last numbers frozen and muted (children), and a
 * way to delete. Not reachable from a real disconnect today (that still lands on the Connect screen
 * and 404s the kit, per AGENTS.md); shown for `?state=offline` on preview builds until Product
 * Designer and Randy say which one wins.
 */
export function OfflineNotice({ children, onDelete }: { children: ReactNode; onDelete: () => void }) {
  return (
    <div className="flex flex-col gap-8">
      <Notice
        tone="error"
        title={OFFLINE_TITLE}
        action={
          <form action="/auth/instagram" method="post">
            <Button type="submit" role="primary" size="lg">
              {OFFLINE_RECONNECT}
            </Button>
          </form>
        }
      >
        {OFFLINE_BODY}
      </Notice>
      {children}
      <p className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-4 type-supporting text-muted">
        <span>{OFFLINE_DELETE_LINE}</span>
        <TextLink render={<button type="button" onClick={onDelete} />}>{OFFLINE_DELETE_ACTION}</TextLink>
      </p>
    </div>
  );
}
