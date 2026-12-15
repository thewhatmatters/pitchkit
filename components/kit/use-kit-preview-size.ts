"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  KIT_PREVIEW_SIZE_DEFAULT,
  KIT_PREVIEW_WIDE_QUERY,
  effectiveKitPreviewSize,
  readKitPreviewSize,
  writeKitPreviewSize,
  type KitPreviewSize,
} from "@/lib/kit-preview-size";

function subscribeWide(onChange: () => void) {
  const list = window.matchMedia(KIT_PREVIEW_WIDE_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The Kit page's Phone / Desktop choice. The server and the first client render are always Phone (no
 * hydration mismatch); the remembered choice is read after mount. `size` is what shows: Phone under
 * 1024 whatever was chosen (the choice is kept, not cleared).
 */
export function useKitPreviewSize(): {
  choice: KitPreviewSize;
  size: KitPreviewSize;
  wide: boolean;
  choose: (next: KitPreviewSize) => void;
} {
  const [choice, setChoice] = useState<KitPreviewSize>(KIT_PREVIEW_SIZE_DEFAULT);
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(KIT_PREVIEW_WIDE_QUERY).matches, () => false);
  useEffect(() => {
    setChoice(readKitPreviewSize(storage()));
  }, []);
  const choose = useCallback((next: KitPreviewSize) => {
    setChoice(next);
    writeKitPreviewSize(storage(), next);
  }, []);
  return { choice, size: effectiveKitPreviewSize(choice, wide), wide, choose };
}
