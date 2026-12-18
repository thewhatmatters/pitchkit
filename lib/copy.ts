/** disclosure_version = 1 — show before Continue with Instagram. */
export const DISCLOSURE =
  "We use your Instagram profile, public posts and Insights only to build your media kit. We don’t read DMs, who you follow, or unfollowers. Deleting your account erases your kit and the copies we\u00a0stored.";

export const PROFESSIONAL_NOTE =
  "Pitchkit works with Instagram Professional accounts (Business or Creator).";

export const PERSONAL_FAIL =
  "Pitchkit works with Instagram Professional accounts (Business or Creator). In Instagram, switch to Professional, then try again.";

export const PERSIST_FAIL =
  "We could not save your Instagram connection. Try Continue with Instagram again.";

export const OAUTH_STATE_FAIL =
  "That Instagram sign-in expired. Try Continue with Instagram again.";

export const OAUTH_EXCHANGE_FAIL =
  "Instagram did not finish signing you in. Try Continue with Instagram again.";

export const OAUTH_ME_FAIL =
  "We could not read your Instagram profile. Try Continue with Instagram again.";

export const OAUTH_POLL_FAIL =
  "We could not load Instagram Insights. Try Continue with Instagram again.";

/** Legacy `?error=oauth_account` links (before the two refusal reasons got their own codes). */
export const OAUTH_ACCOUNT_FAIL =
  "That Instagram account can’t be connected here. It is already on another Pitchkit account, or a different Instagram is still connected to this one.";

/**
 * A refused connect, as an error Notice: title, body, and (taken only) the lead-in before the
 * support address link. Never names or describes the other account; `handle` is the refused
 * Instagram's own username, already sanitised (`sanitizeIgHandle`).
 */
export type RefusalNoticeCopy = { title: string; body: string; supportLead: string | null };

/**
 * `oauth_account_taken`: that Instagram is on (or parked by) another Pitchkit account. Connecting it
 * again can never work here, so the copy says what to do instead. Shown in the Connect dialog.
 */
export function takenRefusalCopy(handle: string | null): RefusalNoticeCopy {
  return {
    title: handle ? `@${handle} is already on another Pitchkit account` : "That Instagram is already on another Pitchkit account",
    body: "It can’t be connected to this one. To connect a different Instagram, switch accounts in the Instagram app first.",
    supportLead: handle ? `If @${handle} is yours, email` : "If it’s yours, email",
  };
}
export const CONNECT_REFUSED_TAKEN_ACTION = "Connect a different Instagram";

/**
 * `oauth_account_connected`: this account already has a (different) Instagram connected. Lands on
 * Account settings (`/settings?error=…`), where the body says "below"; anywhere else it names
 * Account settings.
 */
export function connectedRefusalCopy(handle: string | null, onSettings: boolean): RefusalNoticeCopy {
  const target = handle ? `@${handle}` : "it";
  return {
    title: handle ? `@${handle} wasn’t connected` : "That Instagram wasn’t connected",
    body: onSettings
      ? `This Pitchkit account already has an Instagram connected. Disconnect it below first, then connect ${target}.`
      : `This Pitchkit account already has an Instagram connected. Disconnect it in Account settings first, then connect ${target}.`,
    supportLead: null,
  };
}

/** One line for plain-text places (the no-JS card, the Instagram-login landing). */
export function refusalNoticeText(copy: RefusalNoticeCopy): string {
  const lead = copy.supportLead ? ` ${copy.supportLead} ${SUPPORT_EMAIL}.` : "";
  return `${copy.title}. ${copy.body}${lead}`;
}

/** The Notice on Account settings for `?error=oauth_account_connected`; null for anything else. */
export function settingsRefusalCopy(error: string | undefined, handle: string | null): RefusalNoticeCopy | null {
  return error === "oauth_account_connected" ? connectedRefusalCopy(handle, true) : null;
}

export const EMAIL_OFF_FAIL = "Email sign-in is not available yet.";
export const EMAIL_INVALID_FAIL = "Enter a valid email address.";
export const EMAIL_RATE_FAIL = "Too many codes sent. Wait a minute, then try again.";
/**
 * Too many wrong codes (the verify limit, not the send limit): the same words as Change email's
 * `CHANGE_EMAIL_TRIES`, plus when a new code will be accepted (the limit is per address for 15 minutes,
 * so a new code sent sooner would be refused too).
 */
export function signInTriesCopy(time: string | null): string {
  return time ? `Too many tries. Send a new code after ${time}.` : "Too many tries. Wait 15 minutes, then send a new code.";
}
export const EMAIL_TRIES_FAIL = signInTriesCopy(null);
export const EMAIL_SEND_FAIL = "We could not send your code. Try again.";
export const EMAIL_CODE_FAIL = "That code didn’t work or has expired. Send a new one.";
export const EMAIL_DEVICE_FAIL =
  "Open the sign-in link in the browser where you asked for it, or enter the 6-digit code.";
export const EMAIL_ACCOUNT_FAIL = "We could not open your account. Try again.";

/** Sign-in page (Product Designer's sample-kit sign-in, fixes 4 + 5). */
export const SIGN_IN_HEADLINE = "A media kit that keeps itself up to date.";
export const SIGN_IN_SUPPORTING =
  "Pitchkit reads your Instagram Insights every day, so brands see your real reach, audience and rates on one link.";
/** Phones: the same promise, shorter. */
export const SIGN_IN_SUPPORTING_PHONE =
  "Brands see your real reach, audience and rates on one link, updated from Instagram every day.";
export const EMAIL_SIGNIN_NOTE = "We’ll send a 6-digit code and a sign-in link. No password.";
export const EMAIL_PLACEHOLDER = "you@example.com";
export const SAMPLE_KIT_NOTE = "Sample kit. Yours fills in once Instagram is connected.";
/** Public kit footer and the missing-kit page (fixes 3 + 20): a link to the sign-in page. */
export const MAKE_YOUR_OWN_KIT = "Make your own kit";

/**
 * SAMPLE: the illustrative kit beside the sign-in form. Invented creator and numbers, labelled
 * "Sample kit" on the page; never shown as a real creator's data.
 */
export const SIGN_IN_SAMPLE = {
  name: "Noor Haddad",
  byline: "@noor.eats · Austin, Texas",
  badge: "Live from Instagram",
  sentence: "A typical post reaches 11.2K people, and 71% of them don’t follow yet.",
  stats: [
    { label: "Followers", value: "18.4K" },
    { label: "Typical reach", value: "11.2K" },
    { label: "Engagement rate", value: "6.1%" },
  ],
  posts: [
    { src: "/sample/post-1.jpg", alt: "Tacos with lime and chickpeas" },
    { src: "/sample/post-2.jpg", alt: "Rice bowl with lemon and herbs" },
    { src: "/sample/post-3.jpg", alt: "Salad with red onion and carrot" },
  ],
  rates: "Rates from $180",
  email: "Email Noor",
} as const;
export const EMAIL_CODE_PROMPT = "Enter the 6-digit code we emailed you, or open the link in that email.";
/** Sign-in code step (Product Designer, Wonder "01b Sign-in code step"). */
export const EMAIL_SEND_ACTION = "Email me a code";
export const EMAIL_SENDING = "Sending your code…";
export const CODE_STEP_TITLE = "Check your email";
export const CODE_STEP_SENT_TO = "We sent a 6-digit code to";
export const CODE_STEP_CHANGE_EMAIL = "Use a different email";
export const CODE_STEP_LABEL = "Sign-in code";
export const CODE_STEP_INPUT_LABEL = "Sign-in code, 6 digits";
export const CODE_STEP_SUBMIT = "Sign in";
export const CODE_STEP_VERIFYING = "Signing in…";
export const CODE_STEP_HINT =
  "You can also open the sign-in link in that email. Didn’t get it? Check your spam folder.";
export const CODE_STEP_WRONG = "That code didn’t match. Check the 6 digits and try again.";
export const CODE_STEP_EXPIRED = "This code has expired. We can send you a new one.";
export const CODE_STEP_SEND_NEW = "Send a new code";
export const CODE_STEP_VERIFY_FAIL = "We could not check your code. Try again.";
export const RESEND_CODE = "Resend code";
export const RESEND_SENDING = "Sending…";
export const RESEND_READY_ANNOUNCEMENT = "You can resend the code now.";
/** "Resend code in 0:58" (`time` is WMDS ResendButton's formatted wait). */
export function resendCountdownLabel(time: string): string {
  return `Resend code in ${time}`;
}
/** "Resend code in 0:58". */
export function resendCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return resendCountdownLabel(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
}
export function codeResent(email: string): string {
  return `New code sent to ${email}.`;
}
/** `time` is a formatted clock time ("3:40 PM"), or null when the server doesn't know the reset. */
export function sendLimitNotice(time: string | null): string {
  return `You’ve asked for 5 codes in the last hour. Use the newest code or sign-in link we sent, or ask for another ${
    time ? `after ${time}` : "in about an hour"
  }.`;
}
export function resendAvailable(time: string | null): string {
  return time ? `Resend available at ${time}` : "Resend available in about an hour";
}
export const EMAIL_CONFIRM_PROMPT = "Finish signing in to Pitchkit.";
export const EMAIL_SIGNING_IN = "Signing you in…";
export const EMAIL_ACCOUNT_DELETE_LINE =
  "Deletes your Pitchkit account and the email we keep for sign-in.";
