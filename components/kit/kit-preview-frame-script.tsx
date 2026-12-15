"use client";

import { useEffect } from "react";
import { PITCHKIT_WMDS_THEME } from "@/lib/kit-profile";
import {
  KIT_PREVIEW_FADE_VAR,
  KIT_PREVIEW_INERT_SELECTOR,
  KIT_PREVIEW_SCROLLER_SELECTOR,
  KIT_PREVIEW_SCROLL_ATTR,
  readKitPreviewMessage,
} from "@/lib/kit-preview-frame";
import { KIT_PREVIEW_WIDE_QUERY, kitPreviewFadeInFrame } from "@/lib/kit-preview-size";

/**
 * Runs inside `/kit-preview` only. Links and controls are inert (no navigation, out of the tab order;
 * the text stays readable), and the Look repaints from the parent frame's one allowed message.
 *
 * When the Kit page is 1024 or wider the kit scrolls inside this page (`data-kit-scroll` on `<html>`:
 * the `[data-kit-scroller]` wrapper is full height, no scroll bar, WMDS `scroll-fade-y`). The fade is
 * 32px on screen: in the desktop size the frame is scaled, so the height here is 32 ÷ scale, where the
 * scale is the frame's drawn width over this page's own width. Set after hydration, here, so the
 * server HTML and the first client render match.
 */
export function KitPreviewFrameScript() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-kit-preview]");
    if (!root) return;
    const settle = () => {
      for (const el of root.querySelectorAll<HTMLElement>(KIT_PREVIEW_INERT_SELECTOR)) {
        if (!el.inert && !el.matches(KIT_PREVIEW_SCROLLER_SELECTOR)) {
          el.inert = true;
          el.tabIndex = -1;
        }
      }
    };
    settle();
    const scroller = root.querySelector<HTMLElement>(KIT_PREVIEW_SCROLLER_SELECTOR);
    const parentWindow = window.parent !== window ? window.parent : null;
    const wide = parentWindow?.matchMedia(KIT_PREVIEW_WIDE_QUERY);
    const html = document.documentElement;
    // Safari and every iOS browser (WebKit) but not Chromium, which updates the size live and would
    // lose the fade for a moment on each restart while the window is resized.
    const webkitOnly = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR/.test(navigator.userAgent);
    const sync = () => {
      const scrolls = wide?.matches === true;
      html.toggleAttribute(KIT_PREVIEW_SCROLL_ATTR, scrolls);
      const drawn = window.frameElement?.getBoundingClientRect().width ?? 0;
      const scale = drawn > 0 && window.innerWidth > 0 ? drawn / window.innerWidth : 1;
      const fade = `${kitPreviewFadeInFrame(scale)}px`;
      if (html.style.getPropertyValue(KIT_PREVIEW_FADE_VAR) !== fade) {
        html.style.setProperty(KIT_PREVIEW_FADE_VAR, fade);
        // WebKit resolves the var() inside WMDS scroll-fade-y's @keyframes once, when the scroll
        // animation starts, and keeps it when the size changes later (Phone → Desktop, a resize):
        // restart the utility's own animation so it picks up the new size (WebKit only).
        if (scroller && scrolls && webkitOnly) {
          scroller.style.animation = "none";
          void scroller.offsetHeight;
          scroller.style.removeProperty("animation");
        }
      }
      // Keyboard: the scroller takes focus when the frame does, so arrows, Page Up / Down, Space,
      // Home and End scroll it (there is nothing else to focus inside).
      if (scroller) {
        if (scrolls) scroller.tabIndex = -1;
        else scroller.removeAttribute("tabindex");
      }
    };
    sync();
    // A press inside focuses the scroller itself (no ring); only keyboard entry is moved here.
    let pressedAt = 0;
    const onPress = () => {
      pressedAt = Date.now();
    };
    const onFocus = () => {
      if (Date.now() - pressedAt < 500) return;
      // Nothing inside the kit takes focus (links are inert), so whatever has it is not the kit's.
      if (scroller && html.hasAttribute(KIT_PREVIEW_SCROLL_ATTR) && !root.contains(document.activeElement)) {
        scroller.focus({ preventScroll: true });
      }
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("resize", sync);
    parentWindow?.addEventListener("resize", sync);
    wide?.addEventListener("change", sync);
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
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("resize", sync);
      parentWindow?.removeEventListener("resize", sync);
      wide?.removeEventListener("change", sync);
    };
  }, []);
  return null;
}
