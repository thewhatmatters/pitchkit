"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  KIT_PREVIEW_WIDE_QUERY,
  effectiveKitPreviewSize,
  kitPreviewSizeCookie,
  readKitPreviewSizeCookie,
  type KitPreviewSize,
} from "@/lib/kit-preview-size";

function subscribeWide(onChange: () => void) {
  const list = window.matchMedia(KIT_PREVIEW_WIDE_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

function readCookie(): string | null {
  try {
    return document.cookie;
  } catch {
    return null;
  }
}

/**
 * The Kit page's Phone / Desktop choice. `initial` is the server's read of the cookie, so the server
 * render, the first paint and hydration all agree (Desktop remembered paints Desktop at once). Until
 * hydration the window counts as wide when Desktop was chosen; the Desktop markup is lg-only, so a
 * narrow window still draws the phone view, and after hydration `size` is Phone under 1024 (the
 * choice is kept, not cleared).
 */
export function useKitPreviewSize(initial: KitPreviewSize): {
  choice: KitPreviewSize;
  size: KitPreviewSize;
  wide: boolean;
  choose: (next: KitPreviewSize) => void;
} {
  const [choice, setChoice] = useState<KitPreviewSize>(initial);
  const wide = useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(KIT_PREVIEW_WIDE_QUERY).matches,
    () => initial === "desktop",
  );
  // The Kit tab can mount again later in the visit (tab switches): follow the cookie, not the load.
  useEffect(() => {
    setChoice(readKitPreviewSizeCookie(readCookie()));
  }, []);
  const choose = useCallback((next: KitPreviewSize) => {
    setChoice(next);
    try {
      document.cookie = kitPreviewSizeCookie(next);
    } catch {
      // Cookies refused: the switch still works for this visit.
    }
  }, []);
  return { choice, size: effectiveKitPreviewSize(choice, wide), wide, choose };
}
