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
  CONNECT_ACTION,
  CONNECT_DIALOG_SUBTITLE,
  CONNECT_PLATFORM_INSTAGRAM,
  CONNECT_DIALOG_TITLE,
  DELETE_YOUR_DATA_LINK,
  DEMO_SESSION_NOTE,
  DISCLOSURE,
  DISCLOSURE_V2,
  connectCancelledNote,
  connectDialogErrorCopy,
  connectRefusalCopy,
  type ConnectRefusalCopy,
  landingErrorCopy,
  PROFESSIONAL_NOTE,
  SIGN_OUT_ACTION,
  SUPPORT_EMAIL,
} from "@/lib/copy";
import {
  DEV_CONNECT_PREVIEW_EMAIL,
  DEV_CONNECT_PREVIEW_HANDLE,
  devConnectPreviewEnabled,
  hasEmailSignIn,
  hasLiveAuthSecrets,
  readSecrets,
} from "@/lib/env";
import { EMAIL_PENDING_COOKIE, pendingEmailFromCookie } from "@/lib/email-signin";
import { sanitizeIgHandle } from "@/lib/handle";
import { oauthCancelledPath, oauthLandingPath } from "@/lib/oauth-finish";
import {
  AUTH_CONNECT_PATH,
  AUTH_SIGNOUT_PATH,
  insightsGate,
  resolveAccountSession,
  resolveSession,
  SESSION_COOKIE,
} from "@/lib/session";

