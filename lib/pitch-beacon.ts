/**
 * `POST /api/v/[slug]` — pitch link view beacon (V1-PLAN-2026-12 §8).
 *
 * A visit counts only when all hold:
 * 1. Real browser: the page sends `open` after 3s visible (server also
 *    requires `visible_ms >= 3000`); link-preview bots never run the script.
 * 2. Not a known bot: user agent checked against `BOT_UA_PATTERNS`; matches
 *    are stored with `counted = false` + `filtered_reason`, never shown.
 * 3. Not the creator: any `pitchkit_session` cookie, or an IP where this
 *    creator was signed in today/yesterday (`lib/pitch-owner-mark.ts`) →
 *    nothing stored.
 * 4. One visit per person: same `visitor_hash` within 30 minutes merges into
 *    one row. Hash = sha256(IP + UA + pitch + daily salt); the salt is 32
 *    random bytes in KV for 48 hours (`lib/pitch-salt.ts`), never derived
 *    from a long-lived key, and the hash itself is nulled once the visit is
 *    past the merge window. Raw IPs are never stored; visitors never get cookies.
 *
 * Archived or past its valid-until day (`pitchPastValidUntil`, the page's rule) → untracked.
 *
 * Every outcome answers 204 with no body and no Set-Cookie, so the endpoint
 * does not reveal whether a slug exists. No SQL / no KV → tracking off.
 */

import { isPitchSection, PITCH_SECTIONS } from "./pitch-views";
import { isPitchSlug, pitchPastValidUntil, resolvePitchStore, type PitchStore, type PitchViewRow } from "./pitches";
import { kvOwnerMarked, type OwnerMarkCheck } from "./pitch-owner-mark";
import { kvSaltSource, ipDayHash, previousUtcDay, utcDay, type SaltSource } from "./pitch-salt";
import { takeRateToken, type RateRule } from "./rate-limit";
import { SESSION_COOKIE, readRequestCookie } from "./session";

export const OPEN_AFTER_MS = 3000;
/** Abuse brakes (KV fixed windows; no KV → nothing is recorded). */
export const BEACON_PER_IP: RateRule = { name: "pv-ip", limit: 300, windowSeconds: 10 * 60 };
export const BEACON_PER_PITCH: RateRule = { name: "pv-pitch", limit: 2000, windowSeconds: 60 * 60 };
export const BEACON_PER_VISITOR: RateRule = { name: "pv-visitor", limit: 60, windowSeconds: 10 * 60 };
export const NEW_VISITS_PER_IP_PITCH: RateRule = { name: "pv-new", limit: 10, windowSeconds: 24 * 60 * 60 };
/** Hard ceiling on stored rows (counted or filtered) per pitch per UTC day. */
export const MAX_VIEWS_PER_PITCH_PER_DAY = 300;
export const VISIT_MERGE_MS = 30 * 60 * 1000;
/** Upper bound on visible time one beacon can add (heartbeat is every 15s). */
export const MAX_DWELL_DELTA_MS = 60 * 1000;
const MAX_BODY_BYTES = 2048;

/**
 * Short in-repo bot list (no dependency). Link previews, email scanners,
 * crawlers, headless browsers and HTTP libraries. First match wins; the name
 * becomes `filtered_reason` (`bot:<name>`).
 */
