import assert from "node:assert/strict";
import Module from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import { JSDOM } from "jsdom";

/**
 * Randy's QA (2026-12-12), rendered in jsdom with the real WMDS components:
 * 1. Enter on /signin sends what the email field shows. Enter submits a form through its default
 *    button (implicit submission), the same path as a click on it; the bug was that the submit handler
 *    posted React state, so an address typed before hydration or filled by a password manager without
 *    an input event was on screen but never sent. Playwright (Chromium + WebKit) drives the real Enter
 *    key in artifacts/enter-contact/; jsdom has no implicit submission, so these tests click the
 *    default button, which is what the browser does on Enter.
 * 2. The owner PitchKit banner offers the sign-in email as the contact email, saved only on confirm.
 */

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
  "HTMLInputElement",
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
  "InputEvent",
  "KeyboardEvent",
  "MouseEvent",
  "PointerEvent",
  "FocusEvent",
  "MutationObserver",
  "FormData",
] as const;

function defineGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

let dom: JSDOM;
const realFetch = globalThis.fetch;

function installJsdom() {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/signin", pretendToBeVisual: true });
  const { window } = dom;
  for (const key of JSDOM_KEYS) {
    const value = (window as unknown as Record<string, unknown>)[key];
    if (value !== undefined) defineGlobal(key, value);
  }
  const raf = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16);
  defineGlobal("requestAnimationFrame", raf);
  defineGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  window.requestAnimationFrame = raf as unknown as typeof window.requestAnimationFrame;
  defineGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const matchMedia = (query: string) => ({
    matches: query.includes("min-width"),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
  defineGlobal("matchMedia", matchMedia);
  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
  defineGlobal("getComputedStyle", window.getComputedStyle.bind(window));
  window.HTMLElement.prototype.scrollIntoView = function () {};
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}

type Call = { url: string; body: string };
let calls: Call[] = [];
function stubFetch(reply: (call: Call) => unknown, status = 200) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), body: String(init?.body ?? "") };
    calls.push(call);
    return new Response(JSON.stringify(reply(call)), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

/** What a password manager (or typing before hydration) does: the value changes, React hears nothing. */
function setValueSilently(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
}

async function render(element: unknown) {
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(element as Parameters<typeof root.render>[0]));
  return {
    host,
    act,
    settle: () => act(async () => new Promise((resolve) => setTimeout(resolve, 50))),
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

describe("Enter on the sign-in email step", () => {
  before(installJsdom);
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function mountEmailStep() {
    const { createElement } = await import("react");
    const { EmailSignInFlow } = await import("../components/email-sign-in");
    return render(createElement(EmailSignInFlow, { initialStep: "email", initialEmail: null, failCopy: null }));
  }

  it("the submit button is the form's default button (type=submit, not disabled)", async () => {
    const view = await mountEmailStep();
    const form = view.host.querySelector<HTMLFormElement>('form[action="/auth/email"]')!;
    const submit = form.querySelector<HTMLButtonElement>("button[type=submit]");
    assert.ok(submit, "default button exists");
    assert.equal(submit.disabled, false);
    assert.equal(form.querySelectorAll("button[type=submit]").length, 1);
    await view.unmount();
  });

  it("sends the address the field shows, even when React never heard it change (autofill / typed before hydration)", async () => {
    stubFetch(() => ({ ok: true, email: "randy@example.com" }));
    const view = await mountEmailStep();
    const input = view.host.querySelector<HTMLInputElement>("#pitchkit-email")!;
    setValueSilently(input, "randy@example.com");
    // Enter in the field = a click on the form's default button.
    await view.act(async () => view.host.querySelector<HTMLButtonElement>("button[type=submit]")!.click());
    await view.settle();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.url, "/auth/email");
    assert.equal(new URLSearchParams(calls[0]!.body).get("email"), "randy@example.com");
    assert.ok(view.host.querySelector("#pitchkit-code"), "the code step swapped in");
    await view.unmount();
  });

  it("two submits in one tick send one request", async () => {
    stubFetch(() => ({ ok: true, email: "randy@example.com" }));
    const view = await mountEmailStep();
    const input = view.host.querySelector<HTMLInputElement>("#pitchkit-email")!;
    setValueSilently(input, "randy@example.com");
    const form = view.host.querySelector<HTMLFormElement>('form[action="/auth/email"]')!;
    await view.act(async () => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await view.settle();
    assert.equal(calls.length, 1);
    await view.unmount();
  });
});

describe("Enter on the sign-in code step", () => {
  before(installJsdom);
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  async function mountCodeStep() {
    const { createElement } = await import("react");
    const { EmailSignInFlow } = await import("../components/email-sign-in");
    return render(
      createElement(EmailSignInFlow, { initialStep: "code", initialEmail: "randy@example.com", failCopy: null }),
    );
  }

  it("fewer than 6 digits: nothing is posted", async () => {
    stubFetch(() => ({ ok: false, error: "email_code" }), 400);
    const view = await mountCodeStep();
    setValueSilently(view.host.querySelector<HTMLInputElement>("#pitchkit-code")!, "123");
    await view.act(async () => view.host.querySelector<HTMLButtonElement>("button[type=submit]")!.click());
    await view.settle();
    assert.equal(calls.length, 0);
    await view.unmount();
  });

  it("6 digits the field shows are verified once; Enter never presses Resend or Use a different email", async () => {
    stubFetch(() => ({ ok: false, error: "email_code" }), 400);
    const view = await mountCodeStep();
    setValueSilently(view.host.querySelector<HTMLInputElement>("#pitchkit-code")!, "123456");
    const form = view.host.querySelector<HTMLFormElement>('form[action="/auth/email/verify"]')!;
    const submits = form.querySelectorAll("button[type=submit]");
    assert.equal(submits.length, 1, "Resend is type=button, so it is never the default button");
    await view.act(async () => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await view.settle();
    assert.deepEqual(
      calls.map((c) => [c.url, new URLSearchParams(c.body).get("code")]),
      [["/auth/email/verify", "123456"]],
    );
    await view.unmount();
  });
});

describe("contact email offer (sign-in email as the kit's contact email)", () => {
  it("contactEmailOffer: only with no contact email and a valid sign-in email", async () => {
    const { contactEmailOffer } = await import("./kit-profile");
    assert.equal(contactEmailOffer(null, "noor@example.com"), "noor@example.com");
    assert.equal(contactEmailOffer("", "noor@example.com"), "noor@example.com");
    assert.equal(contactEmailOffer("brands@example.com", "noor@example.com"), null, "existing contact email wins");
    assert.equal(contactEmailOffer(null, null), null, "legacy Instagram-only session");
    assert.equal(contactEmailOffer(null, "not an email"), null);
  });

  describe("Kit edit mode contact notice (ContactOffer)", () => {
    before(installJsdom);
    after(() => dom.window.close());
    afterEach(() => {
      globalThis.fetch = realFetch;
    });

    let profileOpened = 0;

    // The owner workspace's wiring, as a harness: Use {email} saves through saveKitProfile and the
    // notice goes; "Use a different email" / "Add your email" open Edit profile (counted here).
    async function mountKit(contactEmail: string | null, signInEmail: string | null) {
      const { createElement, useState } = await import("react");
      const { ContactOffer } = await import("../components/kit/contact-offer");
      const { saveKitProfile } = await import("./kit-profile-client");
      profileOpened = 0;
      function Harness() {
        const [email, setEmail] = useState<string | null>(contactEmail);
        return createElement(
          "div",
          null,
          createElement(ContactOffer, {
            contactEmail: email,
            signInEmail,
            onUse: async (next: string) => {
              const result = await saveKitProfile({ details: { contact_email: next } });
              if (result.ok) setEmail(next);
              return result.ok;
            },
            onOpenProfile: () => {
              profileOpened += 1;
            },
          }),
          email ? createElement("p", null, email) : null,
        );
      }
      return render(createElement(Harness));
    }

    function buttonNamed(root: ParentNode, name: string) {
      return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
        (b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name,
      );
    }

    it("offers the sign-in email; says brands will see it; nothing is saved before the confirm", async () => {
      const copy = await import("./copy");
      stubFetch(() => ({}));
      const view = await mountKit(null, "noor@example.com");
      await view.settle();
      const text = view.host.textContent ?? "";
      assert.match(text, new RegExp(copy.CONTACT_MISSING_TITLE));
      assert.ok(text.includes(copy.contactOfferBody("noor@example.com")), "brands-will-see copy with the address");
      assert.ok(buttonNamed(view.host, "Use noor@example.com"), "primary confirm, full address in its name");
      assert.ok(buttonNamed(view.host, copy.CONTACT_OFFER_OTHER));
      assert.equal(calls.length, 0, "nothing saved or published on render");
      await view.unmount();
    });

    it("confirm saves the sign-in email through /api/kit/profile; the notice goes", async () => {
      stubFetch((call) => ({ intro: null, past_brands: [], theme: "paper", details: JSON.parse(call.body).details }));
      const view = await mountKit(null, "noor@example.com");
      await view.act(async () => buttonNamed(view.host, "Use noor@example.com")!.click());
      await view.settle();
      assert.equal(calls.length, 1);
      assert.equal(calls[0]!.url, "/api/kit/profile");
      assert.deepEqual(JSON.parse(calls[0]!.body), { details: { contact_email: "noor@example.com" } });
      assert.equal(buttonNamed(view.host, "Use noor@example.com"), undefined, "notice gone");
      assert.match(view.host.textContent ?? "", /noor@example\.com/);
      await view.unmount();
    });

    it("a failed save keeps the notice", async () => {
      stubFetch(() => ({ error: "persist_failed" }), 500);
      const view = await mountKit(null, "noor@example.com");
      await view.act(async () => buttonNamed(view.host, "Use noor@example.com")!.click());
      await view.settle();
      assert.ok(buttonNamed(view.host, "Use noor@example.com"), "offer still there");
      await view.unmount();
    });

    it("an existing contact email is untouched: no notice, no offer, no save", async () => {
      const copy = await import("./copy");
      stubFetch(() => ({}));
      const view = await mountKit("brands@example.com", "noor@example.com");
      await view.settle();
      assert.doesNotMatch(view.host.textContent ?? "", new RegExp(copy.CONTACT_MISSING_TITLE));
      assert.equal(buttonNamed(view.host, "Use noor@example.com"), undefined);
      assert.equal(calls.length, 0);
      await view.unmount();
    });

    it("legacy Instagram-only session (no sign-in email): Add your email opens Edit profile", async () => {
      const copy = await import("./copy");
      const view = await mountKit(null, null);
      await view.settle();
      assert.ok((view.host.textContent ?? "").includes(copy.CONTACT_MISSING_BODY));
      assert.equal(buttonNamed(view.host, copy.CONTACT_OFFER_OTHER), undefined);
      await view.act(async () => buttonNamed(view.host, copy.CONTACT_MISSING_ACTION)!.click());
      assert.equal(profileOpened, 1);
      await view.unmount();
    });

    it("Use a different email opens Edit profile (nothing saved)", async () => {
      const copy = await import("./copy");
      stubFetch(() => ({}));
      const view = await mountKit(null, "noor@example.com");
      await view.act(async () => buttonNamed(view.host, copy.CONTACT_OFFER_OTHER)!.click());
      assert.equal(profileOpened, 1);
      assert.equal(calls.length, 0);
      await view.unmount();
    });

    it("the workspace opens Edit profile with focus on Contact email", () => {
      const workspace = readFileSync(join(process.cwd(), "components/owner-workspace.tsx"), "utf8");
      assert.match(workspace, /setProfileFocusContact\(true\);\s*setDialog\("profile"\);/);
      const dialogs = readFileSync(join(process.cwd(), "components/kit/kit-dialogs.tsx"), "utf8");
      assert.match(dialogs, /focusContact \? emailRef\.current : introRef\.current/);
    });
  });
});
