"use client";

import { useEffect } from "react";
import { PITCHKIT_WMDS_THEME } from "@/lib/kit-profile";
import { KIT_PREVIEW_INERT_SELECTOR, readKitPreviewMessage } from "@/lib/kit-preview-frame";

/**
 * Runs inside `/kit-preview` only. Links and controls are inert (no navigation, out of the tab order;
 * the text stays readable), and the Look repaints from the parent frame's one allowed message.
 */
export function KitPreviewFrameScript() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-kit-preview]");
    if (!root) return;
    const settle = () => {
      for (const el of root.querySelectorAll<HTMLElement>(KIT_PREVIEW_INERT_SELECTOR)) {
        if (!el.inert) {
          el.inert = true;
          el.tabIndex = -1;
        }
      }
    };
    settle();
    const observer = new MutationObserver(settle);
    observer.observe(root, { childList: true, subtree: true });
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return;
      const theme = readKitPreviewMessage(event, window.location.origin);
      if (theme) root.dataset.theme = PITCHKIT_WMDS_THEME[theme];
    };
    window.addEventListener("message", onMessage);
    return () => {
      observer.disconnect();
      window.removeEventListener("message", onMessage);
    };
  }, []);
  return null;
}