export const CONNECT_INSTAGRAM_PROMPT = "Connect Instagram to build your live media kit.";
/** Connect step Dialog title (signed in by email, Instagram not connected). */
export const CONNECT_INSTAGRAM_TITLE = "Connect Instagram";
/** Continue with Instagram while the form posts. */
export const CONNECT_INSTAGRAM_PENDING = "Opening Instagram…";

/** Restyled Connect Instagram dialog (Product Designer, Wonder "02b Connect Instagram dialog", 2026-12-11). */
export const CONNECT_DIALOG_TITLE = "Build your live media kit";
export const CONNECT_DIALOG_SUBTITLE =
  "Connect Instagram once and Pitchkit keeps your numbers, audience and best posts up to date.";
/** Benefit carousel: `aria-label`, slide titles and bodies (`phoneBody` replaces `body` on phones). */
export const CONNECT_CAROUSEL_LABEL = "What you get";
export const CONNECT_CAROUSEL_PREV = "Previous slide";
export const CONNECT_CAROUSEL_NEXT = "Next slide";
export const CONNECT_SLIDES = [
  {
    title: "Your numbers, live",
    body: "Followers, reach and engagement refresh on their own, so brands never see old stats.",
    phoneBody: "Followers, reach and engagement refresh on their own.",
  },
  {
    title: "Rates beside your numbers",
    body: "Set your prices once. Brands see them right next to your stats.",
    phoneBody: "Set your prices once. Brands see them right next to your stats.",
  },
  {
    title: "One link per pitch",
    body: "Send each brand a link to your kit with the offer you made them.",
    phoneBody: "Send each brand a link to your kit with the offer you made them.",
  },
] as const;
/** "1 of 3": the slide label and the visible counter. */
export function connectSlideLabel(index: number, total: number): string {
  return `${index + 1} of ${total}`;
}
/**
 * Decorative slide art (`aria-hidden`): sample creator, rates and pitches. Same invented creator,
 * byline and headline numbers as `SIGN_IN_SAMPLE` / `LANDING_SAMPLE` (one sample creator across
 * sign-in and Connect; cities as the landing's audience).
 */
export const CONNECT_SLIDE_ART = {
  creator: { name: SIGN_IN_SAMPLE.name, handle: SIGN_IN_SAMPLE.byline },
  stats: [
    { value: "18.4K", label: "Followers" },
    { value: "6.1%", label: "Engagement" },
    { value: "11.2K", label: "Typical reach" },
  ],
  cities: [
    { name: "Austin", share: "33%", bar: 80 },
    { name: "Houston", share: "12%", bar: 29 },
    { name: "Dallas", share: "9%", bar: 22 },
  ],
  updated: "Updated today",
  ratesTitle: "Rates",
  rates: [
    { name: "Reel", price: "$650" },
    { name: "Feed post", price: "$420" },
    { name: "Story set of 3", price: "$280" },
    { name: "Reel + 3 stories", price: "$840" },
  ],
  pitches: [
    { brand: "Juniper Oat Co.", offer: "Reel + 3 stories · $840", status: "Sent today" },
    { brand: "Sample Supply Co.", offer: "Feed post · $420", status: "Sent Dec 4" },
    { brand: "Sample Coffee Co.", offer: "Reel · $650", status: "Draft" },
  ],
} as const;
/** Platform list row: the visible label is "Connect"; the accessible name is "Connect Instagram". */
export const CONNECT_PLATFORMS_LABEL = "Platforms";
export const CONNECT_PLATFORM_INSTAGRAM = "Instagram";
export const CONNECT_ACTION = "Connect";
export const SIGNED_IN_AS = "Signed in as";
/** Links pill under the connect dialog (outside the panel). */
export const DELETE_YOUR_DATA_LINK = "Delete your data";
/** "Last updated" date on /privacy and /terms. Change it with every edit to either page. */
export const LEGAL_UPDATED = "18 December 2026";
export const FOOTER_TERMS = "Terms";
/** Connect dialog: the Privacy link under the disclosure (the pill outside the panel is gone). */
export const CONNECT_PRIVACY_LINK = "Privacy policy";

/** `/delete` for a signed-in creator: type-to-confirm word. Email-only accounts type their email (or DELETE). */
/** `/delete`: text link back to sign-in, above the card. */
export const BACK_ACTION = "Back";
export const DELETE_PAGE_FALLBACK_WORD = "DELETE";
export const DELETE_PAGE_SIGNED_OUT =
  "Sign in to Pitchkit, then come back to this page to delete your account. You can also open Account from your avatar menu and choose Delete account under Danger zone.";
/** Email-only account (signed in by email, no Instagram yet) types its email, or DELETE without one. */
export function emailAccountConfirmWord(email: string | null | undefined): string {
  const trimmed = email?.trim() ?? "";
  return trimmed === "" ? DELETE_PAGE_FALLBACK_WORD : trimmed;
}
export const EMAIL_ACCOUNT_DELETE_CONFIRM =
  "We erase your Pitchkit account and the email we keep for sign-in. You haven't connected Instagram, so there's no kit to remove. This can't be undone.";

/** disclosure_version = 2 — email sign-in, Instagram as a connection. */
export const DISCLOSURE_V2 =
  "We use your email to sign you in. We use your Instagram profile, public posts and Insights only to build your media kit and keep its history. We don’t read DMs, who you follow, or unfollowers. Deleting your account erases your kit and the copies we\u00a0stored.";

/** OAuth errors name "Continue with Instagram"; the Connect dialog's button says Connect. */
const CONTINUE_RETRY = "Try Continue with Instagram again.";
export const CONNECT_DIALOG_RETRY = "Press Connect to try again.";

/**
 * `oauth_cancelled`: the person cancelled on Instagram's permission page (`error=access_denied`,
 * `error_reason=user_denied`). Not an error: a neutral note on the Connect dialog (or in Account
 * settings after a Reconnect), announced politely. Product Designer to confirm the words.
 */
export const CONNECT_CANCELLED_NOTE = "Instagram wasn’t connected. Try again when you’re\u00a0ready.";
export function connectCancelledNote(error: string | undefined): string | null {
  return error === "oauth_cancelled" ? CONNECT_CANCELLED_NOTE : null;
}
/**
 * Account settings after a cancelled Reconnect: the note sits above the "Connected" card, so it says
 * the Instagram is still connected (Product Designer, PR #104). It follows the real state: if the kit
 * is not connected, it falls back to the Connect dialog's words.
 */
export const RECONNECT_CANCELLED_NOTE = "Reconnect cancelled. Your Instagram is still\u00a0connected.";
export function settingsCancelledNote(error: string | undefined, connected: boolean): string | null {
  if (error !== "oauth_cancelled") return null;
  return connected ? RECONNECT_CANCELLED_NOTE : CONNECT_CANCELLED_NOTE;
}

/** A refused connect on the Connect Instagram dialog: the Notice that replaces the carousel, and the button label. */
export type ConnectRefusalCopy = RefusalNoticeCopy & { action: string };

/**
 * The refusal the Connect dialog shows: only `oauth_account_taken`. (`oauth_account_connected` lands on
 * Account settings: an account with a connected Instagram never sees this dialog.) Null otherwise.
 */
export function connectRefusalCopy(error: string | undefined, handle: string | null): ConnectRefusalCopy | null {
  return error === "oauth_account_taken" ? { ...takenRefusalCopy(handle), action: CONNECT_REFUSED_TAKEN_ACTION } : null;
}

/**
 * `landingErrorCopy` for the Connect Instagram dialog (and its no-JS card): the retry line names its
 * Connect button; the taken refusal is the Notice as one line. `oauth_account_connected` shows nothing
 * here (that account has no connected Instagram, so the reason no longer holds).
 */
export function connectDialogErrorCopy(error: string | undefined, handle: string | null = null): string | null {
  const refusal = connectRefusalCopy(error, handle);
  if (refusal) return refusalNoticeText(refusal);
  // Not an error: the cancel note is its own neutral Notice (`connectCancelledNote`), not the row's error line.
  if (error === "oauth_account_connected" || error === "oauth_cancelled") return null;
  const copy = landingErrorCopy(error);
  return copy?.endsWith(CONTINUE_RETRY) ? `${copy.slice(0, -CONTINUE_RETRY.length)}${CONNECT_DIALOG_RETRY}` : copy;
}

export function landingErrorCopy(error: string | undefined, handle: string | null = null): string | null {
  switch (error) {
    case "oauth_account":
      return OAUTH_ACCOUNT_FAIL;
    case "oauth_account_taken":
      return refusalNoticeText(takenRefusalCopy(handle));
    case "oauth_account_connected":
      return refusalNoticeText(connectedRefusalCopy(handle, false));
    case "email_off":
      return EMAIL_OFF_FAIL;
    case "email_invalid":
      return EMAIL_INVALID_FAIL;
    case "email_rate":
      return EMAIL_RATE_FAIL;
    case "email_tries":
      return EMAIL_TRIES_FAIL;
    case "email_send":
      return EMAIL_SEND_FAIL;
    case "email_code":
      return EMAIL_CODE_FAIL;
    case "email_expired":
      return CODE_STEP_EXPIRED;
    case "email_verify":
      return CODE_STEP_VERIFY_FAIL;
    case "email_account":
      return EMAIL_ACCOUNT_FAIL;
    case "email_origin":
      return EMAIL_SEND_FAIL;
    case "email_device":
      return EMAIL_DEVICE_FAIL;
    case "personal":
      return PERSONAL_FAIL;
    case "persist":
      return PERSIST_FAIL;
    case "oauth_state":
      return OAUTH_STATE_FAIL;
    case "oauth_exchange":
      return OAUTH_EXCHANGE_FAIL;
    case "oauth_me":
      return OAUTH_ME_FAIL;
    case "oauth_poll":
      return OAUTH_POLL_FAIL;
    case "oauth_cancelled":
      return CONNECT_CANCELLED_NOTE;
    default:
      return null;
  }
}