export const BOT_UA_PATTERNS: readonly (readonly [string, RegExp])[] = [
  ["slack", /Slackbot|Slack-ImgProxy/i],
  ["discord", /Discordbot/i],
  ["telegram", /TelegramBot/i],
  ["whatsapp", /WhatsApp/i],
  ["imessage", /facebookexternalhit.*Twitterbot|iMessage/i],
  ["facebook", /facebookexternalhit|facebookcatalog|meta-externalagent|Facebot/i],
  ["twitter", /Twitterbot/i],
  ["linkedin", /LinkedInBot/i],
  ["pinterest", /Pinterest(bot)?\//i],
  ["skype", /SkypeUriPreview/i],
  ["outlook", /Microsoft Office|ms-office|MSOffice|Outlook-iOS|BingPreview/i],
  ["safelinks", /SafeLinks|Microsoft-?ATP|Microsoft Defender/i],
  ["proofpoint", /Proofpoint/i],
  ["mimecast", /Mimecast/i],
  ["barracuda", /Barracuda/i],
  ["google", /Googlebot|Google-InspectionTool|GoogleOther|AdsBot-Google|APIs-Google|Google-Read-Aloud|FeedFetcher-Google/i],
  ["headless", /HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium|Lighthouse|Chrome-Lighthouse/i],
  ["http-client", /^(curl|Wget|python-requests|python-urllib|aiohttp|Go-http-client|okhttp|axios|node-fetch|undici|Java\/|libwww-perl|HTTPie)/i],
  ["ai-crawler", /GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|anthropic-ai|PerplexityBot|CCBot|Bytespider|Amazonbot|Applebot/i],
  // Generic: `SomethingBot/1.0`, a bare "bot" word, crawlers. Not "CUBOT" phones (no slash).
  ["crawler", /[a-z0-9_-]*bot\/|\bbot\b|crawler|spider|crawling|scanner|uptime/i],
];

export function detectBot(userAgent: string | null | undefined): string | null {
  const ua = (userAgent ?? "").trim();
  if (!ua) return "bot:empty-ua";
  for (const [name, pattern] of BOT_UA_PATTERNS) {
    if (pattern.test(ua)) return `bot:${name}`;
  }
  return null;
}

export type Device = "mobile" | "tablet" | "desktop";

export function deviceFromUa(userAgent: string | null | undefined): Device {
  const ua = userAgent ?? "";
  if (/iPad|Tablet|PlayBook|Silk|Kindle|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android|Windows Phone|BlackBerry|Opera Mini/i.test(ua)) return "mobile";
  return "desktop";
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function visitorHash(ip: string, userAgent: string, pitchId: string, salt: string): Promise<string> {
  const input = `${ip}\n${userAgent}\n${pitchId}\n${salt}`;
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)));
}

export type BeaconEvent = "open" | "heartbeat" | "leave";

export type BeaconBody = {
  event: BeaconEvent;
  /** Visible milliseconds since the last beacon from this page. */
  visible_ms: number;
  sections: string[];
  referrer_host: string | null;
};

export function parseBeaconBody(text: string, requestHost: string): BeaconBody | null {
  if (!text || text.length > MAX_BODY_BYTES) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  if (rec.event !== "open" && rec.event !== "heartbeat" && rec.event !== "leave") return null;
  const visible = typeof rec.visible_ms === "number" && Number.isFinite(rec.visible_ms) ? Math.max(0, Math.round(rec.visible_ms)) : 0;
  const sections = Array.isArray(rec.sections) ? rec.sections.filter(isPitchSection) : [];
  let referrerHost: string | null = null;
  if (typeof rec.referrer === "string" && rec.referrer) {
    try {
      const host = new URL(rec.referrer).hostname.toLowerCase().slice(0, 253);
      referrerHost = host && host !== requestHost ? host : null;
    } catch {
      referrerHost = null;
    }
  }
  return { event: rec.event, visible_ms: visible, sections: [...new Set(sections)], referrer_host: referrerHost };
}

