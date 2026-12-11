import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/app-frame";
import { ConnectButton } from "@/components/connect-button";
import { DeletedToast } from "@/components/deleted-toast";
import { PageCard, PageCopy } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { EmailCodeForm, EmailConfirmForm, EmailStartForm } from "@/components/email-sign-in";
import { resolveAccountStore } from "@/lib/account-store";
import {
  CONNECT_INSTAGRAM_PROMPT,
  DELETE_ACCOUNT_ACTION,
  DELETE_ACCOUNT_TRIGGER,
  EMAIL_ACCOUNT_DELETE_LINE,
  DEMO_SESSION_NOTE,
  DISCLOSURE,
  DISCLOSURE_V2,
  EMAIL_CODE_PROMPT,
  EMAIL_CONFIRM_PROMPT,
  EMAIL_SIGNIN_PROMPT,
  landingErrorCopy,
  PROFESSIONAL_NOTE,
} from "@/lib/copy";
import { hasEmailSignIn, hasLiveAuthSecrets, readSecrets } from "@/lib/env";
import { EMAIL_PENDING_COOKIE } from "@/lib/email-signin";
import {
  AUTH_DISCONNECT_PATH,
  AUTH_SIGNOUT_PATH,
  insightsGate,
  resolveAccountSession,
  resolveSession,
  SESSION_COOKIE,
} from "@/lib/session";

type LandingProps = {
  searchParams: Promise<{ error?: string; deleted?: string; step?: string; token_hash?: string }>;
};

/** M1 email sign-in landing: email → code (or link) → Connect Instagram. */
async function EmailLanding({
  sessionValue,
  hasPending,
  step,
  tokenHash,
  failCopy,
}: {
  sessionValue: string | undefined;
  hasPending: boolean;
  step: string | undefined;
  tokenHash: string | undefined;
  failCopy: string | null;
}) {
  const account = await resolveAccountSession(sessionValue, "page");
  const alert = failCopy ? (
    <PageCopy>
      <span role="alert">{failCopy}</span>
    </PageCopy>
  ) : null;
  if (account) {
    return (
      <PageCard title="Pitchkit">
        <PageCopy>{CONNECT_INSTAGRAM_PROMPT}</PageCopy>
        <PageCopy>{DISCLOSURE_V2}</PageCopy>
        {alert ?? <PageCopy>{PROFESSIONAL_NOTE}</PageCopy>}
        <form action="/auth/instagram" method="post">
          <ConnectButton />
        </form>
        <form action={AUTH_SIGNOUT_PATH} method="post">
          <button type="submit" className="underline">
            Sign out{account.email ? ` (${account.email})` : ""}
          </button>
        </form>
        <details>
          <summary className="cursor-pointer">{DELETE_ACCOUNT_TRIGGER}</summary>
          <form action={AUTH_DISCONNECT_PATH} method="post" className="mt-3 flex flex-col gap-3">
            <PageCopy>{EMAIL_ACCOUNT_DELETE_LINE}</PageCopy>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="confirm" value="delete" required />
              <span>I understand this can’t be undone.</span>
            </label>
            <span>
              <button type="submit" className="underline">
                {DELETE_ACCOUNT_ACTION}
              </button>
            </span>
          </form>
        </details>
      </PageCard>
    );
  }
  if (step === "confirm" && tokenHash) {
    return (
      <PageCard title="Pitchkit">
        <PageCopy>{EMAIL_CONFIRM_PROMPT}</PageCopy>
        {alert}
        <EmailConfirmForm tokenHash={tokenHash} />
      </PageCard>
    );
  }
  if (step === "code" && hasPending) {
    return (
      <PageCard title="Pitchkit">
        <PageCopy>{EMAIL_CODE_PROMPT}</PageCopy>
        {alert}
        <EmailCodeForm />
        <PageCopy>
          <a href="/" className="underline">
            Use a different email
          </a>
        </PageCopy>
      </PageCard>
    );
  }
  return (
    <PageCard title="Pitchkit">
      <PageCopy>Send brands a live media kit with your real numbers.</PageCopy>
      <PageCopy>{EMAIL_SIGNIN_PROMPT}</PageCopy>
      {alert}
      <EmailStartForm />
    </PageCard>
  );
}

export default async function LandingPage({ searchParams }: LandingProps) {
  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (insightsGate(session)) {
    redirect("/insights");
  }

  const { error, deleted, step, token_hash: tokenHash } = await searchParams;
  const failCopy = landingErrorCopy(error);
  const secrets = await readSecrets("page");
  const showDemoNote = !hasLiveAuthSecrets(secrets);

  if (hasEmailSignIn(secrets) && (await resolveAccountStore("page"))) {
    return (
      <AppFrame>
        {deleted === "1" ? <DeletedToast /> : null}
        <EmailLanding
          sessionValue={cookieStore.get(SESSION_COOKIE)?.value}
          hasPending={cookieStore.get(EMAIL_PENDING_COOKIE) != null}
          step={step}
          tokenHash={tokenHash}
          failCopy={failCopy}
        />
        <SupportFooter />
      </AppFrame>
    );
  }

  return (
    <AppFrame>
      {deleted === "1" ? <DeletedToast /> : null}
      <PageCard title="Pitchkit">
        <PageCopy>
          Sign in with Instagram, see your numbers, and send brands a link.
        </PageCopy>
        <PageCopy>{DISCLOSURE}</PageCopy>
        {failCopy ? (
          <PageCopy>
            <span role="alert">{failCopy}</span>
          </PageCopy>
        ) : (
          <PageCopy>{PROFESSIONAL_NOTE}</PageCopy>
        )}
        <form action="/auth/instagram" method="post">
          <ConnectButton />
        </form>
        {showDemoNote ? <PageCopy>{DEMO_SESSION_NOTE}</PageCopy> : null}
      </PageCard>
      <SupportFooter />
    </AppFrame>
  );
}
