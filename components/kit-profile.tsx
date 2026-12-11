"use client";

import type { ReactNode } from "react";
import { BrandLockup } from "@/components/past-brands";
import {
  PATTERN_AUDIENCE_SECTION_CLASS,
  PATTERN_AUDIENCE_WELL_CLASS,
  PATTERN_CARD_WELL_CLASS,
  PATTERN_IDENTITY_NAME_CLASS,
  PATTERN_POST_IMAGE_CLASS,
  PATTERN_PUBLIC_REACH_CHART_MIN_HEIGHT,
  PATTERN_SECTION_EYEBROW_CLASS,
  PATTERN_SUPPORTING_CLASS,
} from "@/components/pattern-tokens";
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chart,
  PriceList,
  Stat,
  TextLink,
  cardSubtitleClasses,
  cardTitleClasses,
  chartSeriesConfigFromKeys,
} from "@/components/wmds";
import { creatorIdentityFromUser } from "@/lib/creator-identity";
import { formatEngagementRate } from "@/lib/engagement";
import type { KitAudience } from "@/lib/kit";
import {
  AUDIENCE_SECTIONS,
  audienceBars,
  compactCount,
  firstName,
  formatKitDate,
  hasRates,
  kitSentence,
  type FollowerHistoryPoint,
  type KitExtras,
  type KitPriceLine,
  type KitRates,
} from "@/lib/kit-layout";
import { shouldShowPastBrands, type PastBrand, type PitchKitTheme } from "@/lib/kit-profile";
import { formatPostedAt } from "@/lib/posted-at";
import { publicObjectUrl } from "@/lib/r2";
import type { ClientUser, Media } from "@/lib/schema";

/** Each kit theme's rates card: Paper's inverse is the warm-ink dark card, Studio's field is amber, Report keeps the page and takes the red rule. */
const RATES_TONE: Record<PitchKitTheme, "inverse" | "field" | "default"> = {
  paper: "inverse",
  studio: "field",
  report: "default",
};

export type KitPitch = {
  brandName: string;
  note: string | null;
  validUntil: string | null;
};

/** Owner-controlled parts of the kit; each gets an edit control where it sits (edit mode only). */
export type KitEditSection = "bio" | "topics" | "city" | "rates" | "contact" | "brands";

/** Edit mode (owner PitchKit tab only). The public page never passes this. */
export type KitEdit = {
  onEdit: (section: KitEditSection) => void;
};

const EDIT_LABEL: Record<KitEditSection, { edit: string; add: string }> = {
  bio: { edit: "Edit bio", add: "Add a one-line bio" },
  topics: { edit: "Edit topics", add: "Add topics" },
  city: { edit: "Edit city", add: "Add your city" },
  rates: { edit: "Edit rates", add: "Set your rates" },
  contact: { edit: "Edit contact", add: "Add your contact email" },
  brands: { edit: "Edit brands", add: "Add brands you've worked with" },
};

/** Placeholder edit control (Product Designer is specifying the final one). */
function EditControl({ edit, section, empty = false }: { edit: KitEdit; section: KitEditSection; empty?: boolean }) {
  const label = EDIT_LABEL[section][empty ? "add" : "edit"];
  return (
    <Button role={empty ? "secondary" : "ghost"} size="sm" data-kit-edit={section} onClick={() => edit.onEdit(section)}>
      {label}
    </Button>
  );
}

/** Edit mode: marks numbers that come from Instagram (no edit control). */
function FromInstagram() {
  return (
    <Badge variant="neutral" emphasis="muted" size="sm" data-kit-source="instagram">
      From Instagram
    </Badge>
  );
}

/** Edit mode: a section visitors don't see yet, with what fills it. */
function OwnerEmpty({
  id,
  title,
  body,
  action,
  instagram = false,
}: {
  id: string;
  title: string;
  body: string;
  action?: ReactNode;
  instagram?: boolean;
}) {
  return (
    <SectionCard id={id} title={title} end={instagram ? <FromInstagram /> : undefined}>
      <div className={PATTERN_CARD_WELL_CLASS} data-kit-owner-empty={id}>
        <Badge variant="neutral" emphasis="muted">
          Hidden from visitors
        </Badge>
        <p className={PATTERN_SUPPORTING_CLASS}>{body}</p>
        {action}
      </div>
    </SectionCard>
  );
}