/** Support and security contact on every page (forwards to Randy). */
export const SUPPORT_EMAIL = "support@pitchkit.app";

export const EMPTY_GRID = "Pulling your grid…";


/** Account settings Delete confirm — RE memo, Pattern — account settings (owner). */
export const DELETE_ACCOUNT_TITLE = "Delete your Pitchkit account?";
export const DELETE_ACCOUNT_CONFIRM =
  "Your kit link stops working right away, so anyone you've sent it to will see it's gone. We erase your account and all the Instagram data we stored. Your Instagram account itself isn't touched. This can't be\u00a0undone.";
/** Field label is "Type @handle to confirm" with the handle in bold. */
export const DELETE_ACCOUNT_TYPE_PREFIX = "Type ";
export const DELETE_ACCOUNT_TYPE_SUFFIX = " to confirm";
export const DELETE_ACCOUNT_CANCEL = "Cancel";
export const DELETE_ACCOUNT_ACTION = "Delete account";
export const DELETE_ACCOUNT_TRIGGER = "Delete account…";
/** Trimmed, optional leading @, case-insensitive. */
export function deleteConfirmMatches(typed: string, handle: string): boolean {
  const norm = (v: string) => v.trim().replace(/^@/, "").toLowerCase();
  return norm(handle) !== "" && norm(typed) === norm(handle);
}

export const DANGER_ZONE_CAPTION = "Danger zone";
export const DANGER_ZONE_LINE = "Permanently delete your Pitchkit account and\u00a0kit.";
export const ACCOUNT_DELETED_TOAST = "Your account was deleted.";
export const SIGN_OUT_ACTION = "Sign out";

export const ACCOUNT_MENU_LABEL = "My account";
export const ACCOUNT_SETTINGS_ACTION = "Account settings";
export const RECONNECT_INSTAGRAM_ACTION = "Reconnect Instagram";
/** Settings card action row: the card title already says Instagram. */
export const RECONNECT_ACTION = "Reconnect";

/**
 * Disconnect Instagram, keep the account (Product Designer, Wonder "08 Account and delete",
 * row at y=2200). Reversible, so neutral in settings; destructive only on the confirm button.
 */
export const DISCONNECT_INSTAGRAM_TRIGGER = "Disconnect Instagram…";
export const DISCONNECT_INSTAGRAM_TITLE = "Disconnect Instagram?";
export function disconnectInstagramDescription(handle: string): string {
  return `Pitchkit stops updating from @${handle} and your public kit goes offline until you connect\u00a0again.`;
}
/** Title + one line each; phones show titles only. Row 1 quotes the real missing-kit title (`app/not-found.tsx`). */
export function disconnectConsequences(handle: string): { title: string; body: string }[] {
  return [
    { title: "Your kit link goes offline", body: `Anyone opening /k/${handle} sees “Not found.”` },
    { title: "Updates stop", body: "No more refreshes, and we delete the Instagram access we\u00a0stored." },
    { title: "Your history is kept", body: "Connect the same account again and it picks up where it left off. A different account starts its own\u00a0kit." },
  ];
}
/**
 * Instagram API with Instagram Login documents no permission-revoke endpoint (only authorize,
 * access_token, and refresh), so we can't remove Pitchkit from Instagram for them.
 */
export const DISCONNECT_META_NOTE =
  "To remove Pitchkit from Instagram too, open Instagram › Settings › Website permissions › Apps and\u00a0websites.";
export const DISCONNECT_DELETE_INSTEAD_PREFIX = "Want to erase everything instead? Use ";
export const DISCONNECT_DELETE_INSTEAD_LINK = "Delete account";
export const DISCONNECT_KEEP = "Keep connected";
export const DISCONNECT_ACTION = "Disconnect Instagram";
export const DISCONNECT_PENDING = "Disconnecting…";
export const DISCONNECT_ERROR = "Couldn’t disconnect. Nothing changed. Try\u00a0again.";

/** Connect screen, returning variant (after a disconnect). */
export const RECONNECT_DIALOG_TITLE = "Connect Instagram to bring your kit back";
export function reconnectDialogSubtitle(handle: string): string {
  return `Your history is saved. Connect @${handle} again and Pitchkit picks up where it left off, or connect a different account to start a new\u00a0kit.`;
}
export const DISCONNECTED_NOTICE_TITLE = "Instagram disconnected";
export const DISCONNECTED_NOTICE_BODY = "Your kit link is offline and updates have stopped. Your history is\u00a0kept.";

export const PITCHKIT_OWNER_TITLE = "Your Pitchkit";
export const PITCHKIT_OWNER_SUPPORTING = "Edit what brands see on your public kit.";

/** Quiet demo honesty — under Continue, not in the hero. */
export const DEMO_SESSION_NOTE = "Opens the demo Insights session.";

/** Quiet Insights cue — cookie-gated page. Do not shout at brands. */
export const INSIGHTS_PRIVATE = "Private to you";

/** Insights toasts — WMDS Toast Pattern requires title + description. */
export const TOAST_KIT_COPIED_TITLE = "Kit link copied";
export const TOAST_KIT_COPIED_DESCRIPTION = "The public kit URL is ready to paste.";
export const TOAST_KIT_COPY_FAILED_TITLE = "Could not copy the kit link";
export const TOAST_KIT_COPY_FAILED_DESCRIPTION =
  "Copy the URL from the page, or try Share kit again.";
export const TOAST_POST_HIDDEN_TITLE = "Post hidden from kit";
export const TOAST_POST_HIDDEN_DESCRIPTION = "It no longer appears in the shareable Pitchkit.";
export const TOAST_POST_RESTORED_TITLE = "Post restored to kit";
export const TOAST_POST_RESTORED_DESCRIPTION = "It appears in the shareable Pitchkit again.";
export const TOAST_HIDE_FAILED_TITLE = "Could not hide this post";
export const TOAST_RESTORE_FAILED_TITLE = "Could not restore this post";
export const TOAST_KIT_PROFILE_FAILED_TITLE = "Could not save kit profile";
export const TOAST_KIT_PROFILE_FAILED_DESCRIPTION =
  "Intro, past brands, or theme could not be stored. Try again.";
export const TOAST_THEME_SAVED_TITLE = "Theme saved";
export const TOAST_KIT_SAVED_TITLE = "Saved";
export const TOAST_KIT_SAVED_DESCRIPTION = "Brands see the change on your public kit and pitch links.";
export function toastThemeSavedDescription(theme: string): string {
  return `Your public kit and pitch links now use ${theme}.`;
}

/**
 * Owner PitchKit banner when the kit has no contact email. An email account is offered its sign-in
 * email (one confirm; nothing is saved until they press it, because brands see it). Legacy
 * Instagram-only sessions have no sign-in email and keep the plain "Add your email" banner.
 */
export const CONTACT_MISSING_TITLE = "Brands can’t reach you yet";
export const CONTACT_MISSING_BODY =
  "Add a contact email so your kit gets a Work with button. Rates, brands and your growth chart are optional.";
export const CONTACT_MISSING_ACTION = "Add your email";
export function contactOfferBody(email: string): string {
  return `Use the email you sign in with? Brands will see ${email} on your public kit and pitch links.`;
}
export function contactOfferUse(email: string): string {
  return `Use ${email}`;
}
export const CONTACT_OFFER_OTHER = "Use a different email";
export const CONTACT_OFFER_SAVING = "Saving…";
export const TOAST_CONTACT_ADDED_TITLE = "Contact email added";
export function toastContactAddedDescription(email: string): string {
  return `Brands can now email ${email} from your kit.`;
}

/** State — insufficient reach data (`examples-pitchkit--insufficient-reach-data`). */
export const REACH_INSUFFICIENT_TITLE = "No reach data yet";
export const REACH_INSUFFICIENT_BODY = "Instagram hasn’t sent any daily numbers yet.";

/** Chart.Cartesian hatch + insufficient empty-well Badge (`examples-pitchkit--insufficient-*-data`). */
export const REACH_NO_DATA_LABEL = "No data";

/** State — insufficient audience data (`examples-pitchkit--insufficient-audience-data`). */
export const AUDIENCE_INSUFFICIENT_TITLE = "No audience data yet";
export const AUDIENCE_INSUFFICIENT_BODY =
  "Connect Instagram Insights demographics when available.";


/**
 * Landing page `/` for signed-out visitors (Product Designer's "00b Landing page", Hero A, Wonder
 * PitchKit file; Randy chose A on 2026-12-12). Pricing per Randy 2026-12-12: the kit is free with
 * 1 month of history; Pro is $9 a month with full history, rates and pitch links.
 */
export const LANDING_TITLE = "Pitchkit · Media kits that update themselves";
export const LANDING_DESCRIPTION =
  "Pitchkit reads your Instagram Insights every day and turns them into a live media kit, suggested rates and a pitch link for every brand.";
