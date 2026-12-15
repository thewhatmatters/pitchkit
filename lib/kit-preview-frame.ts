/**
 * The owner Kit page's phone frame and the `/kit-preview` page inside it: the path, the one message the
 * frame sends (the Look, from the allowed list), and where the preview scrolls after a save.
 * Client-safe: no I/O.
 */

import { isPitchKitTheme, type PitchKitTheme } from "./kit-profile";

export const KIT_PREVIEW_PATH = "/kit-preview";

/** Headers on `/kit-preview` (next.config.ts): never indexed or cached, framed only by this origin. */
export const KIT_PREVIEW_HEADERS = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
] as const;

export const KIT_PREVIEW_MESSAGE = "pitchkit:kit-preview-theme";
export type KitPreviewMessage = { type: typeof KIT_PREVIEW_MESSAGE; theme: PitchKitTheme };

export function kitPreviewMessage(theme: PitchKitTheme): KitPreviewMessage {
  return { type: KIT_PREVIEW_MESSAGE, theme };
}

/** Accept only our own origin and only `{ type, theme }` with a theme from the allowed list. */
export function readKitPreviewMessage(event: { origin: string; data: unknown }, ownOrigin: string): PitchKitTheme | null {
  if (event.origin !== ownOrigin) return null;
  const data = event.data;
  if (data == null || typeof data !== "object") return null;
  const { type, theme, ...rest } = data as Record<string, unknown>;
  if (type !== KIT_PREVIEW_MESSAGE || Object.keys(rest).length > 0) return null;
  return isPitchKitTheme(theme) ? theme : null;
}

/**
 * Desktop frames (phone or desktop size, 1024 and up) scroll the kit inside `/kit-preview`: the Kit page
 * sets this attribute on the frame page's `<html>`, and the `[data-kit-scroller]` wrapper becomes the
 * full-height scroller (no scroll bar, WMDS `scroll-fade-y`). Without it (phones) the page is as tall as
 * the kit and the Kit page grows the frame to fit.
 */
export const KIT_PREVIEW_SCROLL_ATTR = "data-kit-scroll";
export const KIT_PREVIEW_SCROLLER_SELECTOR = "[data-kit-scroller]";
/** Set on the frame page's `<html>` with the fade height in its own pixels (32px on screen at any scale). */
export const KIT_PREVIEW_FADE_VAR = "--kit-preview-fade";

/** What the preview scrolls to after a dialog saves (phone layout ids in KitProfileLayout). */
export type KitPreviewTarget = "profile" | "rates" | "brands" | "posts" | "contact";
export const KIT_PREVIEW_ANCHORS: Record<KitPreviewTarget, string | null> = {
  profile: null,
  rates: "rates-phone",
  brands: "brands",
  posts: "posts",
  contact: "contact",
};
/** The desktop-size kit (1280px) lays some parts out elsewhere: used when the phone id isn't rendered. */
export const KIT_PREVIEW_WIDE_ANCHORS: Partial<Record<KitPreviewTarget, string>> = { rates: "rates" };

/** Interactive elements made inert in the preview: links and controls do nothing, and leave the tab order. */
export const KIT_PREVIEW_INERT_SELECTOR = "a[href], button, input, select, textarea, summary, [tabindex], [role='button'], [role='link']";

/** `/kit-preview` and everything under it (`/kit-preview/…` is a 404, and still carries the headers). */
export function isKitPreviewPath(pathname: string): boolean {
  return pathname === KIT_PREVIEW_PATH || pathname.startsWith(`${KIT_PREVIEW_PATH}/`);
}

/**
 * The worker sets the same headers on every response under `/kit-preview`, 404s included, so Next's own
 * Cache-Control for dynamic pages can't loosen them (next.config `headers()` sets them too).
 */
export function withKitPreviewHeaders(pathname: string, response: Response): Response {
  if (!isKitPreviewPath(pathname)) return response;
  const headers = new Headers(response.headers);
  for (const { key, value } of KIT_PREVIEW_HEADERS) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
