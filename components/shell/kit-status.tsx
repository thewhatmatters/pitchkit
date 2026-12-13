import type { ShellKitStatus } from "@/components/shell/shell-kit";
import { Badge, Status } from "@/components/wmds";
import { SHELL_STATUS_LIVE, SHELL_STATUS_OFFLINE, SHELL_STATUS_READING } from "@/lib/copy";

const STATUS = {
  live: { variant: "success", tone: "success", label: SHELL_STATUS_LIVE },
  reading: { variant: "info", tone: "info", label: SHELL_STATUS_READING },
  offline: { variant: "destructive", tone: "destructive", label: SHELL_STATUS_OFFLINE },
} as const;

/** Status chip: Live (success), Reading (info, first sync), Offline (error). */
export function KitStatusBadge({ status }: { status: ShellKitStatus }) {
  const s = STATUS[status];
  return (
    <Badge variant={s.variant} emphasis="muted" size="sm" mono>
      <Status variant="dot" tone={s.tone} besideLabel />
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