export const LANDING_SKIP = "Skip to content";
export const LANDING_CTA = "Make my free kit";
export const LANDING_SIGN_IN = "Sign in";
export const LANDING_SEE_LIVE_KIT = "See a live kit";
/** The live sample kit "See a live kit" opens (seed demo; PD's note: needs a real public demo kit). */
export const LANDING_LIVE_KIT_PATH = "/k/demo";
export const LANDING_NAV = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#rates", label: "Rates" },
  { href: "#pricing", label: "Pricing" },
  { href: LANDING_LIVE_KIT_PATH, label: "Live kit" },
] as const;
export const LANDING_HERO = {
  eyebrow: "Media kits that update themselves",
  headline: "Pitch brands the numbers they actually buy.",
  supporting:
    "Pitchkit reads your Instagram Insights every day and turns them into a live media kit, rates priced from your real reach, and a pitch link for every brand.",
  finePrint: "Free kit · No card · Instagram Professional accounts",
} as const;
export const LANDING_WHY = {
  eyebrow: "Why a live kit",
  lead: "Brands don’t pay for followers.",
  rest: "They pay for the people a post reaches and what those people do next. A PDF from March can’t show that. Your kit can, every morning.",
  facts: [
    { value: "Daily", label: "Your kit refreshes from Instagram Insights every morning" },
    { value: "1 link", label: "One live link replaces the PDF you resend each season" },
    { value: "0 DMs read", label: "Public posts and Insights only. Never DMs or who you follow" },
  ],
} as const;
export const LANDING_HOW = {
  eyebrow: "How it works",
  heading: "From Insights to a booked post in three moves.",
  intro: "No templates to fill in. Connect once and the kit writes itself from what your posts actually did.",
  steps: [
    {
      title: "Connect Instagram",
      body: "Sign in with your email, then connect a Professional account. Pitchkit reads public posts and Insights, nothing else.",
      pro: false,
    },
    {
      title: "Your kit writes itself",
      body: "Reach, engagement, audience and your best posts, in plain sentences a brand manager reads in ten seconds. Free, forever.",
      pro: false,
    },
    {
      title: "Price it, pitch it",
      body: "Rates suggested from your real reach, and a link for each brand that opens your kit with the offer you made them.",
      pro: true,
    },
  ],
} as const;
export const LANDING_PRO_BADGE = "Pro";
export const LANDING_RATES = {
  eyebrow: "Data-backed rates · Pro",
  /** Then the sample Reel range (lib/landing-sample.ts), kept on one line. */
  heading: "What’s a Reel worth? Your reach says",
  headingRange: (range: string) => `${range}.`,
  /**
   * Product Designer, 2026-12-17: reach sets the range (lib/rate-model.ts `rateRange`); Engagement rate
   * only says where in it to start (`engagementGuidance`), never changes the numbers.
   */
  body: "Pitchkit suggests a range for each format from your typical reach. Your engagement rate shows where in the range to start.",
  /** Rates card: the guidance row under the inputs (Typical Reel reach, Priced at). */
  whereToStart: "Where to start",
  whereToStartValue: (shown: string) => `Engagement rate ${shown}`,
} as const;
export const LANDING_PRICING = {
  eyebrow: "Pricing",
  heading: "The kit is free. Pay when it starts earning.",
  plans: [
    {
      name: "Kit",
      price: "$0",
      period: "forever",
      features: [
        "Live media kit with your own link",
        "Insights and 1 month of history",
        "Audience, top posts and the kit sentence",
        "Themes for your kit",
      ],
      cta: "Make my free kit",
    },
    {
      name: "Pro",
      price: "$9",
      period: "a month",
      features: [
        "Everything in Kit, plus your full history",
        "Suggested rates for every format",
        "A pitch link for each brand, with your offer",
      ],
      cta: "Start with the free kit",
    },
  ],
} as const;
export const LANDING_FOOTER = {
  heading: "Your next pitch could open with real numbers.",
  columns: [
    {
      label: "Product",
      links: [
        { href: "#how-it-works", label: "How it works" },
        { href: "#rates", label: "Rates" },
        { href: "#pitch-links", label: "Pitch links" },
        { href: "#pricing", label: "Pricing" },
        { href: LANDING_LIVE_KIT_PATH, label: "See a live kit" },
      ],
    },
    {
      label: "Pitchkit",
      links: [
        { href: "/privacy", label: "Privacy" },
        { href: "/terms", label: "Terms" },
        { href: "/delete", label: "Delete your data" },
        { href: `mailto:${SUPPORT_EMAIL}`, label: "Support" },
        { href: "/signin", label: "Sign in" },
      ],
    },
  ],
  wordmark: "Pitchkit",
} as const;

/**
 * SAMPLE: the landing's product pictures. Same invented creator as `SIGN_IN_SAMPLE` (letter avatar
 * "NH", no photo); the hero figure is labelled as a sample. Every rate figure (and the pitch offer and price)
 * comes from lib/landing-sample.ts, through the real model.
 * `pitchBrand` is the one place the sample brand lives (spec §5).
 */
export const LANDING_SAMPLE = {
  figureLabel: `Sample media kit for ${SIGN_IN_SAMPLE.name}`,
  name: SIGN_IN_SAMPLE.name,
  byline: SIGN_IN_SAMPLE.byline,
  bylineShort: "@noor.eats · Austin",
  live: "Updated 6 min ago",
  liveShort: "Live",
  sentence: "A typical post reaches 11.2K people, and 71% of them don’t follow yet.",
  posts: ["/sample/post-1.jpg", "/sample/post-2.jpg", "/sample/post-3.jpg"],
  ticketLabel: "Suggested rate · Reel",
  ticketLabelShort: "Suggested · Reel",
  ticketBasis: "From your 11.2K typical reach",
  handle: "@noor.eats",
  account: "Creator account",
  connected: "Connected",
  medianReachLabel: "11.2K",
  audienceSentence: "Her audience is 64% women aged 25–34, and 1 in 3 lives in Austin.",
  audience: [
    { label: "Austin", share: 33, fill: 66 },
    { label: "Houston", share: 12, fill: 24 },
    { label: "Dallas", share: 9, fill: 18 },
  ],
  audienceSource: "Written from 24 posts · Instagram Insights",
  audienceSourceShort: "Written from 24 posts",
  pitchBrand: "Juniper Oat Co.",
  pitchUrl: "pitchkit.app/k/noor.eats/juniper",
  pitchStatus: "Sent",
} as const;

// ── Shell C "Kit rail" (Product Designer spec-c, Randy picked C 2026-12-13) ──
// An open means the brand's link was opened, not who opened it. No notifications,
// no "waiting on you". Pro locks are display only: nothing here is gated.

export const SHELL_SKIP_TO_TABS = "Skip to your tabs";
export const SHELL_TABS_LABEL = "Your Pitchkit";
export const SHELL_RAIL_LABEL = "Your kit";
export const SHELL_PLAN_FREE = "Free plan";
export const SHELL_PLAN_PRO = "Pro";
export const SHELL_PRO_TAG = "Pro";
export const SHELL_STATUS_LIVE = "Live";
export const SHELL_STATUS_READING = "Reading";
export const SHELL_STATUS_OFFLINE = "Offline";
export const SHELL_COPY_LINK = "Copy link";
export const SHELL_COPY_KIT_LINK = "Copy kit link";
export const SHELL_COPIED = "Copied";
export const SHELL_SHARE = "Share";
export const SHELL_OPEN = "Open";
export const SHELL_EDIT = "Edit";
export const SHELL_ACCOUNT = "Account";
export const SHELL_KIT_LINK_LABEL = "Your kit link";
export const SHELL_KIT_MENU_LABEL = "Kit menu";
export const SHELL_RAIL_META_SUFFIX = "This is exactly what brands see.";
export const SHELL_RAIL_META_READING = "Your link works now; the numbers fill in by themselves.";
export const railReadingSentence = (first: string) => `${first}’s numbers are on their way from Instagram.`;
export const shellKitTitle = (name: string) => `${name}’s kit`;
export const shellLookLabel = (theme: string) => `${theme} look`;

export const SHELL_MENU_OPEN_KIT = "Open kit";
export const SHELL_MENU_OPEN_KIT_BODY = "See it as a brand does";
export const SHELL_MENU_EDIT_KIT = "Edit kit";
export const SHELL_MENU_EDIT_KIT_BODY = "Intro, look, rates and contact";
export const SHELL_MENU_ACCOUNT_BODY = "Email, Instagram, plan";

export const SHARE_TITLE = "Share your kit";
export const SHARE_EMAIL = "Email a brand";
export const SHARE_EMAIL_BODY = "Opens your mail app with the link in it";
export const SHARE_EMAIL_SUBJECT = "My media kit";
export const shareEmailBody = (url: string) => `Hi, here is my media kit with my current numbers: ${url}`;
export const SHARE_BIO = "Add to your Instagram bio";
export const SHARE_BIO_BODY = "Copies the link and shows where to paste it";
export const SHARE_BIO_TOAST_TITLE = "Link copied for your bio";
export const SHARE_BIO_TOAST_DESCRIPTION = "In Instagram: Edit profile → Links → Add external link, then paste.";
export const SHARE_FOOTNOTE =
  "Anyone with the link sees your kit. Nobody sees your Insights, pitches or rates unless you put them on the kit.";

