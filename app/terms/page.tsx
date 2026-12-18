import type { Metadata } from "next";
import { AppFrame } from "@/components/app-frame";
import { PageCard, PageCopy, PageList, PageSection } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { TextLink } from "@/components/wmds";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/copy";

export const metadata: Metadata = {
  title: "Terms",
};

const support = <TextLink href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</TextLink>;

/** Terms of service (Meta requires a Terms URL to go Live). Plain words; no promise the product doesn't keep. */
export default function TermsPage() {
  return (
    <AppFrame>
      <PageCard title="Terms">
        <PageCopy>Last updated {LEGAL_UPDATED}.</PageCopy>

        <PageSection title="Who runs Pitchkit">
          <PageCopy>
            Pitchkit (pitchkit.app) is a product of WhatMatters LLC, a company in the United
            States. By using Pitchkit you agree to
            these terms and to our <TextLink href="/privacy">privacy policy</TextLink>.
          </PageCopy>
        </PageSection>

        <PageSection title="Your account">
          <PageCopy>
            You sign in with an email address you control. Anyone who can read that inbox can
            sign in as you, so keep it safe. You may connect only an Instagram Professional
            account that you own or are allowed to manage. You are responsible for what happens
            on your account.
          </PageCopy>
        </PageSection>

        <PageSection title="Your content">
          <PageCopy>
            Your posts, your numbers and what you write stay yours. You let us store, process
            and show them as needed to run Pitchkit: on your private dashboard, on your public
            kit and on the pitch links you create.
          </PageCopy>
          <PageCopy>
            You are responsible for what you publish and send to brands, including rates, past
            brands and anything you say about results. Make sure it is accurate and that you
            have the right to share it.
          </PageCopy>
        </PageSection>

        <PageSection title="What you may not do">
          <PageList
            items={[
              "Connect an Instagram account you aren’t allowed to manage, or pretend to be someone else.",
              "Misrepresent your numbers or your work with brands.",
              "Use Pitchkit to break the law or anyone else’s rights.",
              "Try to break, overload or get around the security of Pitchkit, or copy other creators’ kits in bulk.",
              "Use Pitchkit to send spam.",
            ]}
          />
        </PageSection>

        <PageSection title="Instagram">
          <PageCopy>
            Pitchkit uses Instagram’s API. It is not made, endorsed or sponsored by Instagram or
            Meta, and Instagram’s own terms still apply to your Instagram account. Your numbers
            come from Instagram. They can arrive late, be incomplete or change, and we show them
            as Instagram gives them to us.
          </PageCopy>
        </PageSection>

        <PageSection title="Price">
          <PageCopy>
            Pitchkit is free to use today. If we add paid features, we will show the price
            before you pay, and you can choose not to.
          </PageCopy>
        </PageSection>

        <PageSection title="Ending">
          <PageCopy>
            You can delete your account at any time from Account, or at{" "}
            <TextLink href="/delete">pitchkit.app/delete</TextLink>. We may suspend or close an
            account that breaks these terms or puts Pitchkit or other people at risk.
          </PageCopy>
        </PageSection>

        <PageSection title="No guarantees">
          <PageCopy>
            We work to keep Pitchkit running and its numbers right, but we provide it as it is.
            We can’t promise it will always be available or free of mistakes, or that brands
            will reply to you or pay you. As far as the law allows, we are not responsible for
            indirect losses, such as a lost deal.
          </PageCopy>
        </PageSection>

        <PageSection title="Governing law">
          <PageCopy>
            These terms are governed by the laws of the State of Texas, United States. Disputes
            go to the courts located in Texas.
          </PageCopy>
        </PageSection>

        <PageSection title="Changes">
          <PageCopy>
            When we change these terms, we update this page and the date at the top. If you keep
            using Pitchkit after a change, the new terms apply.
          </PageCopy>
        </PageSection>

        <PageSection title="Contact">
          <PageCopy>Questions about these terms go to {support}.</PageCopy>
        </PageSection>
      </PageCard>
      <SupportFooter />
    </AppFrame>
  );
}
