"use client";

import { Button } from "@/components/wmds";
import { LogIn } from "lucide-react";
import { CONNECT_INSTAGRAM_PENDING } from "@/lib/copy";

/**
 * Continue with Instagram. Pass `pending` (tracked by the parent form's submit) to get the WMDS
 * loading morph: spinner + "Opening Instagram…", `aria-disabled` + `aria-busy` (not `disabled`, so
 * focus stays on the button). Without `pending` it is the plain submit button.
 */
export function ConnectButton({
  pending,
  size,
  className,
  children = "Continue with Instagram",
}: {
  /** Label; defaults to "Continue with Instagram" (the Connect dialog's no-JS card says Connect). */
  children?: React.ReactNode;
  pending?: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <Button
      type="submit"
      size={size}
      icon={<LogIn strokeWidth={2} />}
      {...(pending === undefined
        ? {}
        : { status: pending ? ("loading" as const) : ("idle" as const), statusLabels: { loading: CONNECT_INSTAGRAM_PENDING } })}
      className={className}
    >
      {children}
    </Button>
  );
}
