import type { ShellKitStatus } from "@/components/shell/shell-kit";
import { Badge, Status } from "@/components/wmds";
import { SHELL_STATUS_LIVE, SHELL_STATUS_OFFLINE, SHELL_STATUS_READING } from "@/lib/copy";

const STATUS = {
  live: { badge: "success", tone: "success", label: SHELL_STATUS_LIVE },
  reading: { badge: "active", tone: "info", label: SHELL_STATUS_READING },
  offline: { badge: "failed", tone: "destructive", label: SHELL_STATUS_OFFLINE },
} as const;

/**
 * Status chip: Live (success), Reading (first sync), Offline (error), as the WMDS Badge status pill.
 * Badge `status` has no info tone, so Reading uses `active` (brand tint, pulsing dot).
 */
export function KitStatusBadge({ status }: { status: ShellKitStatus }) {
  const s = STATUS[status];
  return (
    <Badge status={s.badge} dot size="sm" className="shrink-0">
      {s.label}
    </Badge>
  );
}

/** The strip's live line: dot + label + address (truncates). */
export function KitStatusLine({ status, text }: { status: ShellKitStatus; text: string }) {
  const s = STATUS[status];
  return (
    <span className="flex min-w-0 items-center gap-1.5 type-caption text-muted">
      <Status variant="dot" tone={s.tone} besideLabel />
      <span className="truncate">
        {s.label} · {text}
      </span>
    </span>
  );
}
