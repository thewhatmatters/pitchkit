"use client";

import { useState } from "react";
import { BarDialog } from "@/components/kit/kit-dialogs";
import { AlertDialog, Badge, Button, Notice, toast } from "@/components/wmds";
import {
  HIDE_POST_BODY,
  HIDE_POST_CONFIRM,
  HIDE_POST_KEEP,
  HIDE_POST_TITLE,
  POSTS_DIALOG_LEAD,
  POSTS_DIALOG_TITLE,
  POSTS_HIDDEN,
  POSTS_SHOWN,
  POST_HIDE,
  POST_RESTORE,
  TOAST_HIDE_FAILED_TITLE,
  TOAST_POST_HIDDEN_DESCRIPTION,
  TOAST_POST_HIDDEN_TITLE,
  TOAST_POST_RESTORED_DESCRIPTION,
  TOAST_POST_RESTORED_TITLE,
  TOAST_RESTORE_FAILED_TITLE,
} from "@/lib/copy";
import { postKindLabel } from "@/lib/insights-briefing";
import { clearHiddenFromKit, hideFromKit, restoreToKit, stampHiddenFromKit } from "@/lib/kit-visibility";
import { formatPostedAt } from "@/lib/posted-at";
import { publicObjectUrl } from "@/lib/r2";
import type { Media } from "@/lib/schema";

type SetPosts = (posts: Media[] | ((current: Media[]) => Media[])) => void;

/**
 * Edit kit → Posts (design check round 1, no-home items 9 and 11): the bar dialog with every post,
 * Hide (confirmed, toast with Undo) and Restore. Same requests as before (`/api/media/hide`,
 * `/api/media/restore` through `hideFromKit` / `restoreToKit`), optimistic with rollback.
 */
export function PostsDialog({
  open,
  onClose,
  posts,
  onPostsChange,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  posts: Media[];
  onPostsChange: SetPosts;
  /** After a hide or restore is saved (the Kit page's preview reloads). */
  onSaved?: () => void;
}) {
  const [pending, setPending] = useState<Media | null>(null);
  // The dialog is modal, so the toast's Undo can't be reached while it is open: the same Undo sits
  // in the dialog, in a status Notice, until the next action.
  const [undo, setUndo] = useState<Media | null>(null);
  const byDate = [...posts].sort((a, b) => b.posted_at.localeCompare(a.posted_at));
  const shown = byDate.filter((p) => p.hidden_from_kit_at == null);
  const hidden = byDate.filter((p) => p.hidden_from_kit_at != null);

  async function restore(post: Media) {
    setUndo(null);
    const before = post.hidden_from_kit_at;
    onPostsChange((current) => clearHiddenFromKit(current, post.id));
    const result = await restoreToKit(post.id);
    if (!result.ok) {
      if (before != null) onPostsChange((current) => stampHiddenFromKit(current, post.id, before));
      toast.add({ title: TOAST_RESTORE_FAILED_TITLE, description: result.error });
      return;
    }
    onSaved?.();
    toast.add({ title: TOAST_POST_RESTORED_TITLE, description: TOAST_POST_RESTORED_DESCRIPTION });
  }

  async function hide(post: Media) {
    onPostsChange((current) => stampHiddenFromKit(current, post.id, new Date().toISOString()));
    const result = await hideFromKit(post.id);
    if (!result.ok) {
      onPostsChange((current) => clearHiddenFromKit(current, post.id));
      toast.add({ title: TOAST_HIDE_FAILED_TITLE, description: result.error });
      return;
    }
    const at = result.hiddenFromKitAt;
    if (at != null) onPostsChange((current) => stampHiddenFromKit(current, post.id, at));
    setUndo({ ...post, hidden_from_kit_at: at });
    onSaved?.();
    toast.add({
      title: TOAST_POST_HIDDEN_TITLE,
      description: TOAST_POST_HIDDEN_DESCRIPTION,
      duration: 6000,
      action: { label: "Undo", onClick: () => void restore({ ...post, hidden_from_kit_at: at }) },
    });
  }

  const row = (post: Media, isHidden: boolean) => (
    <li key={post.id} className="flex min-w-0 items-center gap-3 border-t border-border py-3 first:border-t-0">
      <img src={publicObjectUrl(post.r2_key)} alt="" className="size-14 shrink-0 rounded-[var(--radius-surface-sm)] object-cover" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="type-label line-clamp-2 text-fg [overflow-wrap:anywhere]">{post.caption?.trim() || postKindLabel(post)}</p>
        <p className="type-caption text-muted">
          {post.caption?.trim() ? `${postKindLabel(post)} · ` : ""}
          {formatPostedAt(post.posted_at)}
        </p>
      </div>
      {isHidden ? (
        <Button role="outline" size="lg" onClick={() => void restore(post)}>
          {POST_RESTORE}
        </Button>
      ) : (
        <Button role="ghost" size="lg" onClick={() => setPending(post)}>
          {POST_HIDE}
        </Button>
      )}
    </li>
  );

  return (
    <>
      <BarDialog open={open} onClose={() => { setUndo(null); onClose(); }} title={POSTS_DIALOG_TITLE} dirty={false}>
        <div className="flex min-w-0 flex-col gap-6">
          <p className="type-supporting text-muted">{POSTS_DIALOG_LEAD}</p>
          {undo ? (
            <Notice
              tone="info"
              live="status"
              title={TOAST_POST_HIDDEN_TITLE}
              action={
                <Button role="secondary" size="md" onClick={() => void restore(undo)}>
                  Undo
                </Button>
              }
            >
              {TOAST_POST_HIDDEN_DESCRIPTION}
            </Notice>
          ) : null}
          <section className="flex flex-col gap-1" aria-label={POSTS_SHOWN}>
            <h3 className="type-eyebrow text-muted">{POSTS_SHOWN}</h3>
            <ul className="flex flex-col">{shown.map((p) => row(p, false))}</ul>
          </section>
          {hidden.length > 0 ? (
            <section className="flex flex-col gap-1" aria-label={POSTS_HIDDEN}>
              <h3 className="flex items-center gap-2 type-eyebrow text-muted">
                {POSTS_HIDDEN}
                <Badge variant="neutral" emphasis="muted" size="sm">
                  {hidden.length}
                </Badge>
              </h3>
              <ul className="flex flex-col">{hidden.map((p) => row(p, true))}</ul>
            </section>
          ) : null}
        </div>
      </BarDialog>
      <AlertDialog
        open={pending != null}
        onOpenChange={(next) => (next ? null : setPending(null))}
        title={HIDE_POST_TITLE}
        description={HIDE_POST_BODY}
        cancelLabel={HIDE_POST_KEEP}
        confirmLabel={HIDE_POST_CONFIRM}
        onConfirm={() => {
          if (pending) void hide(pending);
          setPending(null);
        }}
      />
    </>
  );
}