export const TODAY_DO_NEXT = "Do next";
export const TODAY_WHILE_READING = "While it reads";
export const TODAY_INTRO_TITLE = "Add a one-line intro";
export const TODAY_INTRO_BODY = "Brands read it before any number.";
export const TODAY_INTRO_ACTION = "Add intro";
export const TODAY_SEND_TITLE_FIRST = "Send your link to one brand";
export const TODAY_SEND_TITLE = "Send your kit to a brand";
export const TODAY_SEND_BODY = "Copy it from your kit, or share it straight to a DM.";
export const TODAY_RATES_TITLE = "Set your rates";
export const todayRatesBody = (typicalReach: string | null) =>
  typicalReach ? `Pitchkit suggests a range for each format from your ${typicalReach} typical reach.` : "Pitchkit suggests a range for each format from your reach.";
export const TODAY_RATES_ACTION = "Set rates";
export const TODAY_LOOK_TITLE = "Pick a look for your kit";
export const TODAY_LOOK_BODY = "Paper is on. Studio and Report are one click away.";
export const TODAY_LOOK_ACTION = "Pick a look";
export const TODAY_SEE_INSIGHTS = "See what drove it in Insights";
export const TODAY_READING_SENTENCE = "You’re connected. Pitchkit is reading your last 30 days from Instagram.";
export const TODAY_READING_BODY = "This page and your kit fill in by themselves. You can stay, or close it and come back.";
// WMDS Progress keeps its label to one line (truncate, no wrap prop), so the label stays short and the
// rest goes on Progress's own wrapping status line (`timeLeft`), which screen readers get in the value text.
export const TODAY_READING_PROGRESS = "Reading your posts";
export const TODAY_READING_NEXT = "Audience and reach come next.";
export const todayFirstSentence = (first: string, reach: string | null) =>
  reach
    ? `You’re connected, ${first}. Your posts reached ${reach} people in the last 30 days, and your kit already says so.`
    : `You’re connected, ${first}. Your kit is live and already says what Instagram shows.`;
export const todayHotPostSentence = (weekday: string, kind: string, times: string) =>
  `${weekday}’s ${kind} is already at ${times} your typical reach. It’s a good week to send your kit.`;
/** Kit page sentence: the same honest sum as Insights ("accounts", "your content"; never "people", "posts"). */
export const todayReachSentence = (reach: string, days: number) => `Your daily reach added up to ${reach} over the last ${days} days.`;
export const TODAY_QUIET_SENTENCE = "Your kit is live and up to date with Instagram.";
export const shellRefreshed = (when: string) => `Refreshed ${when}`;

export const STAT_REACH_30 = "Reach, 30 days";
export const statReachFor = (range: string) => `Reach, ${range.toLowerCase()}`;
/**
 * Insights reach tile (Product Designer, 2026-12-14, option 2b): the range's daily reach added up.
 * Instagram's reach is unique accounts per day, so a sum counts an account once per day it saw you.
 */
export const statDailyReachFor = (range: string) => `Daily reach, ${range.toLowerCase()}`;
export const STAT_DAILY_REACH_SUM = "added up day by day";
export const DAILY_REACH_INFO =
  "Instagram counts the accounts that saw your content each day. This adds those days together, so an account that saw you on three days counts three times.";
export const DAILY_REACH_INFO_LABEL = "How daily reach is added up";
/** Info on the Followers tile (Product Designer, Metric tabs as-built rules 2026-12-18). */
export const FOLLOWERS_INFO_NO_LINE = "Your follower count on Instagram today.";
export const FOLLOWERS_INFO = `${FOLLOWERS_INFO_NO_LINE} The line under it counts new followers in this period; Instagram doesn’t report unfollows.`;
export const FOLLOWERS_INFO_LABEL = "What the follower count shows";
/** Info on the Typical reach tile. */
export const TYPICAL_REACH_INFO =
  "The median reach of your latest posts: half reached more, half reached less. One big post doesn’t move it the way an average would.";
export const TYPICAL_REACH_INFO_LABEL = "How typical reach is worked out";
const beforeSpan = (days: number) => (days === 365 ? "the year before" : `the ${days} days before`);
/** Under the percent floor (lib/percent.ts): the absolute change with the window before. */
export const reachUpFrom = (previous: string, days: number) => `Up from ${previous} ${beforeSpan(days)}`;
export const reachDownFrom = (previous: string, days: number) => `Down from ${previous} ${beforeSpan(days)}`;
export const reachSameAs = (days: number) => `Same as ${beforeSpan(days)}`;
/** Under 100 followers Instagram sends no daily follower numbers (and no audience). */
export const STAT_FOLLOWERS_UNDER_100 = "Instagram shares daily numbers at 100 followers.";
export const STAT_REACH_7 = "Reach, last 7 days";
export const STAT_TYPICAL_REACH = "Typical reach";
export const STAT_FOLLOWERS = "Followers";
export const STAT_ENGAGEMENT = "Engagement rate";
export const STAT_POSTS_WEEK = "Posts this week";
export const STAT_NEW_FOLLOWERS = "New followers";
export const statMedianOf = (n: number) => `median of ${n} ${n === 1 ? "post" : "posts"}`;
/** Typical reach falls back to posts older than the range. */
/** The Insights numbers row (WMDS Stat.Group); with metric tabs it names their tablist. */
export const INSIGHTS_NUMBERS_LABEL = "Insights numbers";
export const statMedianOfLast = (n: number) => `median of your last ${n} ${n === 1 ? "post" : "posts"}`;
/** The kit's typical when its posts aren't the newest, or the newest is over 90 days old: "median of 2 posts, newest Apr 2024". */
export const statMedianOfNewest = (n: number, monthYear: string) => `median of ${n} ${n === 1 ? "post" : "posts"}, newest ${monthYear}`;
export const STAT_OF_PEOPLE_REACHED = "of accounts reached";
/** Engagement rate falling back to posts older than the range (as Typical reach does). */
export const statOfAccountsReachedLast = (n: number) => `of accounts reached, last ${n} ${n === 1 ? "post" : "posts"}`;
/** Engagement rate on the kit's posts when they aren't the newest, or the newest is over 90 days old (Typical reach's rule). */
export const statOfAccountsReachedNewest = (n: number, monthYear: string) =>
  `of accounts reached, ${n} ${n === 1 ? "post" : "posts"}, newest ${monthYear}`;
export const statFollowersIn = (delta: string, days: number) => `${delta} in ${days} days`;
export const statInAll = (total: string) => `${total} in all`;
export const statVsBefore = (pct: string, days: number) => (days === 7 ? `${pct} vs the week before` : `${pct} vs the ${days} days before`);

export const RANGE_LABELS = { "7d": "7 days", "30d": "30 days", "90d": "90 days", year: "Year" } as const;
/** Under 360px (visible only; the full label stays the accessible name). */
export const RANGE_SHORT_LABELS = { "7d": "7d", "30d": "30d", "90d": "90d", year: "1y" } as const;
export const RANGE_CONTROL_LABEL = "Insights range";
/** The range sentence: daily reach added up (option 2b). The comparison clause only with a percent (floor applied). */
export const insightsRangeSentence = (reach: string, days: number, change: number | null) => {
  const span = days === 365 ? "the last year" : `the last ${days} days`;
  if (change == null || change === 0) return `Your daily reach added up to ${reach} over ${span}.`;
  return `Your daily reach added up to ${reach} over ${span}, ${Math.abs(change)}% ${change > 0 ? "more" : "less"} than ${beforeSpan(days)}.`;
};
export const INSIGHTS_RANGE_EMPTY_SENTENCE = "Pitchkit shows your reach here once Instagram has sent a full window of days.";
/** No stored days at all: the same in every range (Product Designer, 2026-12-15). */
export const INSIGHTS_NO_DAYS_SENTENCE = "Your daily reach will show here once Instagram sends its first day of numbers.";
// ── Pending days and partial totals (Product Designer, 2026-12-15, insights-pending-days/spec.md) ──
// A pending day is inside Instagram's reporting delay (INSTAGRAM_PENDING_DAYS); a gap is an older day
// with no numbers. `start` / `end` are the first and last day a total covers; `n` counts gaps only.
const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** Headline (Insights and the Kit sentence) for a partial total: pending days move the end date, gaps are counted. */
export const insightsPartialSentence = (reach: string, start: string, end: string, missing: number) =>
  `Your daily reach added up to ${reach} from ${start} to ${end}${missing > 0 ? `, with ${dayWord(missing)} missing` : ""}.`;
/**
 * Like-with-like (COMPARE_REPORTED_DAYS; Product Designer, 2026-12-18): a total of the k reported days,
 * compared with the previous period's first k days, naming both spans.
 */
export const insightsAlignedSentence = (
  reach: string,
  start: string,
  end: string,
  change: number | null,
  previousStart: string,
  previousEnd: string,
) =>
  change == null || change === 0
    ? `Your daily reach added up to ${reach} from ${start} to ${end}.`
    : `Your daily reach added up to ${reach} from ${start} to ${end}, ${Math.abs(change)}% ${change > 0 ? "more" : "less"} than ${previousStart} to ${previousEnd}.`;
export const statDailyReachAligned = (start: string, end: string, change: string, previousStart: string, previousEnd: string) =>
  `${start} to ${end} · ${change} vs ${previousStart} to ${previousEnd}`;
