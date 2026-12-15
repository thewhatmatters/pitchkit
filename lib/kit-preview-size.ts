/**
 * Kit page preview size (range-lock-preview-switch spec §3): Phone (default) or Desktop. Remembered on
 * this device only (localStorage), never on the account. Under 1024 the preview is always the phone
 * view; a remembered "desktop" is ignored there, not cleared.
 */

export const KIT_PREVIEW_SIZES = ["phone", "desktop"] as const;
export type KitPreviewSize = (typeof KIT_PREVIEW_SIZES)[number];

export const KIT_PREVIEW_SIZE_DEFAULT: KitPreviewSize = "phone";
export const KIT_PREVIEW_SIZE_KEY = "pitchkit:kit-preview-size";

/** The desktop frame renders the kit at this layout width, then scales it down to the column. */
export const KIT_PREVIEW_DESKTOP_WIDTH = 1280;
/** Fade height on screen (px), top and bottom, in either frame. Matches the phone screen's 32px radius. */
export const KIT_PREVIEW_FADE_PX = 32;
/** The switch and the desktop frame exist from this width up. */
export const KIT_PREVIEW_WIDE_QUERY = "(min-width: 1024px)";

export function isKitPreviewSize(value: unknown): value is KitPreviewSize {
  return typeof value === "string" && (KIT_PREVIEW_SIZES as readonly string[]).includes(value);
}

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

/** The remembered choice; anything unreadable (no storage, private mode, junk) is Phone. */
export function readKitPreviewSize(storage: ReadStorage | null | undefined): KitPreviewSize {
  try {
    const value = storage?.getItem(KIT_PREVIEW_SIZE_KEY);
    return isKitPreviewSize(value) ? value : KIT_PREVIEW_SIZE_DEFAULT;
  } catch {
    return KIT_PREVIEW_SIZE_DEFAULT;
  }
}

/** Remembers the choice; a full or blocked storage is ignored (the switch still works this visit). */
export function writeKitPreviewSize(storage: WriteStorage | null | undefined, size: KitPreviewSize): void {
  try {
    storage?.setItem(KIT_PREVIEW_SIZE_KEY, size);
  } catch {
    // Storage refused: nothing to remember.
  }
}

/** What actually shows: Desktop only when chosen and the window is 1024 or wider. */
export function effectiveKitPreviewSize(choice: KitPreviewSize, wide: boolean): KitPreviewSize {
  return wide && choice === "desktop" ? "desktop" : "phone";
}

/** Column width ÷ 1280, never above 1 (0.89 in the 1140px column at 1440). 0 or less → 1 (unmeasured). */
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
