// TODO(wmds): replace with WMDS ConnectionList once released; see thewhatmatters/wmds PR for ConnectionList / ConnectionList.Item.
"use client";

import { useId, type ReactNode } from "react";

/**
 * Stand-in for the planned WMDS `ConnectionList`: a soft bordered `ul` of connectable platforms
 * (more later). The border turns `--color-error` while an item is in the error state.
 */
function ConnectionListRoot({ "aria-label": ariaLabel, children }: { "aria-label": string; children: ReactNode }) {
  return (
    <ul
      aria-label={ariaLabel}
      className="rounded-2xl border border-border bg-body p-3.5 has-[[data-status=error]]:border-error sm:p-4"
    >
      {children}
    </ul>
  );
}

export type ConnectionStatus = "idle" | "pending" | "connected" | "error";

/**
 * One platform: icon tile (48px, 40px on phones), name, description (beside the name on desktop, its
 * own line on phones) and the action. In the error state `error` replaces the description, in
 * `--color-error` with `role="alert"`. `action` gets the description's id for `aria-describedby`.
 */
function ConnectionListItem({
  icon,
  name,
  description,
  status,
  error,
  action,
}: {
  icon: ReactNode;
  name: string;
  description: ReactNode;
  status: ConnectionStatus;
  error?: ReactNode;
  action: (describedBy: string) => ReactNode;
}) {
  const id = useId();
  const showError = status === "error" && error != null;
  const note = (noteId: string | undefined, className: string) =>
    showError ? (
      <p id={noteId} role="alert" className={`text-[13px] leading-[1.4] text-error ${className}`}>
        {error}
      </p>
    ) : (
      <p id={noteId} className={`text-[13px] leading-[1.4] text-muted ${className}`}>
        {description}
      </p>
    );
  return (
    <li className="flex flex-col gap-2.5" data-status={status}>
      <div className="flex items-center gap-3 sm:gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-fg sm:size-12 [&>svg]:size-5 sm:[&>svg]:size-6">
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base font-semibold text-fg">{name}</span>
          {note(id, "max-sm:hidden")}
        </div>
        <div className="shrink-0">{action(id)}</div>
      </div>
      {note(undefined, "sm:hidden")}
    </li>
  );
}

export const ConnectionList = Object.assign(ConnectionListRoot, { Item: ConnectionListItem });