const keepTogether = (date: string) => date.replace(/ /g, "\u00a0");
/** Every "Nov 15" in a tile line joined by a no-break space, so a date never splits ("Dec / 13" at 320px). */
export const keepDatesTogether = (text: string) =>
  text.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g, (_, month: string, day: string) => `${month}\u00a0${day}`);
/**
 * The same tile line on two lines (look check 2026-12-18: one line overflows the ~160px tile at 390):
 * the comparison first, the dates it covers muted under it; read as one sentence.
 */
export const statDailyReachAlignedLines = (start: string, end: string, change: string, previousStart: string, previousEnd: string) => ({
  // A date never splits across lines ("Nov / 16"): its words are joined by no-break spaces.
  change: `${change} vs ${keepTogether(previousStart)} to ${keepTogether(previousEnd)}`,
  dates: `${keepTogether(start)} to ${keepTogether(end)}`,
  spoken: `${start} to ${end}: ${change} vs ${previousStart} to ${previousEnd}.`,
});
/** Gaps are more than half the range: no total (the tile shows a dash). */
export const insightsMostMissingSentence = (days: number) =>
  days === 365
    ? "Instagram sent no numbers for most of the last year, so there is no total."
    : `Instagram sent no numbers for most of the last ${days} days, so there is no total.`;
/** The Daily reach tile's line under a partial figure. */
export const statDailyReachPartial = (start: string, end: string, missing: number) =>
  `added up, ${start} to ${end}${missing > 0 ? ` · ${dayWord(missing)} missing` : ""}`;
/** Week by week, the muted note after a partial week's reach: "through Dec 13", "1 day missing", or both. */
export const weekReachNote = (through: string | null, missing: number) =>
  [through != null ? `through ${through}` : null, missing > 0 ? `${dayWord(missing)} missing` : null].filter(Boolean).join(", ");
/** Phone week line, the caption under the reach: "daily reach · through Dec 13", "daily reach · 1 day missing" (the desktop separator). */
export const weekReachedCaption = (through: string | null, missing: number) => {
  const note = weekReachNote(through, missing);
  return note ? `daily reach · ${note}` : "daily reach";
};
/** A week made only of gap days: the dash's accessible text. */
export const WEEK_NO_DATA = "No data";
/** A week wholly before the first stored day (kept for its posts): the dash's accessible text. Never "missing". */
export const WEEK_BEFORE_HISTORY = "Before your history";
/**
 * The Gathering data sentence, by which days are pending (`yesterday` / `today` flags; more than two
 * days names the last complete day).
 */
export const pendingDaysSentence = (input: { today: boolean; yesterday: boolean; count: number; lastComplete: string | null }) =>
  input.count > 2 && input.lastComplete
    ? `Numbers since ${input.lastComplete} are still coming in.`
    : input.today && input.yesterday
      ? "Numbers for yesterday and today are still coming in."
      : input.yesterday
        ? "Yesterday’s numbers are still coming in."
        : "Today’s numbers are still coming in.";
/** The chart's gap row (with the "No data" badge): one day by its date, several by count. */
export const chartGapSentence = (gapDays: readonly string[], date: (day: string) => string) =>
  gapDays.length === 1 ? `Instagram sent no numbers for ${date(gapDays[0]!)}.` : `Instagram sent no numbers for ${dayWord(gapDays.length)}.`;
/** Chart accessible name: ", through Dec 13" when partial, ", 1 day missing" with a gap. */
export const chartCoverageLabel = (title: string, through: string | null, missing: number) =>
  `${title}${through != null ? `, through ${through}` : ""}${missing > 0 ? `, ${dayWord(missing)} missing` : ""}`;
/**
 * Today's slot while its numbers are still coming in (chart caption badge, week table Today row, the
 * chart's accessible description). Randy's word for now; Product Designer prefers "Still counting":
 * a one-line change here.
 */
export const TODAY_PENDING_LABEL = "Gathering data";
export const TODAY_PENDING_CAPTION = "Today’s numbers are still coming in.";
/** The chart's accessible name while days are pending: the title, then the pending words. */
export const chartTodayPendingLabel = (title: string, caption: string = TODAY_PENDING_CAPTION) => `${title}. ${TODAY_PENDING_LABEL}: ${caption}`;
export const WEEKS_TODAY = "Today";
/** Insights meta row (desktop): the same mono line the Kit page has. */
export const INSIGHTS_META = "Insights";
export const WEEKS_TITLE = "Week by week";
export const WEEKS_EMPTY = "Weeks show up here after Pitchkit has a full week of your numbers.";
export const WEEKS_COL_WEEK = "Week";
export const WEEKS_COL_REACH = "Daily reach";
/** One line under the Week by week title: each week's reach is a sum too. */
export const WEEKS_REACH_NOTE = "Reach is each day’s count, added up.";
export const WEEKS_COL_POSTS = "Posts";
export const WEEKS_COL_FOLLOWERS = "New followers";
export const WEEKS_COL_ENGAGEMENT = "Engagement rate";
/** Phone week line: parts with no value are left out (no dashes): "0 posts", "1 post · 100 new followers · 19.5%". */
export const weeksRowMeta = (posts: number, followers: string | null, rate: string | null) =>
  [`${posts} ${posts === 1 ? "post" : "posts"}`, followers != null ? `${followers} new followers` : null, rate].filter(Boolean).join(" · ");
/** Reach chart title: the period its series really covers (the range, or the last 30 days when older days aren't stored). */
export const RANGE_CHART_TITLES = {
  "7d": "Daily reach, last 7 days",
  "30d": "Daily reach, last 30 days",
  "90d": "Daily reach, last 90 days",
  year: "Daily reach, last year",
} as const;
export const PITCHES_SENTENCE = "One link per brand. You see when it is opened and what they looked at.";
export const PITCHES_NOT_COUNTED = "Your own views are not counted.";
export const PITCHES_PRO_OPEN_NOTE = "Pitch links are Pro. They are open to everyone for now.";

export const ACCOUNT_TITLE = "Account";
export const ACCOUNT_BACK = "Back to Today";
export const ACCOUNT_EMAIL = "Email";
export const ACCOUNT_EMAIL_BODY = "You sign in with a code sent here.";
export const ACCOUNT_INSTAGRAM = "Instagram";
export const accountInstagramLine = (handle: string, date: string | null) =>
  date ? `@${handle}, connected ${date}` : `@${handle}`;
export const ACCOUNT_INSTAGRAM_BODY = "Pitchkit reads your public posts and Insights. Never DMs.";
export const ACCOUNT_PLAN = "Plan";
export const ACCOUNT_PLAN_FREE = "Free";
export const ACCOUNT_PLAN_PRO = "Pro";
export const ACCOUNT_PLAN_BODY = "Your kit, its link, Insights and pitch links all work on Free.";
export const ACCOUNT_KIT_ADDRESS = "Kit address";
export const ACCOUNT_KIT_ADDRESS_BODY = "Follows your Instagram handle.";
export const ACCOUNT_DEVICE = "Signed in on this device";

/** Change email (Account → Email). Code step words follow the sign-in code step. */
export const CHANGE_EMAIL_ACTION = "Change email";
export const CHANGE_EMAIL_TITLE = "Change email";
export const CHANGE_EMAIL_INTRO = "We’ll send a 6-digit code to the new address. Your kit and history stay the same.";
export const CHANGE_EMAIL_CURRENT = "Current email";
export const CHANGE_EMAIL_NEW_LABEL = "New email";
export const CHANGE_EMAIL_SEND = "Send code";
export const CHANGE_EMAIL_SENDING = "Sending…";
export const CHANGE_EMAIL_CODE_LABEL = "Code";
export const CHANGE_EMAIL_CODE_INPUT_LABEL = "Code, 6 digits";
export const CHANGE_EMAIL_CONFIRM = "Change email";
export const CHANGE_EMAIL_CONFIRMING = "Changing…";
export const CHANGE_EMAIL_CODE_HINT = "The code works for 10 minutes. Check spam if it isn’t there.";
export const CHANGE_EMAIL_DIFFERENT = "Use a different email";
export const CHANGE_EMAIL_DONE = "Done";
export const CHANGE_EMAIL_SUCCESS_TITLE = "Email changed";
export const changeEmailSuccess = (email: string) => `You now sign in with ${email}.`;
export const CHANGE_EMAIL_SUCCESS_BODY = "Your old address no longer signs in to this account. Other devices were signed out.";
export const CHANGE_EMAIL_TAKEN = "That email already has a Pitchkit account.";
export const CHANGE_EMAIL_SAME = "That’s already your sign-in email.";
export const CHANGE_EMAIL_TRIES = "Too many tries. Send a new code.";
export const CHANGE_EMAIL_QA = "This account can’t change its email.";
export const CHANGE_EMAIL_SIGNED_OUT = "You’ve been signed out. Sign in again to change your email.";
export const CHANGE_EMAIL_OFF = "Changing your email isn’t available right now.";
export const CHANGE_EMAIL_NETWORK = "We couldn’t reach Pitchkit. Check your connection and try again.";
/** Send limit on Change email: `time` is a clock time ("3:40 PM"), or null when unknown. */
export const changeEmailLimit = (time: string | null) =>
  `Too many codes sent. Try again ${time ? `after ${time}` : "in about an hour"}.`;
export const CHANGE_EMAIL_VERIFY_FAIL = "We couldn’t change your email. Try again.";

