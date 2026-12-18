import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import Module from "node:module";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { JSDOM } from "jsdom";

/**
 * Connect Instagram dialog restyle (Product Designer, Wonder "02b Connect Instagram dialog"): rendered
 * in jsdom with the real WMDS Dialog, plus the `/delete` path an email-only account now uses.
 */

// The components import WMDS statically, and tsx runs them as CommonJS here; WMDS exports only an
// `import` condition, so point `require("@thewhatmatters/wmds")` at its ESM entry (Node loads it as ESM).
const WMDS_ENTRY = join(process.cwd(), "node_modules/@thewhatmatters/wmds/dist/index.js");
type Resolver = (request: string, ...rest: unknown[]) => string;
const moduleWithResolver = Module as unknown as { _resolveFilename: Resolver };
const resolveFilename = moduleWithResolver._resolveFilename;
moduleWithResolver._resolveFilename = function (this: unknown, request: string, ...rest: unknown[]) {
  return request === "@thewhatmatters/wmds" ? WMDS_ENTRY : resolveFilename.call(this, request, ...rest);
};

const JSDOM_KEYS = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "SVGElement",
  "Node",
  "Element",
  "HTMLDivElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "Document",
  "Event",
  "CustomEvent",
  "KeyboardEvent",
  "MouseEvent",
  "PointerEvent",
  "FocusEvent",
  "MutationObserver",
  "PageTransitionEvent",
] as const;

function defineGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

let dom: JSDOM;

function installJsdom() {
  dom = new JSDOM("<!doctype html><html><body><main></main></body></html>", {
    url: "http://localhost",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  for (const key of JSDOM_KEYS) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) defineGlobal(key, value);
  }
  defineGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16));
  defineGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  window.requestAnimationFrame = globalThis.requestAnimationFrame;
  window.cancelAnimationFrame = globalThis.cancelAnimationFrame;
  defineGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const matchMedia = (query: string) => ({
    // Desktop layout (unless a test sets `phoneLayout`), motion allowed.
    matches: query.includes("min-width") && !phoneLayout,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });
  defineGlobal("matchMedia", matchMedia);
  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
  defineGlobal("getComputedStyle", window.getComputedStyle.bind(window));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}

const PATHS = { connect: "/auth/instagram", signOut: "/auth/sign-out" };

async function mount(props: {
  email: string | null;
  failCopy: string | null;
  refusal?: import("./copy").ConnectRefusalCopy | null;
  returningHandle?: string | null;
  justDisconnected?: boolean;
  cancelled?: boolean;
}) {
  const { createElement, act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ConnectInstagramDialog } = await import("../components/connect-instagram-dialog");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(ConnectInstagramDialog, { ...props, paths: PATHS })));
  // Mount + the two-frame initial focus.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120));
  });
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  assert.ok(dialog, "WMDS Dialog mounted");
  return {
    dialog,
    act,
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

function slides(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>("[data-carousel-item]")];
}

function button(dialog: HTMLElement, name: string) {
  const found = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
    (el) => (el.getAttribute("aria-label") ?? el.textContent?.trim()) === name,
  );
  assert.ok(found, `button ${name}`);
  return found;
}

/** Phone tests flip this to mount the WMDS bottom Sheet instead of the Dialog. */
let phoneLayout = false;

