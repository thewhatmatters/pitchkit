"use client";

import { useEffect } from "react";

const OPEN_AFTER_MS = 3000;
const HEARTBEAT_MS = 15000;
const SECTION_DWELL_MS = 1000;

type Event = "open" | "heartbeat" | "leave";

/**
 * Pitch link view beacon (V1-PLAN-2026-12 §8). Sends `open` only after the
 * page has been visible for 3 seconds, a heartbeat every 15 seconds while
 * visible, each `data-pitch-section` once it has been at least half on screen
 * for 1 second, and a last `leave` via sendBeacon when the page is hidden.
 * No cookies, no storage, no identifiers: the server derives a daily hash.
 */
export function PitchBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    const url = `/api/v/${encodeURIComponent(slug)}`;
    let visibleMs = 0;
    let reportedMs = 0;
    let since: number | null = document.visibilityState === "visible" ? performance.now() : null;
    let opened = false;
    const reported = new Set<string>();
    const pending = new Set<string>();
    const dwellTimers = new Map<Element, number>();

    const tick = () => {
      if (since != null) {
        const t = performance.now();
        visibleMs += t - since;
        since = t;
      }
    };

    const send = (event: Event) => {
      tick();
      const body = JSON.stringify({
        event,
        visible_ms: Math.round(visibleMs - reportedMs),
        sections: [...pending],
        referrer: event === "open" ? document.referrer : undefined,
      });
      reportedMs = visibleMs;
      for (const s of pending) reported.add(s);
      pending.clear();
      if (event === "leave" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon(url, body);
        return;
      }
      void fetch(url, { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } }).catch(
        () => undefined,
      );
    };

    const clock = window.setInterval(() => {
      tick();
      if (!opened && visibleMs >= OPEN_AFTER_MS) {
        opened = true;
        send("open");
      }
    }, 500);

    const heartbeat = window.setInterval(() => {
      if (opened && document.visibilityState === "visible") send("heartbeat");
    }, HEARTBEAT_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        since = performance.now();
      } else {
        tick();
        since = null;
        if (opened) send("leave");
      }
    };
    const onPageHide = () => {
      if (opened && document.visibilityState === "visible") send("leave");
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const name = (entry.target as HTMLElement).dataset.pitchSection;
                if (!name || reported.has(name) || pending.has(name)) continue;
                if (entry.intersectionRatio >= 0.5) {
                  if (!dwellTimers.has(entry.target)) {
                    dwellTimers.set(
                      entry.target,
                      window.setTimeout(() => {
                        dwellTimers.delete(entry.target);
                        pending.add(name);
                        if (opened) send("heartbeat");
                      }, SECTION_DWELL_MS),
                    );
                  }
                } else {
                  window.clearTimeout(dwellTimers.get(entry.target));
                  dwellTimers.delete(entry.target);
                }
              }
            },
            { threshold: [0, 0.5, 1] },
          )
        : null;
    if (observer) {
      for (const el of document.querySelectorAll("[data-pitch-section]")) observer.observe(el);
    }

    return () => {
      window.clearInterval(clock);
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      observer?.disconnect();
      for (const t of dwellTimers.values()) window.clearTimeout(t);
    };
  }, [slug]);

  return null;
}
