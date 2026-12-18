"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Button, Notice, Skeleton } from "@/components/wmds";
import {
  KIT_PREVIEW_CAPTION,
  KIT_PREVIEW_DEVICE,
  KIT_PREVIEW_EYEBROW,
  KIT_PREVIEW_FAILED,
  KIT_PREVIEW_LOADING,
  KIT_PREVIEW_READING_NOTE,
  KIT_PREVIEW_RETRY,
  KIT_PREVIEW_SHOW_ALL,
  KIT_PREVIEW_SHOW_LESS,
  KIT_PREVIEW_TITLE,
  kitPreviewOfflineLine,
} from "@/lib/copy";
import { KIT_PREVIEW_ANCHORS, KIT_PREVIEW_PATH, kitPreviewMessage, type KitPreviewTarget } from "@/lib/kit-preview-frame";
import { PITCHKIT_WMDS_THEME, type PitchKitTheme } from "@/lib/kit-profile";

/** The preview gives up waiting after this long and offers Try again. */
const LOAD_TIMEOUT_MS = 20_000;
/** Phones: the kit shows this much before "Show the whole kit". */
const PHONE_CLIP_PX = 560;
const DESKTOP = "(min-width: 1024px)";

export type KitFullPreviewProps = {
  /** Bumps after each dialog save: the preview reloads, then scrolls to `target`. */
  version: number;
  target: KitPreviewTarget | null;
  theme: PitchKitTheme;
  /** `?sample=kit` on the demo (same gate as `/k/demo?sample=kit`, applied again by the route). */
  sample: boolean;
  /** Preview builds, demo only: `?state=randy|kit-ranked|kit-mixed` (+ `at`) passed to the frame (the route gates it again). */
  fixture?: { state: string; at?: string } | null;
  reading: boolean;
  offline: boolean;
  /** `Dec 11, 2026`: the last saved numbers (offline line). */
  savedOn: string | null;
  /** Edit mode on phones: the kit starts expanded. */
  editing: boolean;
  /**
   * A dialog is open (Past brands and Posts save while open). The scroll to the changed part waits
   * until the dialog has closed and handed focus back to its row, so the row keeps focus and the
   * change ends in view in every engine (Chromium scrolls to the refocused row; WebKit after a tap doesn't).
   */
  holdScroll?: boolean;
  identity: { name: string; handle: string; avatarUrl: string | undefined; intro: string | null };
};

type FrameState = "loading" | "ready" | "failed";

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Kit page (kit-full-preview spec §1): the whole public kit as brands see it. Desktop: a phone frame
 * (438px, 12px `fg` bezel) that scrolls inside and sticks under the top bar. Phones: a hairline frame
 * that shows the first 560px, then "Show the whole kit" grows it to the kit's full height (no inner
 * scroll). The kit is an iframe of `/kit-preview`: the owner's own public kit through the same loader
 * and component as `/k/[handle]`, with links inert. First sync draws the identity with skeletons
 * in-page instead (there is nothing to frame yet).
 */
