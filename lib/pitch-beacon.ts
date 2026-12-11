/**
 * `POST /api/v/[slug]` — pitch link view beacon (V1-PLAN-2026-12 §8).
 *
 * A visit counts only when all hold:
 * 1. Real browser: the page sends `open` after 3s visible (server also
 *    requires `visible_ms >= 3000`); link-preview bots never run the script.
 * 2. Not a known bot: user agent checked against `BOT_UA_PATTERNS`; matches
 *    are stored with `counted = false` + `filtered_reason`, never shown.
 * 3. Not the creator: any `pitchkit_session` cookie → nothing stored.
 * 4. One visit per person: same `visitor_hash` within 30 minutes merges into
 *    one row. Hash = sha256(IP + UA + pitch + daily salt); the salt is an
 *    HMAC of the UTC day under `TOKEN_KEY`, so it cannot follow anyone across
 *    days or pitches. Raw IPs are never stored; visitors never get cookies.
 *
 * Every outcome answers 204 with no body and no Set-Cookie, so the endpoint
 * does not reveal whether a slug exists. No SQL / no TOKEN_KEY → tracking off.
 */

import { readSecrets } from "./env";
import { isPitchSection, PITCH_SECTIONS } from "./pitch-views";
import { isPitchSlug, resolvePitchStore, type PitchStore, type PitchViewRow } from "./pitches";
import { isCrossSiteRequest } from "./request-guard";
import { SESSION_COOKIE, readRequestCookie } from "./session";

export const OPEN_AFTER_MS = 3000;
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

/** HMAC-SHA256(secret, "pitch-views:" + UTC day). Rotates daily; never stored. */
export async function dailySalt(secret: string, now: Date): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const day = now.toISOString().slice(0, 10);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`pitch-views:${day}`)));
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
  | "untracked"
  | "invalid"
  | "cross_site";

const NO_CONTENT_HEADERS = { "Cache-Control": "no-store" };

function noContent(): Response {
  return new Response(null, { status: 204, headers: NO_CONTENT_HEADERS });
}

/** Core beacon logic; returns what happened (for tests) without leaking it to the client. */
export async function recordBeacon(
  request: Request,
  slug: string,
  now: Date = new Date(),
  deps: { store?: PitchStore | null; secret?: string | null } = {},
): Promise<BeaconOutcome> {
  if (isCrossSiteRequest(request)) return "cross_site";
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
  const secret = deps.secret !== undefined ? deps.secret : (await readSecrets("route")).TOKEN_KEY;
  if (!secret) return "untracked";

  try {
    const pitch = await store.findBySlug(slug);
    if (!pitch || pitch.archived_at) return "untracked";

    const ua = request.headers.get("user-agent") ?? "";
    const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "unknown";
    const hash = await visitorHash(ip, ua, pitch.id, await dailySalt(secret, now));
    const at = now.toISOString();
    const delta = Math.min(body.visible_ms, MAX_DWELL_DELTA_MS);

    const existing: PitchViewRow | null = await store.findRecentVisit(
      pitch.id,
      hash,
      new Date(now.getTime() - VISIT_MERGE_MS).toISOString(),
    );
    if (existing) {
      await store.updateView(existing.id, {
        last_seen_at: at,
        dwell_ms: existing.dwell_ms + delta,
        sections: mergeSections(existing.sections, body.sections),
      });
      return existing.counted ? "merged" : "filtered";
    }

    // A new visit needs 3s visible in this beacon (the page only sends `open` after that).
    if (body.visible_ms < OPEN_AFTER_MS) return "too_soon";
    const bot = detectBot(ua);
    await store.insertView({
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
    return bot ? "filtered" : "counted";
  } catch {
    return "untracked";
  }
}

export async function handleBeacon(request: Request, slug: string): Promise<Response> {
  const outcome = await recordBeacon(request, slug);
  if (outcome === "cross_site") return new Response(null, { status: 403, headers: NO_CONTENT_HEADERS });
  return noContent();
}