type LandingProps = {
  searchParams: Promise<{
    error?: string;
    deleted?: string;
    step?: string;
    token_hash?: string;
    preview?: string;
    state?: string;
    disconnected?: string;
    returning?: string;
    /** The refused Instagram's own `@handle` on a refused connect; sanitised before use. */
    handle?: string;
  }>;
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
 * Connect Instagram step in a WMDS Dialog on top (Product Designer's connect restyle). Full bleed,
 * so no AppFrame; no SupportFooter (it would sit under the scrim; the dialog carries the Privacy /
 * Support / Delete your data pill). Delete lives on `/delete`, not in the dialog. Dialog portals
 * render nothing on the server, so the `<noscript>` card keeps Connect, Sign out and the links working
 * without JS.
 */
function ConnectInstagramScreen({
  email,
  failCopy,
  refusal = null,
  returningHandle = null,
  justDisconnected = false,
  cancelledNote = null,
}: {
  email: string | null;
  failCopy: string | null;
  /** `?error=oauth_cancelled`: cancelled on Instagram's permission page. A neutral note, not an error. */
  cancelledNote?: string | null;
  /** A refused connect (taken / still connected): its own copy and button label. */
  refusal?: ConnectRefusalCopy | null;
  /** Disconnected kit (history kept): the dialog's returning variant. */
  returningHandle?: string | null;
  /** `?disconnected=1` right after Disconnect Instagram: the success Notice. */
  justDisconnected?: boolean;
}) {
  return (
    <>
      <OwnerAdminSkeleton />
      <ConnectInstagramDialog
        email={email}
        failCopy={failCopy}
        refusal={refusal}
        paths={{ connect: AUTH_CONNECT_PATH, signOut: AUTH_SIGNOUT_PATH }}
        returningHandle={returningHandle}
        justDisconnected={justDisconnected && returningHandle != null}
        cancelled={cancelledNote != null}
      />
      <noscript>
        <div data-theme="light" className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-overlay p-4">
          <div className="flex max-h-full w-full max-w-sm flex-col gap-4 overflow-y-auto rounded-[var(--radius-surface,16px)] bg-surface p-6 text-fg">
            <h1 className="type-heading-4">{CONNECT_DIALOG_TITLE}</h1>
            <p>{CONNECT_DIALOG_SUBTITLE}</p>
            {cancelledNote ? <p role="status">{cancelledNote}</p> : null}
            {failCopy ? (
              <p role="alert" className="text-error">
                {failCopy}
              </p>
            ) : (
              <p className="text-muted">{PROFESSIONAL_NOTE}</p>
            )}
            <form action="/auth/instagram" method="post">
              <ConnectButton>
                {refusal ? (
                  refusal.action
                ) : (
                  <>
                    {CONNECT_ACTION}
                    <span className="sr-only"> {CONNECT_PLATFORM_INSTAGRAM}</span>
                  </>
                )}
              </ConnectButton>
            </form>
            <p className="text-muted">{DISCLOSURE_V2}</p>
            <form action={AUTH_SIGNOUT_PATH} method="post">
              <button type="submit" className="underline">
                {SIGN_OUT_ACTION}
                {email ? ` (${email})` : ""}
              </button>
            </form>
            <p className="flex flex-wrap gap-4">
              <a href="/privacy" className="underline">
                Privacy
              </a>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">
                Support
              </a>
              <a href="/delete" className="underline">
                {DELETE_YOUR_DATA_LINK}
              </a>
            </p>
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
  const refusedHandle = sanitizeIgHandle(params.handle);
  if (devConnectPreviewEnabled() && params.preview === "connect") {
    // Local development only: the email-signed-in connect screen without Supabase + Hyperdrive.
    // `&returning=1` (+ `&disconnected=1`): the after-Disconnect variant. Cancelled on Instagram:
    // `&error=oauth_cancelled` (either variant). Refusal:
    // `&error=oauth_account_taken` (+ `&handle=…`). `oauth_account_connected` lands on Account
    // settings instead (`/settings?preview=settings&error=oauth_account_connected&handle=…`).
    return (
      <ConnectInstagramScreen
        email={DEV_CONNECT_PREVIEW_EMAIL}
        failCopy={connectDialogErrorCopy(params.error, refusedHandle)}
        refusal={connectRefusalCopy(params.error, refusedHandle)}
        returningHandle={params.returning === "1" ? DEV_CONNECT_PREVIEW_HANDLE : null}
        justDisconnected={params.disconnected === "1"}
        cancelledNote={connectCancelledNote(params.error)}
      />
    );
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
          failCopy={landingErrorCopy(params.error, refusedHandle)}
          previewState={params.state}
        />
      </SignInLayout>
    );
  }
  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (insightsGate(session)) {
    // A refused second Instagram lands on Account settings (Disconnect Instagram is there), with the
    // reason and the sanitised handle; never the first-connect dialog for someone who has a kit.
    if (params.error === "oauth_account_connected") {
      redirect(oauthLandingPath("oauth_account_connected", refusedHandle));
    }
    // A Reconnect cancelled on Instagram: back where it started, Account settings, with the note.
    if (params.error === "oauth_cancelled") {
      redirect(oauthCancelledPath(true));
    }
    redirect("/insights");
  }

  const { error, deleted, step, token_hash: tokenHash } = params;
  const failCopy = landingErrorCopy(error, refusedHandle);
  const secrets = await readSecrets("page");
  const showDemoNote = !hasLiveAuthSecrets(secrets);

  if (hasEmailSignIn(secrets) && (await resolveAccountStore("page"))) {
    const account = await resolveAccountSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
    if (account) {
      const returningHandle = account.handle && account.disconnectedAt ? account.handle : null;
      return (
        <ConnectInstagramScreen
          email={account.email ?? null}
          failCopy={connectDialogErrorCopy(error, refusedHandle)}
          refusal={connectRefusalCopy(error, refusedHandle)}
          returningHandle={returningHandle}
          justDisconnected={params.disconnected === "1"}
          cancelledNote={connectCancelledNote(error)}
        />
      );
    }
    return (
      <SignInLayout before={deleted === "1" ? <DeletedToast /> : null}>
        <EmailLanding
          pendingEmail={pendingEmailFromCookie(cookieStore.get(EMAIL_PENDING_COOKIE)?.value)}
          step={step}
          tokenHash={tokenHash}
          // A cancel whose email session has since gone: nothing failed on the email step.
          failCopy={error === "oauth_cancelled" ? null : failCopy}
        />
      </SignInLayout>
    );
  }

  // No email sign-in configured: Instagram is the sign-in, in the same layout.
  return (
    <SignInLayout before={deleted === "1" ? <DeletedToast /> : null}>
      <PageCopy>{DISCLOSURE}</PageCopy>
      {error === "oauth_cancelled" ? (
        // Cancelled on Instagram: a plain note, not the red error line.
        <PageCopy>
          <span role="status">{failCopy}</span>
        </PageCopy>
      ) : failCopy ? (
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