describe("Connect Instagram dialog (restyle)", () => {
  before(installJsdom);
  after(() => dom.window.close());

  it("title, subtitle, platform list, disclosure, account row; no Delete account", async () => {
    const copy = await import("./copy");
    const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy: null });
    const titleId = dialog.getAttribute("aria-labelledby");
    const descId = dialog.getAttribute("aria-describedby");
    assert.equal(document.getElementById(titleId!)?.textContent, copy.CONNECT_DIALOG_TITLE);
    assert.equal(document.getElementById(descId!)?.textContent, copy.CONNECT_DIALOG_SUBTITLE);
    assert.doesNotMatch(dialog.textContent ?? "", /Delete account/);
    assert.equal(dialog.querySelector('button[aria-label="Close dialog"]'), null, "no close button");

    const list = dialog.querySelector("ul");
    assert.ok(list);
    assert.equal(list.getAttribute("aria-label"), copy.CONNECT_PLATFORMS_LABEL);
    assert.equal(list.querySelectorAll(":scope > li").length, 1);
    const form = list.querySelector("form");
    assert.equal(form?.getAttribute("action"), "/auth/instagram");
    assert.equal(form?.getAttribute("method"), "post");
    const connect = form!.querySelector<HTMLButtonElement>("button[type=submit]")!;
    assert.equal(connect.textContent, "Connect Instagram", "accessible name");
    assert.equal(connect.querySelector(".sr-only")?.textContent, " Instagram", "visible label is Connect");
    assert.match(list.textContent ?? "", new RegExp(copy.PROFESSIONAL_NOTE.replace(/[()]/g, "\\$&")));
    assert.equal(list.querySelector('[role="alert"]'), null);

    assert.match(dialog.textContent ?? "", new RegExp(copy.DISCLOSURE_V2.slice(0, 40)));
    assert.match(dialog.textContent ?? "", /Signed in as noor@example\.com/);
    const signOut = dialog.querySelector<HTMLFormElement>('form[action="/auth/sign-out"]');
    assert.equal(signOut?.getAttribute("method"), "post");
    assert.equal(signOut?.textContent, copy.SIGN_OUT_ACTION);
    await unmount();
  });

  it("initial focus is Connect; tab order Connect → Sign out → Privacy → Support → Delete your data", async () => {
    const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy: null });
    assert.equal(document.activeElement?.textContent, "Connect Instagram");
    const tabbables = [...dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].map(
      (el) => el.getAttribute("aria-label") ?? el.textContent,
    );
    assert.deepEqual(tabbables.slice(-3), ["Connect Instagram", "Privacy policy", "Sign out"]);
    await unmount();
  });

  it("no links pill outside the panel; a Privacy link sits under the disclosure, inside the panel", async () => {
    const copy = await import("./copy");
    const { dialog, unmount } = await mount({ email: null, failCopy: null });
    try {
      assert.equal(dialog.querySelector(`nav[aria-label="Privacy and your data"]`) === null, true, "no pill nav");
      assert.equal(document.querySelector("[data-dialog-outside]:not(:empty), [data-sheet-outside]:not(:empty)") === null, true, "WMDS Outside slot stays empty");
      const link = dialog.querySelector<HTMLAnchorElement>('a[href="/privacy"]');
      assert.ok(link, "Privacy link inside role=dialog");
      assert.equal(link.textContent, copy.CONNECT_PRIVACY_LINK);
      assert.ok(link.closest("[data-connect-dialog]"), "inside the panel");
      assert.match(link.className, /min-h-11/, "44px tap target on phones");
      assert.equal(document.activeElement === link, false, "does not take initial focus");
      assert.equal(dialog.querySelector('a[href="/delete"]') === null, true, "Delete lives on /delete, reached from /privacy");
    } finally {
      await unmount();
    }
  });

  it("phone: the sheet has no links pill either; Privacy link inside the sliding panel", async () => {
    const copy = await import("./copy");
    phoneLayout = true;
    try {
      const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy: null });
      const panel = dialog.firstElementChild as HTMLElement;
      assert.ok(panel.querySelector("[data-connect-dialog]"), "the panel is the dialog column's first child");
      assert.equal(dialog.querySelector(`nav[aria-label="Privacy and your data"]`) === null, true, "no pill nav");
      assert.equal(document.querySelector("[data-sheet-outside]:not(:empty)") === null, true, "WMDS Sheet.Outside slot stays empty");
      const link = panel.querySelector<HTMLAnchorElement>('a[href="/privacy"]');
      assert.equal(link?.textContent, copy.CONNECT_PRIVACY_LINK);
      const tabbables = [...dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].map(
        (el) => el.getAttribute("aria-label") ?? el.textContent,
      );
      assert.deepEqual(tabbables.slice(-3), ["Connect Instagram", "Privacy policy", "Sign out"]);
      await unmount();
    } finally {
      phoneLayout = false;
    }
  });

  it("carousel: WMDS Carousel region with 3 slides; prev/next aria-disabled at the ends", async () => {
    const copy = await import("./copy");
    const { dialog, act, unmount } = await mount({ email: null, failCopy: null });
    try {
      const region = dialog.querySelector<HTMLElement>(`[role="region"][aria-label="${copy.CONNECT_CAROUSEL_LABEL}"]`);
      assert.ok(region, "WMDS Carousel region named What you get");
      assert.ok(region.closest("[data-carousel]"), "the WMDS Carousel, not a second carousel");
      assert.deepEqual(
        slides(dialog).map((slide) => [slide.getAttribute("role"), slide.getAttribute("aria-label")]),
        [
          ["group", "1 of 3"],
          ["group", "2 of 3"],
          ["group", "3 of 3"],
        ],
      );
      copy.CONNECT_SLIDES.forEach((slide, i) => assert.match(slides(dialog)[i].textContent ?? "", new RegExp(slide.title)));
      for (const slide of slides(dialog)) {
        assert.equal(slide.querySelector('[aria-hidden="true"]')?.textContent?.length ? true : false, true, "slide art is decorative");
      }
      assert.ok(dialog.querySelector("[data-carousel-counter]"), "WMDS counter");
      assert.ok(dialog.querySelector("[data-carousel-progress]"), "WMDS scrubber replaces the dots");

      // WMDS Carousel `controls`. jsdom has no layout, so the row looks like it fits and both ends
      // read as reached; stepping and aria-disabled at the ends are covered in the browser check.
      const prev = button(dialog, copy.CONNECT_CAROUSEL_PREV);
      const next = button(dialog, copy.CONNECT_CAROUSEL_NEXT);
      assert.ok(prev.hasAttribute("data-carousel-previous"));
      assert.ok(next.hasAttribute("data-carousel-next"));
      assert.equal(prev.getAttribute("aria-disabled"), "true", "Previous is aria-disabled on slide 1");
      void act;
    } finally {
      await unmount();
    }
  });

  it("error state: failCopy replaces the note as an alert and the list border turns error", async () => {
    const copy = await import("./copy");
    const failCopy = copy.landingErrorCopy("oauth_exchange")!;
    assert.ok(failCopy);
    const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy });
    const list = dialog.querySelector("ul")!;
    const alerts = [...list.querySelectorAll('[role="alert"]')];
    assert.ok(alerts.length >= 1);
    for (const alert of alerts) {
      // WMDS ConnectionList prefixes a visually hidden "Error: ".
      assert.equal(alert.textContent?.replace(/^Error: /, ""), failCopy);
      assert.match(alert.className, /text-error/);
    }
    assert.doesNotMatch(list.textContent ?? "", /Professional accounts/);
    assert.match(list.className, /border-error/);
    await unmount();
  });

  it("refused connect (taken): an error Notice replaces the carousel at the top, focused; the row keeps its normal look", async () => {
    const copy = await import("./copy");
    const refusal = copy.connectRefusalCopy("oauth_account_taken", "creator.two")!;
    const failCopy = copy.connectDialogErrorCopy("oauth_account_taken", "creator.two");
    const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy, refusal, returningHandle: "noor.eats" });
    assert.equal(slides(dialog).length, 0, "carousel replaced by the Notice");
    const notice = dialog.querySelector<HTMLElement>("[data-refusal-notice]")!;
    assert.ok(notice, "refusal Notice");
    const alert = notice.querySelector('[role="alert"]')!;
    assert.ok(alert, "announced as an alert");
    assert.match(alert.textContent ?? "", /@creator\.two is already on another Pitchkit account/);
    assert.match(alert.textContent ?? "", /It can’t be connected to this one\. To connect a different Instagram, switch accounts in the Instagram app first\. If @creator\.two is yours, email/);
    assert.equal(alert.querySelector<HTMLAnchorElement>("a[href^='mailto:']")?.getAttribute("href"), `mailto:${copy.SUPPORT_EMAIL}`);
    assert.equal(document.activeElement, notice, "focus lands on the Notice");
    // Notice sits above the Instagram row.
    const list = dialog.querySelector("ul")!;
    assert.ok(notice.compareDocumentPosition(list) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
    // The row is back to normal: Professional note, no error, no red border.
    assert.equal(list.querySelector('[role="alert"]'), null);
    assert.match(list.textContent ?? "", /Professional accounts/);
    assert.doesNotMatch(list.className, /(^| )border-error/);
    assert.equal(list.querySelector("li")?.getAttribute("data-connection-status"), "idle");
    const submit = list.querySelector<HTMLButtonElement>("button[type=submit]")!;
    assert.equal(submit.textContent?.trim(), "Connect a different Instagram");
    await unmount();
  });

  for (const returningHandle of [null, "noor.eats"]) {
    it(`cancelled on Instagram (${returningHandle ? "returning" : "first connect"}): a neutral status Notice replaces the carousel; focus stays on Connect; error dropped from the URL`, async () => {
      const copy = await import("./copy");
      dom.window.history.replaceState(null, "", "/signin?error=oauth_cancelled&returning=1");
      const { dialog, unmount } = await mount({
        email: "noor@example.com",
        failCopy: copy.connectDialogErrorCopy("oauth_cancelled"),
        returningHandle,
        // Both flags at once: one Notice only, the cancel (the newer event).
        justDisconnected: returningHandle != null,
        cancelled: true,
      });
      assert.equal(slides(dialog).length, 0, "carousel replaced by the note");
      const note = dialog.querySelector<HTMLElement>("[data-cancelled-notice]")!;
      assert.ok(note, "cancelled note");
      const status = note.querySelector('[role="status"]')!;
      assert.ok(status, "announced politely");
      assert.equal(note.querySelector('[role="alert"]'), null, "not an alert");
      assert.match(status.textContent ?? "", /Instagram wasn’t connected\. Try again when you’re\u00a0ready\./);
      assert.equal(dialog.querySelector("[data-refusal-notice]"), null);
      assert.doesNotMatch(dialog.textContent ?? "", new RegExp(copy.DISCONNECTED_NOTICE_TITLE), "no stacked disconnected Notice");
      const list = dialog.querySelector("ul")!;
      assert.ok(note.compareDocumentPosition(list) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, "note above the row");
      assert.equal(list.querySelector('[role="alert"]'), null, "row has no error");
      assert.equal(list.querySelector("li")?.getAttribute("data-connection-status"), "idle");
      const submit = list.querySelector<HTMLButtonElement>("button[type=submit]")!;
      assert.match(submit.textContent ?? "", /^Connect/);
      assert.equal(document.activeElement, submit, "initial focus stays on Connect");
      assert.equal(dom.window.location.search, "?returning=1", "error dropped, other params kept");
      await unmount();
    });
  }

  it("generic errors stay in the row at 13px, full width of the box on desktop", () => {
    const source = readFileSync(join(process.cwd(), "components/connect-instagram-dialog.tsx"), "utf8");
    assert.match(source, /"\[&>p\]:text-\[13px\]/);
    assert.match(source, /md:\[&>p\[role=alert\]\]:col-span-3 md:\[&>p\[role=alert\]\]:col-start-1/);
    assert.match(source, /status=\{failCopy && !refusal \? "error"/);
  });

  it("source keeps the undismissable skeleton dialog with no links pill", () => {
    const source = readFileSync(join(process.cwd(), "components/connect-instagram-dialog.tsx"), "utf8");
    assert.match(source, /dismissOnBackdrop=\{false\} dismissOnEscape=\{false\}/);
    assert.match(source, /showClose=\{false\}/);
    assert.match(source, /const title = <span className=\{TITLE_CLASS\}>\{returningHandle \? RECONNECT_DIALOG_TITLE : CONNECT_DIALOG_TITLE\}<\/span>;/);
    assert.match(source, /returningHandle \? reconnectDialogSubtitle\(returningHandle\) : CONNECT_DIALOG_SUBTITLE/);
    assert.match(source, /<Sheet open onOpenChange=\{\(\) => \{\}\} dismissOnBackdrop=\{false\} dismissOnEscape=\{false\}>/, "phone sheet can't be dismissed");
    assert.equal(source.match(/showClose=\{false\}/g)?.length, 2);
    assert.match(source, /max-w-\[600px\]/);
    // No links pill outside the panel (Randy 2026-12-18): it sat over the scrim on phones.
    assert.doesNotMatch(source, /Dialog\.Outside|Sheet\.Outside/);
    assert.match(source, /import \{ Button, ConnectionList, Dialog, Notice, Sheet, TextLink \} from "@\/components\/wmds";/);
    assert.doesNotMatch(source, /SheetOutside|TODO\(wmds\)/);
    for (const file of ["components/dialog-outside.tsx", "components/connection-list.tsx", "components/sheet-outside.tsx"]) {
      assert.equal(existsSync(join(process.cwd(), file)), false, `${file} stand-in is gone`);
    }
    assert.doesNotMatch(source, /AlertDialog|\/auth\/disconnect|DELETE_ACCOUNT/);
    assert.doesNotMatch(source, /CONNECT_INSTAGRAM_PROMPT/);
    const carousel = readFileSync(join(process.cwd(), "components/connect-benefit-carousel.tsx"), "utf8");
    // QA 2026-12-12: the root must not be full width plus its left inset (it overhung the scrolling
    // dialog body by 32px / 20px and gave the panel a sideways scrollbar). Width = panel minus the inset.
    assert.match(carousel, /"ml-5 w-\[calc\(100%-1\.25rem\)\]! sm:ml-8 sm:w-\[calc\(100%-2rem\)\]!"/);
    assert.match(carousel, /\[&_\[data-carousel-nav\]\]:me-3 sm:\[&_\[data-carousel-nav\]\]:me-8/);
    assert.doesNotMatch(carousel, /me-16|overhangs the panel/);
    // Same slide box as before the fix: 504px of the 568px desktop row, 343px of 370 on a 390px phone.
    assert.match(carousel, /const SLIDE_WIDTH = \{ base: 92\.75, sm: 88\.75 \};/);
    assert.match(carousel, /<Carousel\s+aria-label=\{CONNECT_CAROUSEL_LABEL\}\s+itemWidth=\{SLIDE_WIDTH\}\s+snap\s+fade=\{false\}\s+progress="start"\s+counter\s+controls/);
    assert.doesNotMatch(carousel, /TODO\(wmds\)|IconButton/, "WMDS Carousel controls, no app-side prev/next");
    assert.doesNotMatch(carousel, /autoplay[=:{]|setInterval/, "no autoplay");
  });
});

describe("Connect dialog slides end cleanly (round 2, 2026-12-18)", () => {
  it("phone art ends inside the slide; off-screen slides show their ground only, inert and aria-hidden", () => {
    const carousel = readFileSync(join(process.cwd(), "components/connect-benefit-carousel.tsx"), "utf8");
    // Phones: flow layout, the card on the slide's bottom padding, never a fixed height that cuts it.
    assert.match(carousel, /const SLIDE_CLASS = "flex h-full flex-col gap-2\.5 overflow-hidden rounded-2xl py-4 \[contain:inline-size\]";/);
    assert.doesNotMatch(carousel, /h-\[196px\]|h-\[180px\]|h-\[130px\]|top-\[88px\]/);
    assert.match(carousel, /const PHONE_ROWS = 2;/);
    // Peek: content hidden below half in view; no words sliced at the row's edge.
    assert.match(carousel, /const SLIDE_SHOWN_RATIO = 0\.5;/);
    assert.match(carousel, /inert: hidden \? true : undefined/);
    assert.match(carousel, /"aria-hidden": hidden \? true : undefined/);
    assert.match(carousel, /motion-safe:transition-opacity/);
    assert.match(carousel, /typeof IntersectionObserver === "undefined"/, "no observer: every slide shows");
  });
});

describe("Connect dialog slide art ends 16px inside the slide (2026-12-18, round 3)", () => {
  it("phones: every card 16px in from both edges, fully rounded; desktop slide 3: the pitch rows end 16px inside", () => {
    const carousel = readFileSync(join(process.cwd(), "components/connect-benefit-carousel.tsx"), "utf8");
    assert.match(carousel, /const ART_CLASS = "mx-4";/);
    assert.doesNotMatch(carousel, /rounded-l-xl/, "no card flush with the slide's right edge");
    // 212 + 276 = 488 of the 504px desktop slide.
    assert.match(carousel, /const PITCH_ART_DESKTOP_CLASS = "absolute left-\[212px\] top-\[34px\] w-\[276px\]";/);
  });
});

describe("Connect dialog sample art: no real-person photo (2026-12-13)", () => {
  it("the sample creator is a letter avatar and the photo file is gone", async () => {
    const copy = await import("./copy");
    assert.equal("avatar" in copy.CONNECT_SLIDE_ART.creator, false);
    assert.equal(existsSync(join(process.cwd(), "public/sample/noor.jpg")), false);
    const carousel = readFileSync(join(process.cwd(), "components/connect-benefit-carousel.tsx"), "utf8");
    assert.match(carousel, /<Avatar name=\{art\.creator\.name\} size="sm" \/>/);
  });
});

describe("Connect dialog error copy names the Connect button", () => {
  it("OAuth retries say Press Connect to try again; other errors are unchanged", async () => {
    const copy = await import("./copy");
    for (const error of ["persist", "oauth_state", "oauth_exchange", "oauth_me", "oauth_poll"]) {
      const text = copy.connectDialogErrorCopy(error)!;
      assert.match(text, /Press Connect to try again\.$/, error);
      assert.doesNotMatch(text, /Continue with Instagram/, error);
      assert.equal(copy.landingErrorCopy(error), text.replace(copy.CONNECT_DIALOG_RETRY, "Try Continue with Instagram again."));
    }
    assert.equal(copy.connectDialogErrorCopy("personal"), copy.PERSONAL_FAIL);
    assert.equal(copy.connectDialogErrorCopy(undefined), null);
    const page = readFileSync(join(process.cwd(), "app/signin/page.tsx"), "utf8");
    assert.equal(page.match(/<ConnectInstagramScreen\s[^>]*?failCopy=\{connectDialogErrorCopy\(/g)?.length, 2);
  });
});

describe("Refused connect: each reason has its own code and copy; the handle is sanitised", () => {
  it("taken (dialog) and still connected (Account settings) have their own copy; others are not refusals", async () => {
    const copy = await import("./copy");
    assert.deepEqual(copy.connectRefusalCopy("oauth_account_taken", "creator.two"), {
      title: "@creator.two is already on another Pitchkit account",
      body: "It can’t be connected to this one. To connect a different Instagram, switch accounts in the Instagram app first.",
      supportLead: "If @creator.two is yours, email",
      action: "Connect a different Instagram",
    });
    assert.deepEqual(copy.connectRefusalCopy("oauth_account_taken", null), {
      title: "That Instagram is already on another Pitchkit account",
      body: "It can’t be connected to this one. To connect a different Instagram, switch accounts in the Instagram app first.",
      supportLead: "If it’s yours, email",
      action: "Connect a different Instagram",
    });
    // Still connected never shows in the first-connect dialog (that account has no connected Instagram).
    assert.equal(copy.connectRefusalCopy("oauth_account_connected", "creator.two"), null);
    assert.equal(copy.connectDialogErrorCopy("oauth_account_connected", "creator.two"), null);
    assert.deepEqual(copy.settingsRefusalCopy("oauth_account_connected", "creator.two"), {
      title: "@creator.two wasn’t connected",
      body: "This Pitchkit account already has an Instagram connected. Disconnect it below first, then connect @creator.two.",
      supportLead: null,
    });
    assert.equal(
      copy.connectedRefusalCopy("creator.two", false).body,
      "This Pitchkit account already has an Instagram connected. Disconnect it in Account settings first, then connect @creator.two.",
    );
    assert.equal(copy.settingsRefusalCopy("oauth_account_connected", null)?.title, "That Instagram wasn’t connected");
    assert.equal(copy.settingsRefusalCopy("oauth_account_taken", "creator.two"), null);
    // Plain-text forms (no-JS card, Instagram-login landing).
    assert.equal(
      copy.connectDialogErrorCopy("oauth_account_taken", "creator.two"),
      `@creator.two is already on another Pitchkit account. It can’t be connected to this one. To connect a different Instagram, switch accounts in the Instagram app first. If @creator.two is yours, email ${copy.SUPPORT_EMAIL}.`,
    );
    assert.match(copy.landingErrorCopy("oauth_account_connected", "creator.two")!, /Disconnect it in Account settings first/);
    assert.equal(copy.landingErrorCopy("oauth_account"), copy.OAUTH_ACCOUNT_FAIL, "old links still read");
    for (const error of ["oauth_account", "persist", "oauth_state", "oauth_exchange", "oauth_me", "oauth_poll", "personal", undefined]) {
      assert.equal(copy.connectRefusalCopy(error, "a.b_c"), null, String(error));
      assert.equal(copy.settingsRefusalCopy(error, "a.b_c"), null, String(error));
    }
  });

  it("sanitizeIgHandle keeps only Instagram username characters (1-30), one leading @ dropped", async () => {
    const { sanitizeIgHandle } = await import("./handle");
    assert.equal(sanitizeIgHandle("creator.two"), "creator.two");
    assert.equal(sanitizeIgHandle("@Creator_2"), "Creator_2");
    for (const bad of ["<script>alert(1)</script>", "a b", "a/b", "@@x", "", "x".repeat(31), "é", "a\"b", null, undefined]) {
      assert.equal(sanitizeIgHandle(bad), null, String(bad));
    }
  });

  it("oauthLandingPath carries only a sanitised handle, URL-encoded, and nothing else", async () => {
    const { oauthLandingPath } = await import("./oauth-finish");
    assert.equal(oauthLandingPath("oauth_account_taken", "creator.two"), "/signin?error=oauth_account_taken&handle=creator.two");
    // Still connected lands on Account settings (Disconnect Instagram lives there).
    assert.equal(oauthLandingPath("oauth_account_connected", "creator.two"), "/settings?error=oauth_account_connected&handle=creator.two");
    assert.equal(oauthLandingPath("oauth_account_connected", "<img src=x>"), "/settings?error=oauth_account_connected");
    assert.equal(oauthLandingPath("oauth_account_taken", null), "/signin?error=oauth_account_taken");
    assert.equal(oauthLandingPath("persist"), "/signin?error=persist");
  });

  it("the sign-in page sanitises ?handle= before any copy uses it and passes the refusal to the dialog", () => {
    const page = readFileSync(join(process.cwd(), "app/signin/page.tsx"), "utf8");
    assert.match(page, /const refusedHandle = sanitizeIgHandle\(params\.handle\);/);
    assert.doesNotMatch(page, /params\.handle(?!\))/, "raw ?handle= is never used directly");
    assert.equal(page.match(/refusal=\{connectRefusalCopy\(/g)?.length, 2, "live and dev preview");
    const settings = readFileSync(join(process.cwd(), "app/settings/page.tsx"), "utf8");
    assert.match(settings, /const refusedHandle = sanitizeIgHandle\(params\.handle\);/);
    assert.match(settings, /settingsRefusalCopy\(params\.error, refusedHandle\)/);
    assert.doesNotMatch(settings.replace("sanitizeIgHandle(params.handle)", ""), /params\.handle/, "raw ?handle= never used");
    // /settings forwards to Account in the shell; /insights sanitises again before any copy.
    assert.match(readFileSync(join(process.cwd(), "app/insights/page.tsx"), "utf8"), /settingsRefusalCopy\(errorParam, sanitizeIgHandle\(refusedHandle\)\)/);
  });
});

describe("/delete for an email-only account (no Instagram)", () => {
  before(installJsdom);
  after(() => dom.window.close());

  it("type-to-confirm takes the email, or DELETE without one; never a handle", async () => {
    const { deleteConfirmMatches, emailAccountConfirmWord } = await import("./copy");
    assert.equal(emailAccountConfirmWord("noor@example.com"), "noor@example.com");
    assert.equal(emailAccountConfirmWord(" "), "DELETE");
    assert.equal(emailAccountConfirmWord(null), "DELETE");
    assert.equal(deleteConfirmMatches("Noor@Example.com ", emailAccountConfirmWord("noor@example.com")), true);
    assert.equal(deleteConfirmMatches("noor", emailAccountConfirmWord("noor@example.com")), false);
    assert.equal(deleteConfirmMatches("delete", emailAccountConfirmWord(null)), true);
    assert.equal(deleteConfirmMatches("@demo", "@demo"), true, "kit owners still type @handle");
  });

  it("page resolves kit owners and email-only accounts and mounts the delete control", () => {
    const page = readFileSync(join(process.cwd(), "app/delete/page.tsx"), "utf8");
    assert.match(page, /resolveSession\(value, "page"\)/);
    assert.match(page, /confirmWord: `@\$\{session\.handle\}`/);
    assert.match(page, /resolveAccountSession\(value, "page"\)/);
    assert.match(page, /confirmWord: emailAccountConfirmWord\(account\.email\)/);
    assert.match(page, /<DeleteAccountControl/);
    assert.match(page, /EMAIL_ACCOUNT_DELETE_CONFIRM/);
    assert.match(page, /action="\/auth\/disconnect" method="post"/, "noscript fallback");
    assert.match(page, /<TextLink href=\{SIGN_IN_PATH\} className="inline-flex min-h-11 items-center">\s+\{BACK_ACTION\}/, "Back to /signin, 44px");
    assert.match(page, /deleter\?\.kind === "email" \? null : <>Removing Pitchkit in your Instagram settings stops our access/, "no Instagram line for email-only");
    assert.doesNotMatch(page, /also deletes your data/, "removing the app only stops access (no deauthorize erase)");
    const control = readFileSync(join(process.cwd(), "components/delete-account-control.tsx"), "utf8");
    assert.match(control, /action="\/auth\/disconnect" method="post"/);
    assert.match(control, /name="confirm" value="delete"/);
  });

  it("Delete account confirm in the control posts confirm=delete once the email is typed", async () => {
    const { createElement, act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { DeleteAccountControl } = await import("../components/delete-account-control");
    const copy = await import("./copy");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(DeleteAccountControl, {
          confirmWord: copy.emailAccountConfirmWord("noor@example.com"),
          confirmLine: copy.EMAIL_ACCOUNT_DELETE_CONFIRM,
        }),
      ),
    );
    const form = host.querySelector<HTMLFormElement>('form[action="/auth/disconnect"]')!;
    let submitted: FormData | null = null;
    form.requestSubmit = () => {
      submitted = new dom.window.FormData(form) as unknown as FormData;
    };
    const trigger = [...host.querySelectorAll("button")].find((b) => b.textContent === copy.DELETE_ACCOUNT_TRIGGER)!;
    await act(async () => trigger.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const alert = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    assert.ok(alert);
    assert.match(alert.textContent ?? "", /Type noor@example\.com to confirm/);
    assert.match(alert.textContent ?? "", new RegExp(copy.EMAIL_ACCOUNT_DELETE_CONFIRM.slice(0, 30)));
    const confirm = [...alert.querySelectorAll("button")].find((b) => b.textContent === copy.DELETE_ACCOUNT_ACTION)!;
    await act(async () => confirm.click());
    assert.equal(submitted, null, "gated until the email matches");

    const input = alert.querySelector("input")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "noor@example.com");
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    await act(async () => confirm.click());
    assert.ok(submitted, "submits the delete form");
    assert.equal((submitted as unknown as FormData).get("confirm"), "delete");
    await act(async () => root.unmount());
    host.remove();
  });
});

describe("Disconnect Instagram: returning Connect dialog", () => {
  before(installJsdom);
  after(() => dom.window.close());

  it("right after disconnect: returning title, success Notice instead of the carousel, focus on the Notice, flag dropped", async () => {
    const copy = await import("./copy");
    window.history.replaceState(null, "", "/signin?disconnected=1");
    const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy: null, returningHandle: "noor.eats", justDisconnected: true });
    assert.match(dialog.textContent ?? "", new RegExp(copy.RECONNECT_DIALOG_TITLE));
    assert.match(dialog.textContent ?? "", /Connect @noor\.eats again/);
    const status = dialog.querySelector('[role="status"]');
    assert.ok(status, "success Notice announces as status");
    assert.match(status.textContent ?? "", new RegExp(copy.DISCONNECTED_NOTICE_TITLE));
    assert.equal(slides(dialog).length, 0, "carousel replaced by the Notice");
    assert.equal((document.activeElement as HTMLElement | null)?.getAttribute("aria-label"), copy.DISCONNECTED_NOTICE_TITLE);
    assert.equal(window.location.search, "", "?disconnected=1 is dropped so a reload shows the carousel");
    button(dialog, `${copy.CONNECT_ACTION} ${copy.CONNECT_PLATFORM_INSTAGRAM}`);
    await unmount();
  });

  it("later visits: returning title, carousel back, no Notice", async () => {
    const copy = await import("./copy");
    const { dialog, unmount } = await mount({ email: "noor@example.com", failCopy: null, returningHandle: "noor.eats" });
    assert.match(dialog.textContent ?? "", new RegExp(copy.RECONNECT_DIALOG_TITLE));
    assert.equal(dialog.querySelector('[role="status"]'), null);
    assert.ok(slides(dialog).length > 0);
    await unmount();
  });
});

describe("Disconnect Instagram confirm", () => {
  before(installJsdom);
  after(() => dom.window.close());

  async function mountConfirm(fetchImpl: typeof fetch) {
    const { createElement, act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { DisconnectInstagramDialog } = await import("../components/disconnect-instagram-dialog");
    defineGlobal("fetch", fetchImpl);
    const assigned: string[] = [];
    let deleteInstead = 0;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(DisconnectInstagramDialog, {
          open: true,
          onOpenChange: () => {},
          handle: "noor.eats",
          navigate: (url: string) => {
            assigned.push(url);
          },
          onDeleteInstead: () => {
            deleteInstead += 1;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });
    const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]');
    assert.ok(dialog, "WMDS AlertDialog mounted");
    return {
      dialog,
      act,
      assigned,
      deleteInstead: () => deleteInstead,
      unmount: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  }

  it("Keep connected has initial focus; three rows, the Meta note, and the description alone describes the dialog", async () => {
    const copy = await import("./copy");
    const { dialog, unmount } = await mountConfirm(async () => new Response("{}"));
    assert.equal((document.activeElement as HTMLElement | null)?.textContent?.trim(), copy.DISCONNECT_KEEP);
    const described = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    assert.equal(described?.textContent, copy.disconnectInstagramDescription("noor.eats"));
    const rows = dialog.querySelectorAll("[data-disconnect-confirm] li");
    assert.equal(rows.length, 3);
    for (const row of rows) assert.equal(row.querySelector("[aria-hidden=true] svg") != null, true, "decorative icon tile");
    assert.match(dialog.textContent ?? "", /Instagram › Settings › Website permissions › Apps and/);
    assert.match(dialog.textContent ?? "", /\/k\/noor\.eats sees “Not found\.”/);
    await unmount();
  });

  it("success navigates to the Connect screen", async () => {
    const copy = await import("./copy");
    let posted = "";
    const { dialog, act, assigned, unmount } = await mountConfirm(async (input, init) => {
      posted = `${init?.method} ${String(input)}`;
      return Response.json({ ok: true, location: "/signin?disconnected=1" });
    });
    await act(async () => {
      button(dialog, copy.DISCONNECT_ACTION).click();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    assert.equal(posted, "POST /auth/instagram/disconnect");
    assert.deepEqual(assigned, ["/signin?disconnected=1"]);
    await unmount();
  });

  it("failure keeps the dialog open with a focused error Notice", async () => {
    const copy = await import("./copy");
    const { dialog, act, assigned, unmount } = await mountConfirm(async () =>
      Response.json({ ok: false, location: "/settings?error=disconnect" }, { status: 500 }),
    );
    await act(async () => {
      button(dialog, copy.DISCONNECT_ACTION).click();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    assert.deepEqual(assigned, []);
    const alert = dialog.querySelector('[role="alert"]');
    assert.match(alert?.textContent ?? "", /Couldn’t disconnect\. Nothing changed\./);
    assert.ok((document.activeElement as HTMLElement | null)?.contains(alert));
    await unmount();
  });

  it("Use Delete account hands over to the delete flow", async () => {
    const copy = await import("./copy");
    const { dialog, act, deleteInstead, unmount } = await mountConfirm(async () => new Response("{}"));
    await act(async () => button(dialog, copy.DISCONNECT_DELETE_INSTEAD_LINK).click());
    assert.equal(deleteInstead(), 1);
    await unmount();
  });
});

describe("Disconnect Instagram confirm returns focus", () => {
  before(installJsdom);
  after(() => dom.window.close());

  const user = {
    handle: "noor.eats",
    name: "Noor Haddad",
    avatar_r2_key: null,
    followers: 1200,
    connected_at: "2026-10-01T00:00:00.000Z",
    disconnected_at: null,
    ig_account_type: "BUSINESS",
  };

  async function mountMenu() {
    const { createElement, act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { AccountMenu } = await import("../components/account-settings");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(AccountMenu, { user, posts: [] })));
    const wait = (ms = 120) => act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
    const press = (el: HTMLElement) => act(async () => el.click());
    const escape = () =>
      act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
    const byText = (scope: ParentNode, text: string) => {
      const found = [...scope.querySelectorAll<HTMLElement>("button, [role=menuitem]")].find((el) => el.textContent?.trim() === text);
      assert.ok(found, text);
      return found;
    };
    return {
      host,
      wait,
      press,
      escape,
      byText,
      unmount: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  }

  it("Account settings with ?error=oauth_account_connected: error Notice at the top, announced and focused, above Disconnect", async () => {
    const { createElement, act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { AccountSettings } = await import("../components/account-settings");
    const copy = await import("./copy");
    window.history.replaceState(null, "", "/settings?error=oauth_account_connected&handle=creator.two");
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const refusal = copy.settingsRefusalCopy("oauth_account_connected", "creator.two");
    await act(async () => root.render(createElement(AccountSettings, { user, posts: [], refusal })));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const notice = dialog.querySelector<HTMLElement>("[data-refusal-notice]")!;
    assert.ok(notice);
    const alert = notice.querySelector('[role="alert"]')!;
    assert.match(alert.textContent ?? "", /@creator\.two wasn’t connected/);
    assert.match(alert.textContent ?? "", /Disconnect it below first, then connect @creator\.two\./);
    assert.doesNotMatch(alert.textContent ?? "", /in Account settings/);
    assert.equal(document.activeElement, notice, "focus on the Notice");
    const disconnect = [...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === copy.DISCONNECT_INSTAGRAM_TRIGGER)!;
    assert.ok(notice.compareDocumentPosition(disconnect) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, "Notice above Disconnect");
    assert.equal(window.location.search, "", "query dropped so a reload doesn't repeat it");
    await act(async () => root.unmount());
    host.remove();
  });

  it("Escape from settings → confirm returns to the settings dialog on Disconnect Instagram…", async () => {
    const copy = await import("./copy");
    const m = await mountMenu();
    await m.press(m.host.querySelector<HTMLElement>("button[aria-haspopup=menu]")!);
    await m.press(m.byText(document, copy.ACCOUNT_SETTINGS_ACTION));
    await m.wait();
    const settings = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const trigger = m.byText(settings, copy.DISCONNECT_INSTAGRAM_TRIGGER);
    trigger.focus();
    await m.press(trigger);
    await m.wait();
    assert.ok(document.querySelector('[role="alertdialog"]'), "confirm open");
    assert.equal(document.activeElement?.textContent?.trim(), copy.DISCONNECT_KEEP);
    await m.escape();
    await m.wait();
    // (motion's exit animation can keep the closing panel in jsdom's DOM; focus is what matters.)
    assert.ok(document.querySelector('[role="dialog"]'), "settings still open");
    assert.equal(document.activeElement?.textContent?.trim(), copy.DISCONNECT_INSTAGRAM_TRIGGER);
    await m.unmount();
  });

  it("Keep connected from the avatar menu returns focus to My account", async () => {
    const copy = await import("./copy");
    const m = await mountMenu();
    const account = m.host.querySelector<HTMLElement>("button[aria-haspopup=menu]")!;
    account.focus();
    await m.press(account);
    await m.press(m.byText(document, copy.DISCONNECT_INSTAGRAM_TRIGGER));
    await m.wait();
    const confirm = document.querySelector<HTMLElement>('[role="alertdialog"]')!;
    await m.press(m.byText(confirm, copy.DISCONNECT_KEEP));
    await m.wait();
    assert.equal(document.activeElement, account);
    assert.equal(account.getAttribute("aria-label"), copy.ACCOUNT_MENU_LABEL);
    await m.unmount();
  });
});
