import type { Metadata } from "next";
import { AppFrame } from "@/components/app-frame";
import { PageCard, PageCopy } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { TextLink } from "@/components/wmds";
import { SUPPORT_EMAIL } from "@/lib/copy";

export const metadata: Metadata = {
  title: "Data deletion",
};

export default function DataDeletionPage() {
  return (
    <AppFrame>
      <PageCard title="Data deletion">
        <PageCopy>
          There are two ways to delete your Pitchkit data. In Pitchkit, open
          Account from your avatar menu and choose Delete account under Danger
          zone (or go to <TextLink href="/delete">pitchkit.app/delete</TextLink>).
          Or send a deletion request for Pitchkit from your Instagram settings,
          and Meta passes it to us.
        </PageCopy>
        <PageCopy>
          Either way, we erase everything we stored about you: your account and
          sign-in email, profile, posts and their metrics, Insights and history,
          audience breakdowns, intro, location, topics, past brands, rates,
          reply note, contact email, hidden&#8209;post settings, pitch links and their opens, Instagram
          tokens and sign-ins. Your kit link stops working right&nbsp;away.
        </PageCopy>
        <PageCopy>
          Removing Pitchkit from your Instagram apps on its own stops our access
          and takes your kit offline, but doesn&rsquo;t erase what we stored. Use
          one of the two ways above for that.
        </PageCopy>
        <PageCopy>
          When the request comes from Meta, you get a confirmation code and a
          link to check its status. Questions? Email {SUPPORT_EMAIL}.
        </PageCopy>
      </PageCard>
      <SupportFooter />
    </AppFrame>
  );
}