export function KitFullPreview(props: KitFullPreviewProps) {
  const { version, target, theme, reading, offline, editing } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<FrameState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(editing);
  const [height, setHeight] = useState<number | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const targetRef = useRef(target);
  targetRef.current = target;
  const loadedVersion = useRef<number | null>(null);
  const pendingScroll = useRef<KitPreviewTarget | null>(null);
  const holdRef = useRef(props.holdScroll ?? false);
  holdRef.current = props.holdScroll ?? false;

  // A save's scroll held while a dialog was open runs once it has closed and focus has gone back.
  useEffect(() => {
    if (props.holdScroll || pendingScroll.current == null) return;
    const target = pendingScroll.current;
    return afterDialogsClose(() => {
      pendingScroll.current = null;
      if (frame.current) scrollPreview(frame.current, target);
    });
  }, [props.holdScroll]);

  useEffect(() => {
    if (editing) setExpanded(true);
  }, [editing]);

  const query = new URLSearchParams();
  if (props.sample) query.set("sample", "kit");
  if (props.fixture) {
    query.set("state", props.fixture.state);
    if (props.fixture.at) query.set("at", props.fixture.at);
  }
  query.set("v", `${version}.${attempt}`);
  const src = `${KIT_PREVIEW_PATH}?${query.toString()}`;

  // A new src (save or Try again) starts loading again; no answer in time → the failed state.
  useEffect(() => {
    if (reading) return;
    setState("loading");
    const timer = window.setTimeout(() => setState((s) => (s === "loading" ? "failed" : s)), LOAD_TIMEOUT_MS);
    // The server-rendered iframe can finish loading before hydration attaches onLoad: catch up.
    const doc = frame.current?.contentDocument;
    if (doc && doc.readyState === "complete" && doc.location.href !== "about:blank") onLoadRef.current();
    return () => window.clearTimeout(timer);
  }, [src, reading]);

  const send = useCallback((next: PitchKitTheme) => {
    // Same origin only, never "*": the page inside checks the origin and the message shape again.
    frame.current?.contentWindow?.postMessage(kitPreviewMessage(next), window.location.origin);
  }, []);

  // Look changes repaint the preview at once (the saved Look is what the next reload reads).
  useEffect(() => {
    if (state === "ready") send(theme);
  }, [theme, state, send]);

  // Phones: the frame is as tall as the kit; it follows the kit's height while it renders.
  useEffect(() => {
    const iframe = frame.current;
    const doc = iframe?.contentDocument;
    const root = doc?.querySelector<HTMLElement>("[data-kit-preview]");
    if (state !== "ready" || !root || !doc?.defaultView) return;
    const measure = () => setHeight(Math.ceil(root.getBoundingClientRect().height));
    measure();
    const Observer = (doc.defaultView as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver;
    const observer = new Observer(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [state]);

  const onLoadRef = useRef(() => {});
  onLoadRef.current = onLoad;

  function onLoad() {
    const iframe = frame.current;
    const doc = iframe?.contentDocument;
    const root = doc?.querySelector<HTMLElement>("[data-kit-preview]");
    // A 404, an error page or a sign-in redirect has no kit root: say so and offer Try again.
    if (!iframe || !doc || !root) {
      setState("failed");
      return;
    }
    setState("ready");
    send(themeRef.current);
    // Only a save's reload scrolls (not the first load or Try again).
    const scrollTo = loadedVersion.current != null && loadedVersion.current !== version ? targetRef.current : null;
    loadedVersion.current = version;
    if (scrollTo && holdRef.current) pendingScroll.current = scrollTo;
    // Even with no dialog held open, wait out a closing one (Profile and Rates close on save).
    else if (scrollTo) afterDialogsClose(() => scrollPreview(iframe, scrollTo));
  }

  const desktopLine = (
    <div aria-hidden className="flex items-center justify-between gap-3 max-lg:hidden">
      <span className="type-eyebrow text-muted">{KIT_PREVIEW_EYEBROW}</span>
      <span className="type-eyebrow text-muted">{KIT_PREVIEW_DEVICE}</span>
    </div>
  );

  const overlay =
    state === "loading" && !reading ? (
      <PreviewSkeleton label={KIT_PREVIEW_LOADING} />
    ) : state === "failed" && !reading ? (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-body p-6 text-center">
        <p className="type-body text-fg">{KIT_PREVIEW_FAILED}</p>
        <Button role="outline" size="lg" onClick={() => setAttempt((n) => n + 1)}>
          {KIT_PREVIEW_RETRY}
        </Button>
      </div>
    ) : null;

  const inside = reading ? (
    <ReadingKit identity={props.identity} theme={theme} />
  ) : (
    <iframe
      ref={frame}
      key={src}
      src={src}
      title={KIT_PREVIEW_TITLE}
      onLoad={onLoad}
      // Our own page, still boxed in: no top navigation, popups or form posts from inside.
      sandbox="allow-same-origin allow-scripts"
      className="block w-full border-0 bg-body lg:h-full"
      style={height != null ? ({ "--kit-preview-h": `${height}px` } as React.CSSProperties) : undefined}
      data-kit-frame=""
    />
  );

  const clipped = !expanded;

  return (
    <section aria-label={KIT_PREVIEW_TITLE} className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-22">
      {desktopLine}
      <p className="type-label text-fg lg:hidden">{KIT_PREVIEW_EYEBROW}</p>
      {reading ? <Notice tone="info" title={KIT_PREVIEW_READING_NOTE} /> : null}
      <div className={offline ? "opacity-60" : undefined}>
        {/* Desktop: the bezel is decorative; the screen is 414px wide and scrolls inside. */}
        <div className="lg:w-[438px] lg:rounded-[44px] lg:bg-fg lg:p-3">
          <div
            className={[
              "relative overflow-hidden bg-body",
              "max-lg:rounded-2xl max-lg:shadow-hairline",
              "lg:h-[clamp(520px,calc(100dvh-160px),780px)] lg:rounded-[32px]",
              clipped ? "max-lg:max-h-[560px]" : "",
            ].join(" ")}
          >
            <div className="lg:h-full max-lg:[&>iframe]:h-[var(--kit-preview-h,560px)]">{inside}</div>
            {overlay}
            {clipped ? (
              <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-body to-transparent lg:hidden" />
            ) : null}
          </div>
        </div>
      </div>
      {offline && props.savedOn ? <p className="type-caption text-muted">{kitPreviewOfflineLine(props.savedOn)}</p> : null}
      {/* First sync and offline have their own line; the "whole kit, live" caption is for the live kit only. */}
      {reading || offline ? null : <p className="type-caption text-muted max-lg:hidden">{KIT_PREVIEW_CAPTION}</p>}
      <div className="lg:hidden">
        <Button role="outline" size="lg" className="w-full" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {expanded ? KIT_PREVIEW_SHOW_LESS : KIT_PREVIEW_SHOW_ALL}
        </Button>
      </div>
    </section>
  );
}

/**
 * Runs `run` once no dialog is left in the page (they animate out) and one more frame has passed, so
 * the dialog's own focus return to the opening row has happened. Returns a cancel.
 */
function afterDialogsClose(run: () => void): () => void {
  let frame = 0;
  let frames = 0;
  const open = () => document.querySelector('[role="dialog"], [role="alertdialog"]') != null;
  const tick = () => {
    if (open() && ++frames < 120) {
      frame = window.requestAnimationFrame(tick);
      return;
    }
    frame = window.requestAnimationFrame(() => run());
  };
  frame = window.requestAnimationFrame(tick);
  return () => window.cancelAnimationFrame(frame);
}

/** After a save: the changed part comes into view (inside the frame on desktop, the page on phones). */
function scrollPreview(iframe: HTMLIFrameElement, target: KitPreviewTarget) {
  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) return;
  const behavior: ScrollBehavior = reducedMotion() ? "auto" : "smooth";
  const anchor = KIT_PREVIEW_ANCHORS[target];
  const el = anchor ? doc.getElementById(anchor) : null;
  const offset = el ? el.getBoundingClientRect().top + win.scrollY : 0;
  if (window.matchMedia(DESKTOP).matches) {
    win.scrollTo({ top: Math.max(0, offset - 16), behavior });
  } else {
    // Phones: the frame has no inner scroll, so the page moves (below the sticky top bar).
    const top = iframe.getBoundingClientRect().top + window.scrollY + offset - 96;
    window.scrollTo({ top: Math.max(0, top), behavior });
  }
}

function PreviewSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="absolute inset-0 flex flex-col gap-4 bg-body p-6">
      <Skeleton radius="full" width={64} height={64} />
      <Skeleton width="66%" height={20} />
      <Skeleton width="50%" height={16} />
      <Skeleton width="75%" height={16} />
      <div className="mt-2 grid grid-cols-3 gap-3">
        <Skeleton height={64} />
        <Skeleton height={64} />
        <Skeleton height={64} />
      </div>
    </div>
  );
}

/** First sync: the kit so far. Name, handle and intro show; numbers and posts are skeletons. */
function ReadingKit({ identity, theme }: { identity: KitFullPreviewProps["identity"]; theme: PitchKitTheme }) {
  return (
    <div data-theme={PITCHKIT_WMDS_THEME[theme]} className="flex flex-col gap-5 bg-body p-6 text-fg lg:h-full lg:overflow-y-auto">
      <Avatar name={identity.name} src={identity.avatarUrl} size="lg" />
      <div className="flex flex-col gap-1">
        <p className="type-heading-4 text-fg [overflow-wrap:anywhere]">{identity.name}</p>
        <p className="type-supporting text-muted">@{identity.handle}</p>
      </div>
      {identity.intro ? <p className="type-body text-fg [overflow-wrap:anywhere]">{identity.intro}</p> : null}
      <div aria-hidden className="grid grid-cols-3 gap-3">
        <Skeleton height={64} />
        <Skeleton height={64} />
        <Skeleton height={64} />
      </div>
      <div aria-hidden className="grid grid-cols-3 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} index={i} height="auto" className="aspect-square" />
        ))}
      </div>
    </div>
  );
}
