import type { Metadata } from "next";
import { AppFrame } from "@/components/app-frame";
import { PageCard, PageCopy } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { TextLink } from "@/components/wmds";
import { DISCLOSURE } from "@/lib/copy";

export const metadata: Metadata = {
  title: "Privacy",
};

export default function PrivacyPage() {
  return (
    <AppFrame>
      <PageCard title="Privacy">
        <PageCopy>{DISCLOSURE}</PageCopy>
        <PageCopy>
          Scopes: instagram_business_basic and instagram_business_manage_insights.
          Public kit images are already public posts. Tokens are encrypted at rest.
          Brands see the kit card only, never Insights.
        </PageCopy>
        <PageCopy>
          Your sign-in cookie holds a random code, not your Instagram username or
          token. The sign-in lasts up to 30 days and ends when you sign out.
        </PageCopy>
        <PageCopy>
          Pitch links: when a brand opens a link a creator made for them, we count the
          open for that creator: when, rough location (country), device type and which
          sections were viewed. We never store the visitor&apos;s IP address or set
          cookies on them, filter link previews and bots, and never sell this. It is
          erased with the creator&apos;s account.
        </PageCopy>
        <PageCopy>
          Deleting your account erases everything we stored right away: profile, posts and
          metrics, Insights, audience breakdowns, intro, past brands, hidden&#8209;post
          settings, pitch links and their opens, tokens and sign-ins. Removing Pitchkit on Instagram does the
          same. See{" "}
          <TextLink href="/data-deletion">data deletion</TextLink>
          .
        </PageCopy>
        <PageCopy>
          Place data from{" "}
          <TextLink href="https://www.geonames.org/">GeoNames</TextLink>,{" "}
          <TextLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</TextLink>.
        </PageCopy>
      </PageCard>
      <SupportFooter />
    </AppFrame>
  );
}