export type KitProfileLayoutProps = {
  user: ClientUser;
  posts: Media[];
  engagementRate: number | null;
  typicalReach: number | null;
  typicalSaves: number | null;
  hasInsights: boolean;
  audience?: Partial<KitAudience> | null;
  intro: string | null;
  pastBrands: readonly PastBrand[];
  theme: PitchKitTheme;
  /** Closed months, ≥2 or empty (`followerHistoryPoints`). */
  followerHistory?: readonly FollowerHistoryPoint[];
  extras?: KitExtras;
  /** Pitch link: "Prepared for {brand}" and the rates card becomes "Quote for {brand}". */
  pitch?: KitPitch | null;
  /** Unsigned visitor: Create your Pitchkit at the end. */
  showCreateBand?: boolean;
  /** Below the contact card (the pitch page's views note). */
  footnote?: ReactNode;
  /**
   * `owner`: the PitchKit tab's preview of what brands see. No fixed phone bar,
   * no sign-up band and no footer line; posts can carry a menu (hide from kit).
   */
  mode?: "public" | "owner";
  renderPostMenu?: (post: Media, index: number) => ReactNode;
  /** Owner: shown when Recent posts has a change to announce ("Post hidden…"). */
  postNotice?: string | null;
  /**
   * Edit mode (owner PitchKit tab): edit controls where each owner-set element
   * sits, "From Instagram" on synced numbers, and empty states for sections
   * visitors don't see yet. Implies `mode="owner"`. Never set on the public page.
   */
  edit?: KitEdit | null;
};