/** Copy for a Change email reply's `error` (null → network error). */
export function emailChangeErrorCopy(error: string | null): string {
  switch (error) {
    case null:
      return CHANGE_EMAIL_NETWORK;
    case "email_invalid":
      return EMAIL_INVALID_FAIL;
    case "change_same":
      return CHANGE_EMAIL_SAME;
    case "change_taken":
      return CHANGE_EMAIL_TAKEN;
    case "change_qa":
      return CHANGE_EMAIL_QA;
    case "change_signed_out":
      return CHANGE_EMAIL_SIGNED_OUT;
    case "change_off":
      return CHANGE_EMAIL_OFF;
    case "email_rate":
      return EMAIL_RATE_FAIL;
    case "email_code":
      return CODE_STEP_WRONG;
    case "email_expired":
      return CODE_STEP_EXPIRED;
    case "change_tries":
      return CHANGE_EMAIL_TRIES;
    case "email_verify":
      return CHANGE_EMAIL_VERIFY_FAIL;
    default:
      return EMAIL_SEND_FAIL;
  }
}

export const EDIT_RAIL_LABEL = "Editing your kit";
export const EDIT_LOOK = "Look";
export const EDIT_SECTIONS = "On your kit";
export const EDIT_SECTION_PROFILE = "Intro, topics and city";
export const EDIT_SECTION_RATES = "Rates";
export const EDIT_SECTION_BRANDS = "Past brands";
export const EDIT_SECTION_CONTACT = "Contact";
export const EDIT_FROM_INSTAGRAM = "Your numbers and posts come from Instagram and can’t be edited here.";
export const EDIT_PREVIEW = "Preview";
export const EDIT_BACK = "Back to editing";
export const EDIT_DONE = "Done";
export const EDIT_SAVES_AS_YOU_GO = "Changes save as you go.";

export const OFFLINE_TITLE = "Instagram is disconnected, so your kit is offline.";
export const OFFLINE_BODY = "Your numbers stopped updating. Reconnect and the kit goes live again at the same link, with fresh numbers.";
export const OFFLINE_RECONNECT = "Reconnect Instagram";
export const OFFLINE_DELETE_LINE = "Done with Pitchkit? You can delete your kit and every number we hold.";
export const OFFLINE_DELETE_ACTION = "Delete my data";
/**
 * Archived pitch link (`/k/<handle>/<slug>`, Product Designer's "Pitch Link Expired", 2026-12-13).
 * Never the brand's name, the offer or the price. The page title takes the layout's " · Pitchkit".
 */
export const PITCH_EXPIRED_TITLE = "This link has expired";
/** Over this many characters the button says "See their kit"; the body keeps the full name. */
export const PITCH_EXPIRED_NAME_MAX = 24;
export function pitchExpiredBody(name: string): string {
  // Archived or past its date (2026-12-17: "closed this pitch" was untrue for a pitch that ran past its date).
  return `This pitch from ${name} is no longer available. Their kit is still live, with this week’s numbers.`;
}
/**
 * Longest unbroken run (between spaces or hyphens) that keeps the 320px button to two lines; measured
 * in Chromium and WebKit with all-caps W/M (artifacts/pitch-link-expired/README.md). Longer → "See their kit".
 */
export const PITCH_EXPIRED_WORD_MAX = 11;
/** Names ending in s still take ’s ("See Chris’s kit"). */
export function pitchExpiredButton(name: string): string {
  const longestWord = Math.max(0, ...name.split(/[\s-]+/).map((word) => Array.from(word).length));
  return Array.from(name).length > PITCH_EXPIRED_NAME_MAX || longestWord > PITCH_EXPIRED_WORD_MAX
    ? "See their kit"
    : `See ${name}’s kit`;
}
/** Pitches tab: the brand name is required on a new pitch and on Edit (Randy, 2026-12-13). Also the API's `message` for `brand_required`. */
export const PITCH_BRAND_REQUIRED = "Add the brand’s name";

// ── Top bar frame (Product Designer's top-bar-frame spec, Randy 2026-12-14) ─────────────────────────
export const FRAME_TABS_LABEL = "Pitchkit pages";
export const FRAME_SKIP = "Skip to content";
export const FRAME_SHARE_KIT = "Share kit";
export const FRAME_ACCOUNT_MENU = "Account menu";
export const FRAME_MENU_ACCOUNT = "Account";
export const FRAME_MENU_OPEN_KIT = "Open kit";
export const FOOTER_DELETE_DATA = "Delete your data";
export const FRAME_HOME = "Pitchkit, go to Insights";

export const KIT_META_KIT = "Kit";
export const kitMetaLook = (look: string) => `Look: ${look}`;
/** Kit page: the whole public kit in a phone frame (Product Designer, kit-full-preview spec §1). */
export const KIT_PREVIEW_TITLE = "Preview of your kit";
export const KIT_PREVIEW_EYEBROW = "Your kit, as a brand sees it";
/** Kit page preview size switch (range-lock-preview-switch spec §3), 1024 and up. */
export const KIT_PREVIEW_SIZE_LABEL = "Preview size";
export const KIT_PREVIEW_SIZE_PHONE = "Phone";
export const KIT_PREVIEW_SIZE_DESKTOP = "Desktop";
export const KIT_PREVIEW_CAPTION = "Your kit, live. Scroll it like a brand would.";
export const KIT_PREVIEW_SHOW_ALL = "Show the whole kit";
export const KIT_PREVIEW_SHOW_LESS = "Show less";
export const KIT_PREVIEW_FAILED = "The preview didn’t load.";
export const KIT_PREVIEW_RETRY = "Try again";
export const KIT_PREVIEW_LOADING = "Loading the preview of your kit";
export const KIT_PREVIEW_READING_NOTE = "Still reading your Instagram. Your numbers fill in here as they arrive.";
/**
 * Offline (Instagram disconnected): `/k/<handle>` answers 404 to brands, so the line says so; the
 * frame shows the kit as brands last saw it. (The spec's "Brands see your numbers from <date> until
 * you reconnect." would be false while the public link is off; Product Designer to confirm wording.)
 */
export const kitPreviewOfflineLine = (date: string) =>
  `Brands can’t open your kit while Instagram is disconnected. This is how it looked, with numbers from ${date}.`;
export const KIT_LINK_TITLE = "Your kit link";
export const KIT_OPEN = "Open kit";
export const KIT_EDIT = "Edit kit";
export const KIT_EDIT_CARD = "Edit";
export const KIT_EDIT_PROFILE = "Profile";
export const KIT_EDIT_PROFILE_BODY = "About you, topics, location and contact";
export const KIT_EDIT_RATES = "Rates";
export const KIT_EDIT_RATES_BODY = "Your price for each kind of post";
export const KIT_EDIT_BRANDS = "Past brands";
export const KIT_EDIT_BRANDS_BODY = "Brands you have worked with";

export const PROFILE_DIALOG_TITLE = "Edit profile";
export const DIALOG_CLOSE = "Close";
export const DIALOG_SAVE = "Save";
export const DIALOG_SAVING = "Saving…";
export const profileIdentityLine = (name: string | null, handle: string) => `${name ? `${name} · ` : ""}@${handle}`;
export const PROFILE_IDENTITY_NOTE = "Your name, photo and numbers come from Instagram.";
export const PROFILE_SAVED_TOAST = "Profile saved";
export const PROFILE_SAVED_TOAST_BODY = "Your kit shows the new details.";
export const PROFILE_SAVE_FAILED = "That didn’t save. Check your connection and try again.";
// Location fields in Edit profile (design spec 2026-12-17, location fields).
export const LOCATION_LEGEND = "Location";
export const LOCATION_HELP_EMPTY = "Where you’re based. Leave empty to hide it on your kit.";
export const locationHelpChosen = (label: string) => `Shown on your kit as “${label}”. Clear the fields to hide it.`;
export const locationHadText = (text: string) => `You had “${text}”. Pick it from the lists to keep it.`;
export const LOCATION_COUNTRY = "Country";
export const LOCATION_COUNTRY_PLACEHOLDER = "Search countries";
export const LOCATION_COUNTRY_LOADING = "Loading countries…";
export const LOCATION_COUNTRY_EMPTY = "No country matches";
export const LOCATION_ADMIN1_BEFORE = "State or province";
export const LOCATION_CITY = "City";
export const LOCATION_CITY_PLACEHOLDER = "Search cities";
export const LOCATION_CHOOSE_COUNTRY_FIRST = "Choose a country first";
export const LOCATION_COUNTRY_LOADING_LIST = "Loading the list…";
export const LOCATION_CLEAR_COUNTRY = "Clear country";
export const LOCATION_CLEAR_CITY = "Clear city";
export const locationClearAdmin1 = (label: string) => `Clear ${label.toLowerCase()}`;
/** Polite count after the city list changes (design spec: "5 cities, 41 in all"). */
export const locationCityResults = (shown: number, total: number) =>
  shown < total ? `${shown} cities, ${total} in all` : `${total} ${total === 1 ? "city" : "cities"}`;
