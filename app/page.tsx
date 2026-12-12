import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { insightsGate, resolveSession, SESSION_COOKIE, signInForwardPath } from "@/lib/session";

type RootProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * No landing page yet: a kit owner goes to `/insights`; everyone else (signed out, or signed in by
 * email without a kit) goes to `/signin`, which shows the sign-in or Connect Instagram screen.
 */
export default async function RootPage({ searchParams }: RootProps) {
  const cookieStore = await cookies();
  const session = await resolveSession(cookieStore.get(SESSION_COOKIE)?.value, "page");
  if (insightsGate(session)) redirect("/insights");
  redirect(signInForwardPath(await searchParams));
}
