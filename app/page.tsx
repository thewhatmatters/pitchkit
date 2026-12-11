import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/app-frame";
import { ConnectButton } from "@/components/connect-button";
import { ConnectInstagramDialog } from "@/components/connect-instagram-dialog";
import { OwnerAdminSkeleton } from "@/components/owner-admin-skeleton";
import { DeletedToast } from "@/components/deleted-toast";
import { PageCard, PageCopy } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { EmailConfirmForm } from "@/components/email-confirm";
import { EmailCodeForm, EmailStartForm } from "@/components/email-sign-in";
import { resolveAccountStore } from "@/lib/account-store";
import {
  CONNECT_INSTAGRAM_PROMPT,
  CONNECT_INSTAGRAM_TITLE,
  DELETE_ACCOUNT_ACTION,
  DELETE_ACCOUNT_TRIGGER,
  EMAIL_ACCOUNT_DELETE_LINE,
  DEMO_SESSION_NOTE,
  DISCLOSURE,
  DISCLOSURE_V2,
  EMAIL_CODE_PROMPT,
  EMAIL_SIGNIN_PROMPT,
  landingErrorCopy,
  PROFESSIONAL_NOTE,
  SIGN_OUT_ACTION,
} from "@/lib/copy";
import {
  DEV_CONNECT_PREVIEW_EMAIL,
  devConnectPreviewEnabled,
  hasEmailSignIn,
  hasLiveAuthSecrets,
  readSecrets,
} from "@/lib/env";
import { EMAIL_PENDING_COOKIE } from "@/lib/email-signin";
import {
  AUTH_CONNECT_PATH,
  AUTH_DISCONNECT_PATH,
  AUTH_SIGNOUT_PATH,
  insightsGate,
  resolveAccountSession,
  resolveSession,
  SESSION_COOKIE,
} from "@/lib/session";

type LandingProps = {
  searchParams: Promise<{ error?: string; deleted?: string; step?: string; token_hash?: string; preview?: string }>;
};

/** M1 email sign-in landing: email → code (or link). Signed in → `ConnectInstagramScreen`. */
function EmailLanding({
  hasPending,
  step,
  tokenHash,
  failCopy,
}: {
  hasPending: boolean;
  step: string | undefined;
  tokenHash: string | undefined;
  failCopy: string | null;
}) {
  const alert = failCopy ? (
    <PageCopy>
      <span role="alert">{failCopy}</span>
    </PageCopy>
  ) : null;
  if (step === "confirm" && tokenHash) {
    return (
      <PageCard title="Pitchkit">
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

/**
 * Signed in by email, Instagram not connected: the owner admin as an inert skeleton with the
 * Connect Instagram step in a WMDS Dialog on top (Product Designer's connect-skeleton spec). Full
 * bleed, so no AppFrame; no SupportFooter (it would sit under the scrim, and the dialog carries the
 * disclosure; Privacy and Support stay on the email screens). Dialog portals render nothing on the
 * server, so the `<noscript>` card keeps Continue, Sign out and Delete account working without JS.
 */
function ConnectInstagramScreen({ email, failCopy }: { email: string | null; failCopy: string | null }) {
  return (
    <>
      <OwnerAdminSkeleton />
      <ConnectInstagramDialog
        email={email}
        failCopy={failCopy}
        paths={{ connect: AUTH_CONNECT_PATH, signOut: AUTH_SIGNOUT_PATH, disconnect: AUTH_DISCONNECT_PATH }}
      />
      <noscript>
        <div data-theme="light" className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-overlay p-4">
          <div className="flex max-h-full w-full max-w-sm flex-col gap-4 overflow-y-auto rounded-[var(--radius-surface,16px)] bg-surface p-6 text-fg">
            <h1 className="type-heading-4">{CONNECT_INSTAGRAM_TITLE}</h1>
            <p>{CONNECT_INSTAGRAM_PROMPT}</p>
            <p className="text-muted">{DISCLOSURE_V2}</p>
            {failCopy ? (
              <p role="alert" className="text-error">
                {failCopy}
              </p>
            ) : (
              <p className="text-muted">{PROFESSIONAL_NOTE}</p>
            )}
            <form action="/auth/instagram" method="post">
              <ConnectButton />
            </form>
            <form action={AUTH_SIGNOUT_PATH} method="post">
              <button type="submit" className="underline">
                {SIGN_OUT_ACTION}
                {email ? ` (${email})` : ""}
              </button>
            </form>
            <details>
              <summary className="cursor-pointer text-error">{DELETE_ACCOUNT_TRIGGER}</summary>
              <form action={AUTH_DISCONNECT_PATH} method="post" className="mt-3 flex flex-col gap-3">
                <p>{EMAIL_ACCOUNT_DELETE_LINE}</p>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="confirm" value="delete" required />
                  <span>I understand this can’t be undone.</span>
                </label>
                <span>
                  <button type="submit" className="text-error underline">
                    {DELETE_ACCOUNT_ACTION}
                  </button>
                </span>
              </form>
            </details>
          </div>
        </div>
      </noscript>
    </>
  );
}

export default async function LandingPage({ searchParams }: LandingProps) {
  const params = await searchParams;
  if (devConnectPreviewEnabled() && params.preview === "connect") {
    // Local development only: the email-signed-in connect screen without Supabase + Hyperdrive.
    return <ConnectInstagramScreen email={DEV_CONNECT_PREVIEW_EMAIL} failCopy={landingErrorCopy(params.error)} />;
  }
  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (insightsGate(session)) {
    redirect("/insights");
  }

  const { error, deleted, step, token_hash: tokenHash } = params;
  const failCopy = landingErrorCopy(error);
  const secrets = await readSecrets("page");
  const showDemoNote = !hasLiveAuthSecrets(secrets);

  if (hasEmailSignIn(secrets) && (await resolveAccountStore("page"))) {
    const account = await resolveAccountSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
    if (account) {
      return <ConnectInstagramScreen email={account.email ?? null} failCopy={failCopy} />;
    }
    return (
      <AppFrame>
        {deleted === "1" ? <DeletedToast /> : null}
        <EmailLanding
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