/** Line under the city rows when more match than show. */
export const locationCityMore = (shown: number, total: number) => `Showing ${shown} of ${total}. Keep typing to narrow it down.`;
export const LOCATION_CITY_SEARCHING = "Searching…";
export const LOCATION_CITY_FAILED = "Couldn’t search cities. Try again.";
export const LOCATION_LISTS_FAILED = "Couldn’t load the list. Close and open Edit profile to try again.";
export const LOCATION_CITY_EMPTY_HINT = "Check the spelling, or pick the nearest larger city.";
export const locationCityNoMatch = (where: string, typed: string) => `No city in ${where} matches “${typed}”`;
export const DISCARD_TITLE = "Discard your changes?";
export const DISCARD_CONFIRM = "Discard";
export const DISCARD_KEEP = "Keep editing";

export const NEW_PITCH = "New pitch";
export const NEW_PITCH_CREATE = "Create and copy link";
export const NEW_PITCH_CREATE_SHORT = "Create link";
export const NEW_PITCH_CREATING = "Creating…";
export const NEW_PITCH_LEAD = "Your kit, prepared for one brand, with your prices for them.";
export const editPitchTitle = (brand: string) => `Edit the ${brand} pitch`;
export const EDIT_PITCH_DESCRIPTION = "The link stays the same.";

// Insights briefing (Product Designer's insights-briefing spec, 2026-12-14).
/** A full stop only when the caption doesn't already end a sentence (. ! ? … or "..."). */
/** A full stop unless the caption already ends a sentence, also inside closing quotes or brackets ("Wow!"). */
const endSentence = (text: string) => (/[.!?…]["'”’»)\]]*$/.test(text) ? text : `${text}.`);
export const briefingOneReel = (kind: string, caption: string | null) =>
  caption ? `Most of the jump came from one ${kind}: ${endSentence(caption)}` : `Most of the jump came from one ${kind}.`;
export const changeVsPrevious = (value: string) => `${value} vs previous`;
/**
 * Instagram's `follower_count` insight is NEW followers per day (follows only; there is no unfollows
 * metric), not the follower total. Every word about it says "new followers", never growth or net change.
 */
export const METRIC_FOLLOWERS = "New followers";
/** The Followers stat's context: the sum of daily new followers over the range (not a net change). */
export const statNewFollowers = (n: string) => `${n} new in this period`;
/** Reach chart card: subtitle and series names. */
export const REACH_CHART_SUBTITLE = "Accounts that saw any of your content each day.";
export const CHART_SERIES_DAILY_REACH = "Daily reach";
/**
 * Compare to previous period (Reach only; Wonder "03 Insights" Desktop: "Compare to previous 30 days",
 * the number follows the range). The legend names the dashed line "Previous 30 days".
 */
const previousRangeWords = (rangeLabel: string) => (rangeLabel === "Year" ? "year" : rangeLabel);
export const compareSwitchLabel = (rangeLabel: string) => `Compare to previous ${previousRangeWords(rangeLabel)}`;
export const previousPeriodLabel = (rangeLabel: string) => `Previous ${previousRangeWords(rangeLabel)}`;
/** Tooltip value for a day of this period Instagram hasn't sent yet (WMDS `missingLabel`). */
export const CHART_NOT_REPORTED_YET = "Not reported yet";
/** The compare chart's accessible name: this period's coverage label, then the dashed line and its dates. */
export const chartCompareLabel = (input: {
  label: string;
  previousLabel: string;
  from: string;
  to: string;
  gapDays: number;
}) =>
  [
    `${input.label}. Dashed line: ${input.previousLabel.toLowerCase()}, ${input.from} to ${input.to}, same day`,
    input.gapDays > 0 ? `${input.gapDays} ${input.gapDays === 1 ? "day" : "days"} missing` : null,
  ]
    .filter(Boolean)
    .join(", ") + ".";
export const NEW_FOLLOWERS_CHART_SUBTITLE = "People who started following you each day. Instagram doesn’t report unfollows.";
export const CHART_SERIES_NEW_FOLLOWERS = "New followers";
/** `times` null (typical from fewer than 5 posts): the caption ends at "… reached". "1" reads "about typical". */
export const bestDayCaption = (day: string, caption: string, kind: string, reached: string, times: string | null) =>
  times == null
    ? `${day} · ${caption} · ${kind} · ${reached} reached`
    : times === "1"
      ? `${day} · ${caption} · ${kind} · ${reached} reached, about typical`
      : `${day} · ${caption} · ${kind} · ${reached} reached, ${times}× typical`;
export const WHO_SAW_TITLE = "Who saw your content";
export const WHO_SAW_LINE = "don’t follow you yet. That’s the reach brands pay extra for.";
export const whoSawNotFollowing = (n: string) => `Not following · ${n}`;
export const whoSawFollowers = (n: string) => `Followers · ${n}`;
/** The Who saw card's window: Instagram's follow-type split covers the last 28 days (lib/reach-follow-type.ts). */
export const WHO_SAW_WINDOW = "Last 28 days";
/**
 * Who saw card on a small base (the split under PERCENT_MIN_BASE accounts; Product Designer 2026-12-18):
 * the two counts as rows, then a helper line; no percent, no Meter, no "brands pay extra" line.
 */
export const WHO_SAW_SMALL_BASE = {
  notFollowing: "Not following",
  followers: "Followers",
  helper: "Too few accounts yet to show a percentage.",
} as const;
/** The shares line (spec "Spread line", final wording 2026-12-17): two facts, never cause and effect. */
export const spreadShares = (shares: number, formatted: string) =>
  shares === 1 ? "Your last post was shared once." : `Your last post was shared ${formatted} times.`;
/**
 * The 28-day sentence uses the Who saw card's own rounded percent (Product Designer 2026-12-18: one
 * number, stated the same way): "In the last 28 days, 71% of the people your posts reached don’t follow
 * you." Under 20% and over 95% keep their own sentences.
 */
export const spreadNonFollowers = (percent: number) =>
  percent < 20
    ? "In the last 28 days, most people your posts reached already follow you."
    : percent > 95
      ? "In the last 28 days, almost everyone your posts reached doesn’t follow you."
      : `In the last 28 days, ${percent}% of the people your posts reached don’t follow you.`;
export const TOP_CITIES_TITLE = "Top cities";
export const ALL_CITIES = "All cities";
export const AGE_GENDER_TITLE = "Age and gender";
export const ageHalfLine = (band: string) => `Half your audience is ${band}.`;
export const ageLargestLine = (pct: number, band: string) => `${pct}% of your audience is ${band}.`;
export const womenShare = (pct: number) => `${pct}% women`;
export const menShare = (pct: number) => `${pct}% men`;
export const AUDIENCE_NOT_AVAILABLE = "Not available yet";
export const AUDIENCE_NOT_AVAILABLE_BODY = "Instagram shares this once 100 people engage with your posts.";
/** Under 100 followers: Instagram sends no follower demographics. */
export const AUDIENCE_UNDER_100_BODY = "Instagram shares this at 100 followers.";
export const POSTS_WORK_TITLE = "Posts that did the work";
export const postsWorkLine = (sort: string, typical: string | null) =>
  typical ? `Ranked by ${sort}. Each shows how it did against your typical ${typical}.` : `Ranked by ${sort}.`;
/** Shares sort (spec, 2026-12-17): the section line and the small number under each tile. */
export const POSTS_WORK_SHARES_LINE = "Ranked by shares. The small number is shares for every 1,000 people reached.";
export const sharesPerThousand = (ratio: number) =>
  ratio === 0 ? "0 per 1,000 reached" : ratio < 1 ? "under 1 per 1,000 reached" : `${Math.round(ratio).toLocaleString("en-US")} per 1,000 reached`;
/** A sort with no post that has its number (Instagram sent none for the posts in this range). */
/** A poster tile's multiple: "2.8× typical"; one that rounds to 1 reads "about typical". */
export const postTileTimes = (times: string) => (times === "1" ? "about typical" : `${times}× typical`);
export const postsWorkNone = (sort: string) => `Instagram sent no ${sort} numbers for the posts in this range.`;
/** Spoken after the tile's big number: "8.4K reached", "610 saves", "240 shares". */
export const POSTS_WORK_UNIT = { reach: "reached", saves: "saves", shares: "shares" } as const;
export const POSTS_SORT_LABEL = "Sort posts by";
export const timesTypical = (times: string) => `${times}× typical`;
export const bestDayPlain = (day: string, reached: string) => `Best day: ${day} · ${reached} reached`;
export const METRIC_FOLLOWERS_TITLES = {
  "7d": "New followers, last 7 days",
  "30d": "New followers, last 30 days",
  "90d": "New followers, last 90 days",
  year: "New followers, last year",
} as const;
export const POSTS_SORT = { reach: "Reach", saves: "Saves", shares: "Shares" } as const;
export const ALL_CITIES_TITLE = "Where your audience lives";
export const KIT_EDIT_POSTS = "Posts";
export const KIT_EDIT_POSTS_BODY = "Choose which posts show on your kit";
export const POSTS_DIALOG_TITLE = "Posts";
export const POSTS_DIALOG_LEAD = "Your kit shows up to six posts. Hide one and the next takes its place.";
export const POSTS_SHOWN = "On your kit";
export const POSTS_HIDDEN = "Hidden";
export const POST_HIDE = "Hide";
export const POST_RESTORE = "Restore";
export const HIDE_POST_TITLE = "Hide this post from your kit?";
export const HIDE_POST_BODY = "Brands won’t see it. You can restore it here later.";
export const HIDE_POST_KEEP = "Keep post";
export const HIDE_POST_CONFIRM = "Hide from kit";
export const TOP_COUNTRIES_TITLE = "Top countries";
