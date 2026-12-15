/**
 * Kit page preview size (range-lock-preview-switch spec §3): Phone (default) or Desktop. Remembered on
 * this device only (a cookie, below), never on the account. Under 1024 the preview is always the phone
 * view; a remembered "desktop" is ignored there, not cleared.
 */

export const KIT_PREVIEW_SIZES = ["phone", "desktop"] as const;
export type KitPreviewSize = (typeof KIT_PREVIEW_SIZES)[number];

export const KIT_PREVIEW_SIZE_DEFAULT: KitPreviewSize = "phone";

/** The desktop frame renders the kit at this layout width, then scales it down to the column. */
export const KIT_PREVIEW_DESKTOP_WIDTH = 1280;
/** Fade height on screen (px), top and bottom, in either frame. Matches the phone screen's 32px radius. */
export const KIT_PREVIEW_FADE_PX = 32;
/** The switch and the desktop frame exist from this width up. */
export const KIT_PREVIEW_WIDE_QUERY = "(min-width: 1024px)";

export function isKitPreviewSize(value: unknown): value is KitPreviewSize {
  return typeof value === "string" && (KIT_PREVIEW_SIZES as readonly string[]).includes(value);
}

/**
 * The choice lives in a first-party cookie (not the account): the server reads it, so a reload with
 * Desktop remembered paints Desktop from the first frame (no Phone flash, no inline script). Not
 * httpOnly: the switch writes it. Not sent anywhere but this origin.
 */
export const KIT_PREVIEW_SIZE_COOKIE = "pitchkit_preview_size";
const ONE_YEAR_S = 60 * 60 * 24 * 365;

/** A cookie value (server: `cookies().get(...)?.value`); anything else is Phone. */
export function parseKitPreviewSize(value: string | null | undefined): KitPreviewSize {
  return isKitPreviewSize(value) ? value : KIT_PREVIEW_SIZE_DEFAULT;
}

/** From a `document.cookie` string; unreadable → Phone. */
export function readKitPreviewSizeCookie(cookie: string | null | undefined): KitPreviewSize {
  if (!cookie) return KIT_PREVIEW_SIZE_DEFAULT;
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === KIT_PREVIEW_SIZE_COOKIE) return parseKitPreviewSize(rest.join("="));
  }
  return KIT_PREVIEW_SIZE_DEFAULT;
}

/** The `document.cookie` assignment that remembers the choice on this device for a year. */
export function kitPreviewSizeCookie(size: KitPreviewSize): string {
  return `${KIT_PREVIEW_SIZE_COOKIE}=${size}; Path=/; Max-Age=${ONE_YEAR_S}; SameSite=Lax`;
}

/** What actually shows: Desktop only when chosen and the window is 1024 or wider. */
export function effectiveKitPreviewSize(choice: KitPreviewSize, wide: boolean): KitPreviewSize {
  return wide && choice === "desktop" ? "desktop" : "phone";
}

/** The Desktop state's address bar (px), above the scaled kit. */
export const KIT_PREVIEW_ADDRESS_BAR_PX = 36;
/** The smallest Desktop scale shown (a 640px canvas); under it the canvas shows the Phone state. */
export const KIT_PREVIEW_MIN_DESKTOP_SCALE = 0.5;

/** Canvas width ÷ 1280 is at least 0.5. */
export function kitPreviewDesktopFits(canvasWidth: number): boolean {
  return Number.isFinite(canvasWidth) && canvasWidth / KIT_PREVIEW_DESKTOP_WIDTH >= KIT_PREVIEW_MIN_DESKTOP_SCALE;
}

/** Canvas width ÷ 1280, never above 1 (0.57 in the 732px canvas at 1440). 0 or less → 1 (unmeasured). */
export function kitPreviewDesktopScale(columnWidth: number): number {
  if (!Number.isFinite(columnWidth) || columnWidth <= 0) return 1;
  return Math.min(1, columnWidth / KIT_PREVIEW_DESKTOP_WIDTH);
}

/** The scaled iframe's own height, so the scaled result fills the screen exactly. */
export function kitPreviewDesktopFrameHeight(screenHeight: number, scale: number): number {
  return scale > 0 ? screenHeight / scale : screenHeight;
}

/** The fade height inside the frame's page, so it measures 32px on screen at any scale. */
export function kitPreviewFadeInFrame(scale: number): number {
  return scale > 0 ? KIT_PREVIEW_FADE_PX / scale : KIT_PREVIEW_FADE_PX;
}
