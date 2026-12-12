import { Button } from "@/components/wmds";
import { PageCopy } from "@/components/page-card";
import { EMAIL_CONFIRM_PROMPT, EMAIL_SIGNING_IN } from "@/lib/copy";
import {
  AUTH_EMAIL_CONFIRM_PATH,
  EMAIL_CONFIRM_AUTOSUBMIT_SCRIPT,
  EMAIL_CONFIRM_FORM_ID,
  EMAIL_CONFIRM_MANUAL_ID,
  EMAIL_CONFIRM_STATUS_ID,
} from "@/lib/email-signin";

/**
 * The emailed link lands here (GET never verifies). An inline script POSTs
 * the form on load and shows "Signing you in…"; without JS the Sign in
 * button is the fallback. Server component: the script runs during parse,
 * before hydration.
 */
export function EmailConfirmForm({ tokenHash }: { tokenHash: string }) {
  return (
    <>
      <form
        id={EMAIL_CONFIRM_FORM_ID}
        action={AUTH_EMAIL_CONFIRM_PATH}
        method="post"
        className="flex flex-col gap-3"
        suppressHydrationWarning
      >
        <input type="hidden" name="token_hash" value={tokenHash} />
        <div id={EMAIL_CONFIRM_STATUS_ID} role="status" hidden suppressHydrationWarning>
          <PageCopy>{EMAIL_SIGNING_IN}</PageCopy>
        </div>
        <div id={EMAIL_CONFIRM_MANUAL_ID} className="flex flex-col gap-3" suppressHydrationWarning>
          <PageCopy>{EMAIL_CONFIRM_PROMPT}</PageCopy>
          <Button type="submit" size="lg" width="fill">
            Sign in
          </Button>
        </div>
      </form>
      <script dangerouslySetInnerHTML={{ __html: EMAIL_CONFIRM_AUTOSUBMIT_SCRIPT }} />
    </>
  );
}
