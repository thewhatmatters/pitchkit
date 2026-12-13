import type { Metadata } from "next";
import { LandingPage } from "@/components/landing-page";
import { LANDING_DESCRIPTION, LANDING_TITLE } from "@/lib/copy";

/**
 * The prerendered landing. Visitors never type this URL: next.config rewrites a signed-out `/` here
 * (no session cookie, no sign-in query), so the page stays static and cacheable. Canonical is `/`.
 */
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: { absolute: LANDING_TITLE },
  description: LANDING_DESCRIPTION,
  alternates: { canonical: "https://pitchkit.app/" },
};

export default function StaticLandingPage() {
  return <LandingPage />;
}
