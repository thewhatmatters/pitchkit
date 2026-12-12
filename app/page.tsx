import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LandingPage } from "@/components/landing-page";
import { LANDING_DESCRIPTION, LANDING_TITLE } from "@/lib/copy";
import { forwardsToSignIn } from "@/lib/landing-route";
import {
  insightsGate,
  resolveAccountSession,
  resolveSession,
  SESSION_COOKIE,
  signInForwardPath,
} from "@/lib/session";

type RootProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = {
  title: { absolute: LANDING_TITLE },
  description: LANDING_DESCRIPTION,
};

/**
 * `/`. A signed-out visitor with no cookie and no sign-in query never reaches this file: next.config
 * rewrites them to the prerendered `/landing`. Here: a kit owner goes to `/insights`; an email account
 * without a kit, and any old `/?error=…` / `/?step=…` link, goes to `/signin` with the query (PR #90);
 * anyone else (a stale cookie) sees the same landing page.
 */
export default async function RootPage({ searchParams }: RootProps) {
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE)?.value;
  const session = await resolveSession(cookie, "page");
  if (insightsGate(session)) redirect("/insights");
  const params = await searchParams;
  if (forwardsToSignIn(params) || (cookie && (await resolveAccountSession(cookie, "page")))) {
    redirect(signInForwardPath(params));
  }
  return <LandingPage />;
}
