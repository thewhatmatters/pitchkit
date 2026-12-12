"use client";

import { Button, Input } from "@/components/wmds";
import { EMAIL_PLACEHOLDER } from "@/lib/copy";

/** Step 1: email → POST /auth/email (sends code + backup link). */
export function EmailStartForm() {
  return (
    <form action="/auth/email" method="post" className="flex flex-col gap-3">
      <label htmlFor="pitchkit-email" className="flex flex-col gap-2">
        <span className="type-label font-medium">Email</span>
        <Input
          id="pitchkit-email"
          name="email"
          type="email"
          size="lg"
          placeholder={EMAIL_PLACEHOLDER}
          required
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <Button type="submit" size="lg" width="fill">
        Email me a code
      </Button>
    </form>
  );
}

/** Step 2: 6-digit code → POST /auth/email/verify. */
export function EmailCodeForm() {
  return (
    <form action="/auth/email/verify" method="post" className="flex flex-col gap-3">
      <label htmlFor="pitchkit-code" className="flex flex-col gap-2">
        <span className="type-label font-medium">6-digit code</span>
        <Input
          id="pitchkit-code"
          name="code"
          size="lg"
          required
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9\s\-]{6,12}"
          maxLength={12}
        />
      </label>
      <Button type="submit" size="lg" width="fill">
        Sign in
      </Button>
    </form>
  );
}