function countryFrom(request: Request): string | null {
  const raw = (request.headers.get("cf-ipcountry") ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(raw) && raw !== "XX" && raw !== "T1" ? raw : null;
}

function mergeSections(a: readonly string[], b: readonly string[]): string[] {
  const seen = new Set([...a, ...b]);
  return PITCH_SECTIONS.filter((s) => seen.has(s));
}

export type BeaconOutcome =
  | "counted"
  | "merged"
  | "filtered"
  | "owner"
  | "too_soon"
  | "no_visit"
  | "untracked"
  | "invalid"
  | "rate_limited"
  | "capped"
  | "cross_site";

/**
 * Same-site proof. Browsers send `Sec-Fetch-Site` and/or `Origin` on every
 * fetch/sendBeacon POST; a bare curl sends neither. Referer is the fallback.
 * Missing all three → reject (fail closed).
 */
export function isSameSiteBeacon(request: Request): boolean {
  const ours = new URL(request.url).origin;
  const site = request.headers.get("sec-fetch-site");
  if (site != null) return site === "same-origin";
  for (const header of ["origin", "referer"]) {
    const value = request.headers.get(header);
    if (value == null || value === "null") continue;
    try {
      return new URL(value).origin === ours;
    } catch {
      return false;
    }
  }
  return false;
}

export type RateTaker = (rule: RateRule, subject: string, now: Date) => Promise<boolean>;

const kvRate: RateTaker = (rule, subject, now) => takeRateToken(rule, subject, now, "route");

const NO_CONTENT_HEADERS = { "Cache-Control": "no-store" };

function noContent(): Response {
  return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
}

/** Core beacon logic; returns what happened (for tests) without leaking it to the client. */
export async function recordBeacon(
  request: Request,
  slug: string,
  now: Date = new Date(),
  deps: { store?: PitchStore | null; salt?: SaltSource; rate?: RateTaker; ownerMarked?: OwnerMarkCheck } = {},
): Promise<BeaconOutcome> {
  if (!isSameSiteBeacon(request)) return "cross_site";
  if (!isPitchSlug(slug)) return "invalid";
  // Creator's own views: any Pitchkit session cookie → not counted, not stored.
  if (readRequestCookie(request, SESSION_COOKIE)) return "owner";

  let text = "";
  try {
    text = await request.text();
  } catch {
    return "invalid";
  }
  const body = parseBeaconBody(text, new URL(request.url).hostname.toLowerCase());
  if (!body) return "invalid";

  const store = deps.store !== undefined ? deps.store : await resolvePitchStore("route");
  if (!store) return "untracked";
  const saltFor = deps.salt ?? kvSaltSource("route");
  const salt = await saltFor(utcDay(now));
  if (!salt) return "untracked";

  const rate = deps.rate ?? kvRate;
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "unknown";
  // Rate-limit subjects never hold a bare IP: salted, and the salt expires.
  const ipKey = await ipDayHash(ip, salt);
  try {
    // Before any SQL: one IP cannot hammer slug lookups.
    if (!(await rate(BEACON_PER_IP, `ip:${ipKey}`, now))) return "rate_limited";
    const pitch = await store.findBySlug(slug);
    // Same rule as the page: archived or past its valid-until day → "This link has expired", never a view
    // (opens and heartbeats alike, so a visit open across the UTC midnight boundary stops adding dwell).
    if (!pitch || pitch.archived_at || pitchPastValidUntil(pitch.valid_until, now)) return "untracked";
    if (!(await rate(BEACON_PER_PITCH, `pitch:${pitch.id}`, now))) return "rate_limited";
    // The creator was signed in from this IP today or yesterday: their own check, not stored.
    if (await (deps.ownerMarked ?? kvOwnerMarked)(pitch.user_id, ip, now)) return "owner";

    const ua = request.headers.get("user-agent") ?? "";
    const hash = await visitorHash(ip, ua, pitch.id, salt);
    // A visit that crosses UTC midnight keeps merging: yesterday's salt is still in KV (48h TTL).
    const prevSalt = await saltFor(previousUtcDay(now));
    const hashes = prevSalt ? [hash, await visitorHash(ip, ua, pitch.id, prevSalt)] : [hash];
    const at = now.toISOString();
    const delta = Math.min(body.visible_ms, MAX_DWELL_DELTA_MS);
    if (!(await rate(BEACON_PER_VISITOR, `visitor:${hash}`, now))) return "rate_limited";

    const existing: PitchViewRow | null = await store.findRecentVisit(
      pitch.id,
      hashes,
      new Date(now.getTime() - VISIT_MERGE_MS).toISOString(),
    );
    if (existing) {
      await store.touchVisit(existing.id, { last_seen_at: at, add_dwell_ms: delta, sections: body.sections });
      return existing.counted ? "merged" : "filtered";
    }

    // Only an `open` starts a visit. A heartbeat or leave with no live visit (salt
    // rotated, tab idle past the window) is dropped, never counted as a new open.
    if (body.event !== "open") return "no_visit";
    // A new visit needs 3s visible in this beacon (the page only sends `open` after that).
    if (body.visible_ms < OPEN_AFTER_MS) return "too_soon";
    // New visits: at most a few per IP per pitch per day (a new UA string is not a new person),
    // and a hard row ceiling per pitch per day.
    if (!(await rate(NEW_VISITS_PER_IP_PITCH, `new:${ipKey}:${pitch.id}`, now))) return "rate_limited";
    const dayStart = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
    if ((await store.countViewsSince(pitch.id, dayStart)) >= MAX_VIEWS_PER_PITCH_PER_DAY) return "capped";
    // Hashes are only for merging: drop them from this pitch's idle visits.
    await store.scrubVisitorHashes(pitch.id, new Date(now.getTime() - VISIT_MERGE_MS).toISOString());
    const bot = detectBot(ua);
    const { view, inserted } = await store.insertView({
      pitch_id: pitch.id,
      user_id: pitch.user_id,
      started_at: at,
      last_seen_at: at,
      dwell_ms: delta,
      sections: mergeSections([], body.sections),
      country: countryFrom(request),
      device: bot ? null : deviceFromUa(ua),
      referrer_host: body.referrer_host,
      visitor_hash: hash,
      counted: bot == null,
      filtered_reason: bot,
    });
    if (!view.counted) return "filtered";
    return inserted ? "counted" : "merged";
  } catch {
    return "untracked";
  }
}

export async function handleBeacon(request: Request, slug: string): Promise<Response> {
  const outcome = await recordBeacon(request, slug);
  if (outcome === "cross_site") return new Response(null, { status: 403, headers: NO_CONTENT_HEADERS });
  return noContent();
}
