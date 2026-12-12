import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ConnectButton } from "@/components/connect-button";
import { ConnectInstagramDialog } from "@/components/connect-instagram-dialog";
import { OwnerAdminSkeleton } from "@/components/owner-admin-skeleton";
import { DeletedToast } from "@/components/deleted-toast";
import { PageCopy } from "@/components/page-card";
import { SignInLayout } from "@/components/sign-in-layout";
import { EmailConfirmForm } from "@/components/email-confirm";
import { EmailSignInFlow, SIGN_IN_ERROR_ID } from "@/components/email-sign-in";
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
import { EMAIL_PENDING_COOKIE, pendingEmailFromCookie } from "@/lib/email-signin";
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
  searchParams: Promise<{ error?: string; deleted?: string; step?: string; token_hash?: string; preview?: string; state?: string }>;
};

/**
 * M1 email sign-in landing: email → code (or link), in the sample-kit sign-in layout. The email and
 * code cards swap in place (`EmailSignInFlow`); the link confirm step stays a server form. Signed in
 * → `ConnectInstagramScreen`.
 */
function EmailLanding({
  pendingEmail,
  step,
  tokenHash,
  failCopy,
  previewState,
}: {
  pendingEmail: string | null;
  step: string | undefined;
  tokenHash: string | undefined;
  failCopy: string | null;
  previewState?: string;
}) {
  if (step === "confirm" && tokenHash) {
    return (
      <>
        {failCopy ? (
          <PageCopy>
            <span id={SIGN_IN_ERROR_ID} role="alert" className="text-error">
              {failCopy}
            </span>
          </PageCopy>
        ) : null}
        <EmailConfirmForm tokenHash={tokenHash} />
      </>
    );
  }
  return (
    <EmailSignInFlow
      initialStep={step === "code" && pendingEmail ? "code" : "email"}
      initialEmail={pendingEmail}
      failCopy={failCopy}
      previewState={previewState}
    />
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

/**
 * `/signin`: the sign-in screen (email steps, errors, Instagram fallback) and, for an email account
 * without a kit, the Connect Instagram screen. A kit owner goes to `/insights`. `/` forwards here.
 */
export default async function SignInPage({ searchParams }: LandingProps) {
  const params = await searchParams;
  if (devConnectPreviewEnabled() && params.preview === "connect") {
    // Local development only: the email-signed-in connect screen without Supabase + Hyperdrive.
    return <ConnectInstagramScreen email={DEV_CONNECT_PREVIEW_EMAIL} failCopy={landingErrorCopy(params.error)} />;
  }
  if (devConnectPreviewEnabled() && params.preview === "signin") {
    // Local development only: the email sign-in page (add `&step=code`, `&error=…`, `&state=…` for a
    // code-step state: sending | verifying | wrong | expired | resend | limit) without Supabase.
    return (
      <SignInLayout>
        <EmailLanding
          pendingEmail={DEV_CONNECT_PREVIEW_EMAIL}
          step={params.step}
          tokenHash={params.token_hash}
          failCopy={landingErrorCopy(params.error)}
          previewState={params.state}
        />
      </SignInLayout>
    );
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
      <SignInLayout before={deleted === "1" ? <DeletedToast /> : null}>
        <EmailLanding
          pendingEmail={pendingEmailFromCookie(cookieStore.get(EMAIL_PENDING_COOKIE)?.value)}
          step={step}
          tokenHash={tokenHash}
          failCopy={failCopy}
        />
      </SignInLayout>
    );
  }

  // No email sign-in configured: Instagram is the sign-in, in the same layout.
  return (
    <SignInLayout before={deleted === "1" ? <DeletedToast /> : null}>
      <PageCopy>{DISCLOSURE}</PageCopy>
      {failCopy ? (
        <PageCopy>
          <span role="alert" className="text-error">
            {failCopy}
          </span>
        </PageCopy>
      ) : (
        <PageCopy>{PROFESSIONAL_NOTE}</PageCopy>
      )}
      <form action="/auth/instagram" method="post" className="flex flex-col">
        <ConnectButton size="lg" />
      </form>
      {showDemoNote ? <PageCopy>{DEMO_SESSION_NOTE}</PageCopy> : null}
    </SignInLayout>
  );
}