function mailto(email: string, subject: string) {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`;
}

function SectionCard({
  id,
  title,
  subtitle,
  section,
  children,
  footer,
  end,
}: {
  id: string;
  title: string;
  subtitle?: string | null;
  section?: string;
  children: ReactNode;
  footer?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <Card
      as="section"
      variant="outlined"
      shape="rounded"
      aria-labelledby={id}
      className="min-w-0"
      data-pitch-section={section}
    >
      <Card.Header
        start={
          <>
            <h2 id={id} className={cardTitleClasses}>
              {title}
            </h2>
            {subtitle ? <p className={cardSubtitleClasses}>{subtitle}</p> : null}
          </>
        }
        end={end}
      />
      <Card.Body>{children}</Card.Body>
      {footer ? <Card.Footer>{footer}</Card.Footer> : null}
    </Card>
  );
}

function Identity({
  user,
  intro,
  extras,
  edit,
}: {
  user: ClientUser;
  intro: string | null;
  extras: KitExtras;
  edit: KitEdit | null;
}) {
  const identity = creatorIdentityFromUser(user);
  const name = identity.displayName ?? `@${identity.handle}`;
  const meta = [`@${identity.handle}`, extras.city].filter(Boolean).join(" · ");
  const topics = extras.topics?.filter((t) => t.trim().length > 0) ?? [];
  const bio = intro?.trim() ?? "";
  return (
    <div className="flex flex-col gap-4" data-kit-identity="">
      <div className="flex items-center gap-4">
        <Avatar name={name} src={identity.profilePictureUrl} size="lg" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className={`${PATTERN_IDENTITY_NAME_CLASS} break-words`}>{name}</h1>
          <p className={PATTERN_SUPPORTING_CLASS}>{meta}</p>
        </div>
      </div>
      {edit ? (
        <div className="flex flex-wrap items-center gap-2">
          <FromInstagram />
          <span className={PATTERN_SUPPORTING_CLASS}>Photo, name and @handle</span>
          <EditControl edit={edit} section="city" empty={!extras.city} />
        </div>
      ) : null}
      {edit ? (
        <div className="flex flex-wrap items-center gap-2">
          {topics.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Topics">
              {topics.map((topic) => (
                <li key={topic}>
                  <Badge variant="neutral" emphasis="muted">
                    {topic}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}
          <EditControl edit={edit} section="topics" empty={topics.length === 0} />
        </div>
      ) : topics.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Topics">
          {topics.map((topic) => (
            <li key={topic}>
              <Badge variant="neutral" emphasis="muted">
                {topic}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {bio ? <p className="type-body whitespace-pre-line text-fg">{bio}</p> : null}
      {edit ? <EditControl edit={edit} section="bio" empty={!bio} /> : null}
    </div>
  );
}

function PriceLines({ lines, label }: { lines: KitPriceLine[]; label: string }) {
  return (
    <PriceList layout="stacked" aria-label={label}>
      {lines.map((line) => (
        <PriceList.Item key={line.name} name={line.name} note={line.detail ?? undefined} price={line.price} />
      ))}
    </PriceList>
  );
}

function RatesCard({
  id,
  rates,
  theme,
  pitch,
  first,
  contactEmail,
  edit,
}: {
  id: string;
  rates: KitRates;
  theme: PitchKitTheme;
  pitch: KitPitch | null;
  first: string;
  contactEmail: string | null;
  edit: KitEdit | null;
}) {
  const validUntil = pitch?.validUntil ?? rates.validUntil;
  const subtitle = [rates.currency, validUntil ? `valid until ${validUntil}` : null].filter(Boolean).join(" · ");
  // A quote is this brand's own prices; on a pitch without one, the kit rates keep their title.
  const quote = pitch != null && rates.quote === true;
  const action = pitch ? `Reply to ${first}` : `Work with ${first}`;
  const card = (
    <Card
      as="section"
      variant="outlined"
      shape="rounded"
      tone={RATES_TONE[theme]}
      aria-labelledby={id}
      data-pitch-section="Rates"
    >
      <Card.Header
        start={
          <>
            <h2 id={id} className={cardTitleClasses}>
              {quote ? `Quote for ${pitch!.brandName}` : "Rates"}
            </h2>
            <p className={cardSubtitleClasses}>{subtitle}</p>
          </>
        }
        end={edit ? <EditControl edit={edit} section="rates" /> : undefined}
      />
      <Card.Body>
        <div className={PATTERN_CARD_WELL_CLASS}>
          <PriceLines lines={rates.items} label={pitch ? "Quote" : "Rates"} />
          {rates.addOns.length > 0 ? (
            <>
              <h3 className={PATTERN_SECTION_EYEBROW_CLASS}>Add-ons, priced separately</h3>
              <PriceLines lines={rates.addOns} label="Add-ons" />
            </>
          ) : null}
          {rates.total ? <PriceLines lines={[{ name: "Total", price: rates.total }]} label="Total" /> : null}
        </div>
      </Card.Body>
      <Card.Footer>
        <div className="flex w-full flex-col gap-3">
          <p className={PATTERN_SUPPORTING_CLASS}>
            {rates.note ?? (quote ? `Prices set by ${first} for this pitch.` : `Set by ${first}. Confirmed per project.`)}
          </p>
          {contactEmail ? (
            <Button
              role="primary"
              size="lg"
              className="w-full"
              render={<a href={mailto(contactEmail, pitch ? `${pitch.brandName} × ${first}` : `Collab with ${first}`)} />}
            >
              {action}
            </Button>
          ) : null}
        </div>
      </Card.Footer>
    </Card>
  );
  // Report: the one red rule over the card (WMDS CONSUMING → Kit themes, `border-brand`).
  return theme === "report" ? <div className="border-t-[3px] border-brand">{card}</div> : card;
}

function RatesEmpty({ id, edit }: { id: string; edit: KitEdit }) {
  return (
    <OwnerEmpty
      id={id}
      title="Rates"
      body="Set a price per deliverable. Brands see only the prices you set; the rates card and the Rates from bar appear once you do."
      action={<EditControl edit={edit} section="rates" empty />}
    />
  );
}

function PitchNote({ pitch, first }: { pitch: KitPitch; first: string }) {
  const subtitle = [`From ${first}`, pitch.validUntil ? `valid until ${pitch.validUntil}` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <Card as="section" variant="outlined" shape="rounded" aria-labelledby="pitch" data-pitch-band="">
      <Card.Header
        start={
          <>
            <h2 id="pitch" className={cardTitleClasses}>
              Prepared for {pitch.brandName}
            </h2>
            <p className={cardSubtitleClasses}>{subtitle}</p>
          </>
        }
      />
      {pitch.note ? (
        <Card.Body>
          <div className={PATTERN_CARD_WELL_CLASS}>
            <p className="type-large whitespace-pre-line text-fg">“{pitch.note}”</p>
          </div>
        </Card.Body>
      ) : null}
    </Card>
  );
}

function Sentence(props: Parameters<typeof kitSentence>[0]) {
  return (
    <p
      className="type-display-3 sm:type-display-2 text-pretty text-muted [--font-display-weight:400]"
      data-pitch-section="Reach"
    >
      {kitSentence(props).map((part, index) =>
        typeof part === "string" ? (
          <span key={index}>{part}</span>
        ) : (
          <strong key={index} className="whitespace-nowrap font-normal text-fg in-data-[theme=studio]:font-semibold">
            {part.strong}
          </strong>
        ),
      )}
    </p>
  );
}

const STAT_GRID: Record<1 | 2 | 3, string> = {
  1: "grid-cols-1 md:grid-cols-3",
  2: "grid-cols-2",
  3: "grid-cols-2 md:grid-cols-3",
};

function Numbers({
  followers,
  typicalReach,
  engagementRate,
  typicalSaves,
  postCount,
  followerGain,
  edit,
}: {
  edit: KitEdit | null;
  followers: number;
  typicalReach: number | null;
  engagementRate: number | null;
  typicalSaves: number | null;
  postCount: number;
  followerGain: { value: number; since: string } | null;
}) {
  const count = (1 + (typicalReach != null ? 1 : 0) + (engagementRate != null ? 1 : 0)) as 1 | 2 | 3;
  return (
    <div className="flex flex-col gap-3" data-pitch-section="Stats">
      {edit ? (
        <div>
          <FromInstagram />
        </div>
      ) : null}
      {/*
        Layout grid, not Stat.Group (always 2-up on phones): with three figures, Followers takes the
        full phone row and the other two share the next, so none sits alone; one figure is full width.
      */}
      <div role="group" aria-label="Instagram summary" className={`grid gap-3 ${STAT_GRID[count]}`}>
        <Stat
          className={count === 3 ? "col-span-2 md:col-span-1" : undefined}
          label="Followers"
          value={compactCount(followers)}
          trend={
            followerGain && followerGain.value !== 0
              ? {
                  value: `${followerGain.value > 0 ? "+" : "−"}${Math.abs(followerGain.value).toLocaleString("en-US")}`,
                  direction: followerGain.value > 0 ? "up" : "down",
                  label: `since ${followerGain.since}`,
                }
              : undefined
          }
        />
        {typicalReach != null ? (
          <Stat label="Typical reach" value={compactCount(typicalReach)} context={`Median of ${postCount} posts`} />
        ) : null}
        {engagementRate != null ? (
          <Stat label="Engagement rate" value={formatEngagementRate(engagementRate)} context="Of the people reached" />
        ) : null}
      </div>
      {typicalSaves != null ? (
        <p className={PATTERN_SUPPORTING_CLASS}>
          <span className="tabular-nums text-fg">{compactCount(typicalSaves)}</span> saves on a typical post
        </p>
      ) : null}
    </div>
  );
}

function Audience({
  audience,
  asOf,
  edit,
}: {
  audience: Partial<KitAudience> | null;
  asOf: string | null;
  edit: KitEdit | null;
}) {
  const parts = AUDIENCE_SECTIONS.map((s) => ({ ...s, items: audienceBars(audience?.[s.kind], s.kind) })).filter(
    (s) => s.items.length > 0,
  );
  if (parts.length === 0) {
    return edit ? (
      <OwnerEmpty
        id="audience"
        title="Audience"
        instagram
        body="Shows when Instagram shares your follower demographics (cities, age, countries, gender). Instagram needs 100 or more followers for this."
      />
    ) : null;
  }
  return (
    <SectionCard
      id="audience"
      title="Audience"
      subtitle={asOf ? `Followers, as of ${asOf}` : "Followers"}
      section="Audience"
      end={edit ? <FromInstagram /> : undefined}
    >
      <div className={PATTERN_AUDIENCE_WELL_CLASS}>
        {parts.map((part) => (
          <section key={part.kind} className={PATTERN_AUDIENCE_SECTION_CLASS}>
            <h3 className={PATTERN_SECTION_EYEBROW_CLASS}>{part.title}</h3>
            <Chart.RankedBars aria-label={`Audience by ${part.title.toLowerCase()}`} items={part.items} animate="initial" />
          </section>
        ))}
      </div>
    </SectionCard>
  );
}

const FORMAT: Record<Media["media_type"], string> = { IMAGE: "Photo", VIDEO: "Video", CAROUSEL: "Carousel" };

function postFormat(post: Media): string {
  return post.product_type === "REELS" ? "Reel" : FORMAT[post.media_type];
}

function Posts({
  posts,
  renderPostMenu,
  notice,
  edit,
}: {
  posts: Media[];
  renderPostMenu?: (post: Media, index: number) => ReactNode;
  notice?: string | null;
  edit: KitEdit | null;
}) {
  if (posts.length === 0) {
    return edit ? (
      <OwnerEmpty
        id="posts"
        title="Recent posts"
        instagram
        body="Shows your six most-saved posts from the last 30 days. Post on Instagram, or restore a hidden post below."
      />
    ) : null;
  }
  return (
    <section aria-labelledby="posts" className="flex min-w-0 flex-col gap-4" data-pitch-section="Posts">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="posts" className={cardTitleClasses}>
          Recent posts
        </h2>
        <div className="flex items-center gap-2">
          {edit ? <FromInstagram /> : null}
          <p className={cardSubtitleClasses}>Most saved, last 30 days</p>
        </div>
      </div>
      {notice ? (
        <p className={PATTERN_SUPPORTING_CLASS} role="status">
          {notice}
        </p>
      ) : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {posts.map((post, index) => (
          <li key={post.id} className="min-w-0">
            <Card as="article" variant="outlined" shape="rounded" className="h-full">
              <Card.Header
                start={
                  <p className={PATTERN_SECTION_EYEBROW_CLASS}>
                    {postFormat(post)} · {formatPostedAt(post.posted_at).replace(/, \d{4}$/, "")}
                  </p>
                }
                end={renderPostMenu ? renderPostMenu(post, index) : undefined}
              />
              <Card.Body>
                <img className={PATTERN_POST_IMAGE_CLASS} src={publicObjectUrl(post.r2_key)} alt="" />
              </Card.Body>
              <Card.Footer>
                <p className={PATTERN_SUPPORTING_CLASS}>
                  <span className="tabular-nums text-fg">{compactCount(post.like_count)}</span> likes ·{" "}
                  <span className="tabular-nums text-fg">{compactCount(post.comments_count)}</span> comments
                </p>
              </Card.Footer>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

const monthShort = (d: Date) => d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

function FollowerHistory({ points, edit }: { points: readonly FollowerHistoryPoint[]; edit: KitEdit | null }) {
  if (points.length < 2) {
    return edit ? (
      <OwnerEmpty
        id="growth"
        title="Follower history"
        instagram
        body="Shows after two full months of history. Pitchkit saves your numbers at the end of every month."
      />
    ) : null;
  }
  const config = chartSeriesConfigFromKeys([{ key: "followers", label: "Followers" }]);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const gain = last.followers - first.followers;
  const label = `Followers on the 1st of each month, ${monthShort(first.date)} to ${monthShort(last.date)}: ${points
    .map((p) => compactCount(p.followers))
    .join(", ")}`;
  return (
    <SectionCard
      id="growth"
      title="Follower history"
      subtitle="Followers on the 1st of each month"
      end={edit ? <FromInstagram /> : undefined}
    >
      <div className={PATTERN_CARD_WELL_CLASS}>
        <Chart.Cartesian
          data={points.map((p) => ({ date: p.date, followers: p.followers }))}
          config={config}
          seriesKeys={["followers"]}
          periodKind="month"
          minHeight={PATTERN_PUBLIC_REACH_CHART_MIN_HEIGHT}
          animate="none"
          yDomain="data"
          yTickFormat={(v) => compactCount(v)}
          xTickValues={points.map((p) => p.date)}
          xTickFormat={(d) => d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
          aria-label={label}
        />
        <p className={PATTERN_SUPPORTING_CLASS}>
          {gain >= 0 ? "Up" : "Down"} {Math.abs(gain).toLocaleString("en-US")} since {monthShort(first.date)}. Instagram
          only keeps 90 days, so Pitchkit saves the numbers at the end of every month.
        </p>
      </div>
    </SectionCard>
  );
}

function Brands({ brands, first, edit }: { brands: readonly PastBrand[]; first: string; edit: KitEdit | null }) {
  if (!shouldShowPastBrands(brands)) {
    return edit ? (
      <OwnerEmpty
        id="brands"
        title={`Brands ${first} has worked with`}
        body="Add brands you've worked with, and a short result for each if you have one."
        action={<EditControl edit={edit} section="brands" empty />}
      />
    ) : null;
  }
  return (
    <section aria-labelledby="brands" className="flex min-w-0 flex-col gap-4" data-pitch-section="Brands">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="brands" className={cardTitleClasses}>
          Brands {first} has worked with
        </h2>
        {edit ? <EditControl edit={edit} section="brands" /> : null}
      </div>
      <ul className="flex flex-col gap-3">
        {brands.map((brand) => (
          <li key={brand.id}>
            <Card variant="outlined" shape="rounded">
              <Card.Header start={<BrandLockup brand={brand} />} />
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Checked({
  connectedAt,
  refreshedAt,
  hasHistory,
  hasEngagement,
  ratesBy,
}: {
  connectedAt: string | null;
  refreshedAt: string | null;
  hasHistory: boolean;
  hasEngagement: boolean;
  ratesBy: string | null;
}) {
  const rows: { label: string; value: string }[] = [
    {
      label: "Source",
      value: [
        "Straight from Instagram.",
        connectedAt ? `Connected ${connectedAt}.` : null,
        refreshedAt ? `Last refreshed ${refreshedAt}.` : null,
      ]
        .filter(Boolean)
        .join(" "),
    },
  ];
  if (hasEngagement) {
    rows.push({
      label: "Engagement rate",
      value: "Likes, comments, saves and shares ÷ the people each post reached. Never ÷ followers.",
    });
  }
  if (hasHistory) {
    rows.push({ label: "History", value: "Pitchkit saves the numbers at each month’s close." });
  }
  if (ratesBy) {
    rows.push({ label: "Rates", value: `Set by ${ratesBy}.` });
  }
  return (
    <SectionCard id="checked" title="How these numbers were checked">
      <dl className={`${PATTERN_CARD_WELL_CLASS} sm:grid sm:grid-cols-2 sm:gap-x-6`}>
        {rows.map((row) => (
          <div key={row.label} className="flex flex-col gap-1">
            <dt className={PATTERN_SECTION_EYEBROW_CLASS}>{row.label}</dt>
            <dd className="type-body text-fg">{row.value}</dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}

function Contact({
  email,
  first,
  replyNote,
  subject,
  edit,
}: {
  email: string;
  first: string;
  replyNote: string | null;
  subject: string;
  edit: KitEdit | null;
}) {
  return (
    <SectionCard
      id="contact"
      title={`Work with ${first}`}
      subtitle={replyNote}
      section="Contact"
      end={edit ? <EditControl edit={edit} section="contact" /> : undefined}
      footer={
        <Button role="secondary" size="lg" render={<a href={mailto(email, subject)} />}>
          Email {first}
        </Button>
      }
    >
      <div className={PATTERN_CARD_WELL_CLASS}>
        <p className="type-body break-all text-fg">{email}</p>
      </div>
    </SectionCard>
  );
}

function CreateBand() {
  return (
    <Card variant="outlined" shape="rounded" bodyTerminal>
      <Card.Header start={<h2 className={cardTitleClasses}>Create your Pitchkit</h2>} />
      <Card.Body>
        <div className={`${PATTERN_CARD_WELL_CLASS} sm:flex-row sm:items-center sm:justify-between`}>
          <p className={PATTERN_SUPPORTING_CLASS}>Turn your Instagram into a shareable media kit.</p>
          <form action="/auth/instagram" method="post">
            <Button type="submit" role="primary">
              Continue with Instagram
            </Button>
          </form>
        </div>
      </Card.Body>
    </Card>
  );
}

function latestStamp(posts: Media[]): string | null {
  let latest: string | null = null;
  for (const post of posts) {
    const stamp = post.insights_fetched_at ?? post.fetched_at;
    if (stamp && (!latest || stamp > latest)) latest = stamp;
  }
  return latest;
}

/**
 * Public kit and pitch page, Product Designer's profile layout
 * (`files/pitchkit/profile/`, V1-PLAN-2026-12 §3 "Public kit layout").
 * Desktop: identity + rates card (sticky when the window is tall enough) on the
 * left 4 of 12 columns; the sentence, numbers and sections on the right 8.
 * Phone: identity, sentence, numbers, rates card inline, then the rest, with a
 * fixed bar for rates and email. Theme = the page's WMDS `data-theme`.
 */
export function KitProfileLayout({
  user,
  posts,
  engagementRate,
  typicalReach,
  typicalSaves,
  hasInsights,
  audience = null,
  intro,
  pastBrands,
  theme,
  followerHistory = [],
  extras = {},
  pitch = null,
  showCreateBand = false,
  footnote = null,
  mode = "public",
  renderPostMenu,
  postNotice = null,
  edit = null,
}: KitProfileLayoutProps) {
  const isOwner = mode === "owner" || edit != null;
  const identity = creatorIdentityFromUser(user);
  const first = firstName(identity.displayName, identity.handle);
  const shownEngagement = hasInsights ? engagementRate : null;
  const shownReach = hasInsights ? typicalReach : null;
  const shownSaves = hasInsights ? typicalSaves : null;
  const rates = hasRates(extras.rates) ? extras.rates : null;
  const email = extras.contactEmail?.trim() || null;
  const subject = pitch ? `${pitch.brandName} × ${first}` : `Collab with ${first}`;
  const firstPoint = followerHistory[0];
  const lastPoint = followerHistory[followerHistory.length - 1];
  const followerGain =
    firstPoint && lastPoint && followerHistory.length >= 2
      ? { value: lastPoint.followers - firstPoint.followers, since: monthShort(firstPoint.date) }
      : null;
  const showBar = !isOwner && (rates != null || email != null);

  return (
    <>
      <aside className="col-span-full flex min-w-0 flex-col gap-6 lg:col-span-4">
        <Identity user={user} intro={intro} extras={extras} edit={edit} />
        {rates ? (
          // Only the rates card sticks, and only when the window is tall enough to show all of it.
          <div className="hidden lg:block lg:top-6 lg:[@media(min-height:740px)]:sticky">
            <RatesCard id="rates" rates={rates} theme={theme} pitch={pitch} first={first} contactEmail={email} edit={edit} />
          </div>
        ) : edit ? (
          <div className="hidden lg:block">
            <RatesEmpty id="rates" edit={edit} />
          </div>
        ) : null}
      </aside>

      <div className="col-span-full mt-8 flex min-w-0 flex-col gap-6 lg:col-span-8 lg:mt-0 lg:pl-6">
        {pitch ? <PitchNote pitch={pitch} first={first} /> : null}
        <Sentence
          name={first}
          followers={user.followers}
          typicalReach={shownReach}
          nonFollowerReachPercent={hasInsights ? extras.nonFollowerReachPercent : null}
          audience={audience}
        />
        <Numbers
          followers={user.followers}
          typicalReach={shownReach}
          engagementRate={shownEngagement}
          typicalSaves={shownSaves}
          postCount={posts.filter((p) => p.reach != null).length}
          followerGain={followerGain}
          edit={edit}
        />
        {rates ? (
          <div className="lg:hidden">
            <RatesCard
              id="rates-phone"
              rates={rates}
              theme={theme}
              pitch={pitch}
              first={first}
              contactEmail={email}
              edit={edit}
            />
          </div>
        ) : edit ? (
          <div className="lg:hidden">
            <RatesEmpty id="rates-phone" edit={edit} />
          </div>
        ) : null}
        <Audience audience={audience} asOf={formatKitDate(latestStamp(posts))} edit={edit} />
        <Posts posts={posts} renderPostMenu={renderPostMenu} notice={postNotice} edit={edit} />
        <FollowerHistory points={followerHistory} edit={edit} />
        <Brands brands={pastBrands} first={first} edit={edit} />
        <Checked
          connectedAt={formatKitDate(user.connected_at)}
          refreshedAt={formatKitDate(latestStamp(posts))}
          hasHistory={followerHistory.length >= 2}
          hasEngagement={shownEngagement != null}
          ratesBy={rates ? first : null}
        />
        {email ? (
          <Contact email={email} first={first} replyNote={extras.replyNote ?? null} subject={subject} edit={edit} />
        ) : edit ? (
          <OwnerEmpty
            id="contact"
            title={`Work with ${first}`}
            body="Add the email brands should write to. It shows here and on the Email button."
            action={<EditControl edit={edit} section="contact" empty />}
          />
        ) : null}
        {footnote}
        {showCreateBand && !isOwner ? <CreateBand /> : null}
        {isOwner ? null : (
          <p className={PATTERN_SUPPORTING_CLASS}>
            Media kit by <TextLink href="/">Pitchkit</TextLink>
          </p>
        )}
      </div>

      {showBar ? (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-4 px-4 pt-3">
            {rates ? (
              <TextLink href="#rates-phone">
                {pitch && rates.quote && rates.total ? `Quote ${rates.total}` : rates.from ? `Rates from ${rates.from}` : "Rates"}
              </TextLink>
            ) : (
              <span />
            )}
            {email ? (
              <Button role="primary" size="lg" render={<a href={mailto(email, subject)} />}>
                {pitch ? `Reply to ${first}` : `Email ${first}`}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
