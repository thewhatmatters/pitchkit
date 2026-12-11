"use client";

import { Button, Input } from "@/components/wmds";
import { Mail } from "lucide-react";

/** Step 1: email → POST /auth/email (sends code + backup link). */
export function EmailStartForm() {
  return (
    <form action="/auth/email" method="post" className="flex flex-col gap-3">
      <label htmlFor="pitchkit-email" className="flex flex-col gap-2">
        <span>Email</span>
        <Input
          id="pitchkit-email"
          name="email"
          type="email"
          size="md"
          required
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <span>
        <Button type="submit" icon={<Mail strokeWidth={2} />}>
          Email me a code
        </Button>
      </span>
    </form>
  );
}

/** Step 2: 6-digit code → POST /auth/email/verify. */
export function EmailCodeForm() {
  return (
    <form action="/auth/email/verify" method="post" className="flex flex-col gap-3">
      <label htmlFor="pitchkit-code" className="flex flex-col gap-2">
        <span>6-digit code</span>
        <Input
          id="pitchkit-code"
          name="code"
          size="md"
          required
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9\s\-]{6,12}"
          maxLength={12}
        />
      </label>
      <span>
        <Button type="submit">Sign in</Button>
      </span>
    </form>
  );
}

/** Backup link lands here; a person presses Sign in (scanners only GET). */
export function EmailConfirmForm({ tokenHash }: { tokenHash: string }) {
  return (
    <form action="/auth/email/confirm" method="post">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <Button type="submit">Sign in</Button>
    </form>
  );
}
