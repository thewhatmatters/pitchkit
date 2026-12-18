import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AppFrame } from "@/components/app-frame";
import { DeleteAccountControl } from "@/components/delete-account-control";
import { PageCard, PageCopy } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { TextLink } from "@/components/wmds";
import { resolveAccountStore } from "@/lib/account-store";
import {
  BACK_ACTION,
  DELETE_ACCOUNT_ACTION,
  DELETE_PAGE_SIGNED_OUT,
  EMAIL_ACCOUNT_DELETE_CONFIRM,
  EMAIL_ACCOUNT_DELETE_LINE,
  emailAccountConfirmWord,
} from "@/lib/copy";
import { DEV_CONNECT_PREVIEW_EMAIL, devConnectPreviewEnabled, hasEmailSignIn, readSecrets } from "@/lib/env";
import { resolveAccountSession, resolveSession, SESSION_COOKIE, SIGN_IN_PATH } from "@/lib/session";

export const metadata: Metadata = {
  title: "Delete your data",
};

/** Who is deleting: a kit owner types `@handle`; an email-only account its email (or DELETE). */
type Deleter = { kind: "kit"; confirmWord: string } | { kind: "email"; confirmWord: string } | null;

async function resolveDeleter(preview: string | undefined): Promise<Deleter> {
  if (devConnectPreviewEnabled() && preview === "email") {
    // Local development only: the email-only delete step without Supabase + Hyperdrive.
    return { kind: "email", confirmWord: emailAccountConfirmWord(DEV_CONNECT_PREVIEW_EMAIL) };
  }
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await resolveSession(value, "page");
  if (session) return { kind: "kit", confirmWord: `@${session.handle}` };
  const secrets = await readSecrets("page");
  if (hasEmailSignIn(secrets) && (await resolveAccountStore("page"))) {
    const account = await resolveAccountSession(value, "page");
    if (account) return { kind: "email", confirmWord: emailAccountConfirmWord(account.email) };
  }
  return null;
}

/**
 * `/delete` (Meta data-deletion instructions, linked from the Connect Instagram dialog's "Delete your
 * data"). Signed in, it carries the Danger zone delete itself — kit owners type `@handle`; email-only
 * accounts (no Instagram, so no `/settings`) type their email or DELETE — posting `/auth/disconnect`
 * with `confirm=delete`. The `<noscript>` form keeps that working without JS.
 */
export default async function DeletePage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const deleter = await resolveDeleter((await searchParams).preview);
  return (
    <AppFrame>
      <p className="col-span-full">
        {/* 44px hit area: a 20px line with 12px above and below. */}
        <TextLink href={SIGN_IN_PATH} className="inline-flex min-h-11 items-center">
          {BACK_ACTION}
        </TextLink>
      </p>
      <PageCard title="Delete your data">
        {deleter?.kind === "email" ? (
          <PageCopy>{EMAIL_ACCOUNT_DELETE_LINE}</PageCopy>
        ) : (
          <>
            {deleter ? null : <PageCopy>{DELETE_PAGE_SIGNED_OUT}</PageCopy>}
            <PageCopy>
              We erase your account and sign-in email, your stored profile, posts and their
              metrics, Insights and history, audience breakdowns, your intro, location,
              topics, past brands, rates, reply note, contact email, hidden&#8209;post
              settings, pitch links and their opens, your Instagram tokens and every Pitchkit sign-in. It happens right away, your
              kit link stops working, and it can&rsquo;t be undone.
            </PageCopy>
          </>
        )}
        <PageCopy>
          If you sign in again later, you start with an empty kit.{" "}
          {/* No Instagram connected: there's no Pitchkit entry in Instagram's settings to remove. */}
          {deleter?.kind === "email" ? null : <>Removing Pitchkit in your Instagram settings stops our access and takes your kit offline, but keeps what we stored. To erase your data, delete your account here or send a deletion request from Instagram. </>}
          See{" "}
          <TextLink href="/data-deletion">data deletion</TextLink>
          .
        </PageCopy>
        {deleter ? (
          <>
            <DeleteAccountControl
              confirmWord={deleter.confirmWord}
              confirmLine={deleter.kind === "email" ? EMAIL_ACCOUNT_DELETE_CONFIRM : undefined}
            />
            <noscript>
              <form action="/auth/disconnect" method="post" className="flex flex-col gap-3">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="confirm" value="delete" required />
                  <span>I understand this can&rsquo;t be undone.</span>
                </label>
                <span>
                  <button type="submit" className="text-error underline">
                    {DELETE_ACCOUNT_ACTION}
                  </button>
                </span>
              </form>
            </noscript>
          </>
        ) : null}
      </PageCard>
      <SupportFooter />
    </AppFrame>
  );
}
