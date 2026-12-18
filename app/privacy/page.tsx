import type { Metadata } from "next";
import { AppFrame } from "@/components/app-frame";
import { PageCard, PageCopy, PageList, PageSection } from "@/components/page-card";
import { SupportFooter } from "@/components/support-footer";
import { TextLink } from "@/components/wmds";
import { DISCLOSURE_V2, LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/copy";

export const metadata: Metadata = {
  title: "Privacy",
};

const support = <TextLink href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</TextLink>;

/**
 * Privacy policy. Every sentence must match what the code does today (Meta Platform Terms 4).
 * Sources: lib/creator-erase.ts (erase list), lib/pitch-beacon.ts + db/016 (pitch opens),
 * lib/pitch-owner-mark.ts, lib/pitch-salt.ts, lib/rate-limit.ts, lib/session-store.ts,
 * lib/meta-deletion.ts, lib/graph.ts + lib/history-graph.ts (what we read from Instagram).
 */
export default function PrivacyPage() {
  return (
    <AppFrame>
      <PageCard title="Privacy">
        <PageCopy>Last updated {LEGAL_UPDATED}.</PageCopy>

        <PageSection title="Who we are">
          <PageCopy>
            Pitchkit (pitchkit.app) is a product of WhatMatters LLC, a company in the United
            States. WhatMatters LLC decides how the data described here is used. Questions about privacy go to {support}.
          </PageCopy>
        </PageSection>

        <PageSection title="What we tell you before you connect Instagram">
          <PageCopy>{DISCLOSURE_V2}</PageCopy>
        </PageSection>

        <PageSection title="What we collect">
          <PageCopy>From you:</PageCopy>
          <PageList
            items={[
              "The email address you sign in with.",
              "A contact email, if you add one to your kit.",
              "What you write for your kit: intro, location (country, state or region, and city), topics, past brands, rates and reply note.",
              "Pitch links you create: the brand’s name, your note, the valid-until date and any quote.",
            ]}
          />
          <PageCopy>
            From your Instagram Professional account, after you connect it and allow access. We
            ask Instagram only for instagram_business_basic and
            instagram_business_manage_insights:
          </PageCopy>
          <PageList
            items={[
              "Profile: account ID, username, name, account type, profile picture, follower count and post count.",
              "Posts: caption, type, date, link, like count, comment count and the image address. We show Instagram’s own image links; we don’t copy your images.",
              "Post insights: reach, views, saves and shares.",
              "Daily account insights: reach, follower count, views, accounts engaged, interactions, likes, comments, saves, shares and profile link taps. We keep these day by day, so your history can go back further than Instagram’s.",
              "How much of your reach came from followers and from non-followers.",
              "Follower demographics as totals only: country, city, age and gender.",
            ]}
          />
          <PageCopy>
            We never read your DMs, who you follow, who unfollowed you, or who your followers
            are. We don’t collect your Instagram bio or website.
          </PageCopy>
          <PageCopy>When a brand opens a pitch link you made for them:</PageCopy>
          <PageList
            items={[
              "We record the open for you: when, for how long, which sections were viewed, rough location (country), device type and the site that linked to it.",
              "To count one visit once, we keep a code made from the visitor’s IP address and browser, mixed with a random value that changes every day. The code is only used to merge opens within 30 minutes, and we clear old codes as new opens come in. The random value is deleted after 2 days, after which no code can be linked to anyone. We never store the IP address itself and never set cookies on visitors.",
              "Link previews and known bots are kept out of the counts.",
            ]}
          />
          <PageCopy>
            When you are signed in and open Insights or create a pitch, we keep a similar daily
            code made from your IP address for 24 hours, so your own visits to your pitch links
            aren’t counted as brand opens.
          </PageCopy>
          <PageCopy>
            To stop abuse, we count sign-in attempts and requests against a scrambled (hashed)
            form of the email address or IP address, for up to a day.
          </PageCopy>
          <PageCopy>
            Cookies: we use only the cookies Pitchkit needs to work. Your sign-in cookie holds a
            random code, not your Instagram username or token; it lasts up to 30 days and ends
            when you sign out. A few short-lived cookies carry you through signing in and
            connecting Instagram, and remember display settings. We use no advertising or
            analytics cookies.
          </PageCopy>
        </PageSection>

        <PageSection title="Why we use it">
          <PageList
            items={[
              "To sign you in and keep you signed in. We don’t send marketing email.",
              "To build your private Insights dashboard and your media kit, and to keep a history of your numbers. We refresh from Instagram about once a day and when you open Insights.",
              "To suggest rates from your numbers. Only you see the suggestion.",
              "To show you when brands open your pitch links.",
              "To keep Pitchkit secure and stop abuse.",
            ]}
          />
          <PageCopy>We don’t sell or rent your data, and we don’t use it for advertising.</PageCopy>
        </PageSection>

        <PageSection title="Who sees it">
          <PageList
            items={[
              "Your full Insights dashboard is private to you, and so are your pitch-link opens and suggested rates.",
              "Your public kit (pitchkit.app/k/your-username) and the pitch links you create show a summary of your numbers, such as reach, engagement rate and audience, with your profile, recent posts and what you write for your kit. Anyone with the link can open them. Your kit is public once you connect Instagram; it goes offline when you disconnect Instagram or delete your account.",
              "Hidden posts stay off your kit and your pitch links.",
            ]}
          />
          <PageCopy>Companies that run parts of Pitchkit for us (processors):</PageCopy>
          <PageList
            items={[
              "Cloudflare: runs our servers, stores sign-ins and some kit data, and keeps technical logs of requests to pitchkit.app.",
              "Supabase: hosts our database and our email sign-in.",
              "Resend: delivers the sign-in codes we email you.",
            ]}
          />
          <PageCopy>
            Instagram (Meta) is where your Instagram data comes from. We send Instagram your
            access token only to read the data listed above. We don’t share your data with
            anyone else unless the law requires it.
          </PageCopy>
        </PageSection>

        <PageSection title="How long we keep it">
          <PageList
            items={[
              "While your account exists, we keep what you gave us and what we read from Instagram, so your history builds up over time.",
              "If you choose Disconnect Instagram, we delete your Instagram access token, stop reading from Instagram and take your kit offline. The data we already stored stays in your account until you delete it, so reconnecting picks up where you left off.",
              "If you then connect a different Instagram account, the earlier kit stays offline in your account until you delete your account.",
              "A sign-in lasts up to 30 days, or until you sign out.",
              "The codes above: the daily random value behind pitch-visit codes 2 days, your own-visit code 24 hours, abuse counters up to a day.",
              "When Meta sends us a deletion request, we keep its confirmation code and status for a year so you can check it. That record holds no personal data.",
            ]}
          />
        </PageSection>

        <PageSection title="Deleting your data">
          <PageCopy>
            In Pitchkit: open Account from your avatar, then Delete account under Danger zone, or
            go to <TextLink href="/delete">pitchkit.app/delete</TextLink>. We erase right away
            your account and sign-in email, your profile, posts and their metrics, Insights and
            history, audience breakdowns, intro, location, topics, past brands, rates, reply note,
            contact email, hidden&#8209;post settings, pitch links and their opens, Instagram tokens, every
            sign-in, and any earlier kit kept offline in your account. Your kit link stops
            working. It can’t be undone.
          </PageCopy>
          <PageCopy>
            From Instagram: when you remove Pitchkit in your Instagram settings, Meta tells us.
            We delete your Instagram access token, stop reading from Instagram and take your kit
            offline, the same as when you disconnect Instagram. What we stored stays in your
            account until you delete it. To erase it, delete your account in Pitchkit or send a
            deletion request for Pitchkit from Instagram. When Meta passes us that request, we
            erase the same data for that Instagram account and give you a confirmation code and a
            link to check its status.
            See <TextLink href="/data-deletion">data deletion</TextLink>.
          </PageCopy>
          <PageCopy>Or email {support} and we’ll do it for you.</PageCopy>
          <PageCopy>To get a copy of your data or correct it, email {support}.</PageCopy>
        </PageSection>

        <PageSection title="Security">
          <PageCopy>
            Pitchkit only works over HTTPS. Instagram access tokens are encrypted when stored. We
            keep only a scrambled (hashed) form of the code in your sign-in cookie. Only you can open your
            Insights dashboard. To report a security problem, email {support}.
          </PageCopy>
        </PageSection>

        <PageSection title="Changes">
          <PageCopy>
            When we change this policy, we update this page and the date at the top. See also our{" "}
            <TextLink href="/terms">terms</TextLink>.
          </PageCopy>
        </PageSection>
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
