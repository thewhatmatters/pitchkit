// TODO(wmds): replace with WMDS <ResendButton> once released; see thewhatmatters/wmds PR for the resend countdown gap.
"use client";

import { Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RESEND_CODE, RESEND_READY_ANNOUNCEMENT, RESEND_SENDING, resendAvailable, resendCountdown } from "@/lib/copy";
import { formatResetTime } from "@/lib/sign-in-code";

export type ResendButtonProps = {
  /** Countdown length. Remount (change `key`) to restart it. */
  seconds: number;
  onResend: () => void;
  /** The resend request is in flight: inline spinner, presses ignored, focus kept. */
  pending?: boolean;
  /** Send limit: "Resend available at {time}" (true = reset time unknown → "in about an hour"). */
  lockedUntil?: Date | true | null;
};

const ROW_CLASS = "type-body flex h-11 items-center gap-1.5 text-sm";

/**
 * "Resend code in 0:58" (muted, tabular-nums), then a "Resend code" text button. The countdown is
 * not a live region; a visually hidden polite line says "You can resend the code now." once, at 0.
 */
export function ResendButton({ seconds, onResend, pending = false, lockedUntil = null }: ResendButtonProps) {
  const [left, setLeft] = useState(seconds);
  const endsAt = useRef<number | null>(null);

  useEffect(() => {
    endsAt.current = Date.now() + seconds * 1000;
    setLeft(seconds);
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil(((endsAt.current ?? 0) - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [seconds]);

  const ready = left === 0;
  const announcement = ready && !lockedUntil ? RESEND_READY_ANNOUNCEMENT : "";

  let row;
  if (lockedUntil) {
    row = (
      <p className={`${ROW_CLASS} text-muted tabular-nums`}>
        <Clock aria-hidden="true" className="size-4 shrink-0" />
        {resendAvailable(lockedUntil === true ? null : formatResetTime(lockedUntil))}
      </p>
    );
  } else if (!ready) {
    row = (
      <p className={`${ROW_CLASS} text-muted tabular-nums`}>
        <Clock aria-hidden="true" className="size-4 shrink-0" />
        {resendCountdown(left)}
      </p>
    );
  } else {
    row = (
      <button
        type="button"
        onClick={pending ? undefined : onResend}
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        className={`${ROW_CLASS} -mx-1 w-fit cursor-pointer rounded-md px-1 font-medium text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring,currentColor)]`}
      >
        {pending ? (
          <span
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
          />
        ) : (
          <Clock aria-hidden="true" className="size-4 shrink-0 text-muted" />
        )}
        <span className="underline underline-offset-[3px]">{pending ? RESEND_SENDING : RESEND_CODE}</span>
      </button>
    );
  }

  return (
    <>
      {row}
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </>
  );
}
