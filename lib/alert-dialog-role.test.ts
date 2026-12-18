import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { JSDOM } from "jsdom";

const JSDOM_KEYS = [
  "window",
  "document",
  "HTMLElement",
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
  "FocusEvent",
  "MutationObserver",
] as const;

type InstalledKey = (typeof JSDOM_KEYS)[number];

function defineGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
}

function installJsdom() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  for (const key of JSDOM_KEYS) {
    defineGlobal(key, window[key as InstalledKey]);
  }
  defineGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 16),
  );
  defineGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  defineGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  defineGlobal("matchMedia", () => ({
    matches: false,
    media: "",
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  }));
  defineGlobal("getComputedStyle", window.getComputedStyle.bind(window));
}

describe("fail-closed: Hide-from-kit AlertDialog role=dialog", () => {
  before(() => {
    installJsdom();
  });

  it("Edit kit → Posts mounts WMDS AlertDialog with confirmLabel Hide from kit", () => {
    const ownerKit = readFileSync(join(process.cwd(), "components/kit/posts-dialog.tsx"), "utf8");
    const copy = readFileSync(join(process.cwd(), "lib/copy.ts"), "utf8");
    assert.match(ownerKit, /<AlertDialog/);
    assert.match(ownerKit, /confirmLabel=\{HIDE_POST_CONFIRM\}/);
    assert.match(copy, /HIDE_POST_CONFIRM = "Hide from kit"/);
    assert.match(ownerKit, /from "@\/components\/wmds"/);
    assert.match(readFileSync(join(process.cwd(), "components/wmds.ts"), "utf8"), /AlertDialog/);
  });

  it("WMDS AlertDialog confirm exposes accessible dialog semantics", async () => {
    const { createElement } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { AlertDialog } = await import("@thewhatmatters/wmds");

    const host = document.createElement("div");
    document.body.appendChild(host);
    createRoot(host).render(
      createElement(AlertDialog, {
        open: true,
        onOpenChange: () => {},
        title: "Hide this post from Pitchkit?",
        description: "It will no longer appear in the shareable Pitchkit. You can add it back later.",
        cancelLabel: "Keep post",
        confirmLabel: "Hide from kit",
        onConfirm: () => {},
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 80));

    const dialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
    assert.ok(
      dialog,
      "WMDS AlertDialog must expose role=dialog (or ARIA subclass alertdialog). If this fails, WMDS must fix — do not invent a Pitchkit atom.",
    );
    const role = dialog.getAttribute("role");
    assert.match(
      role ?? "",
      /^(dialog|alertdialog)$/,
      `expected role=dialog (ARIA dialog family); got ${role ?? "null"}`,
    );
    assert.match(dialog.textContent ?? "", /Hide from kit/);
    assert.match(dialog.textContent ?? "", /Hide this post from Pitchkit\?/);
  });
});

describe("fail-closed: Delete account AlertDialog initial focus lands on Cancel", () => {
  before(() => {
    installJsdom();
  });

  // Poll (up to 3s) instead of a fixed sleep so a loaded CI box doesn't flake the focus check.
  const settle = async () => {
    for (let i = 0; i < 60; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const active = document.activeElement as HTMLElement | null;
      if (active?.closest('[role="dialog"], [role="alertdialog"]')) return;
    }
  };

  function assertFocusOnCancel(where: string) {
    const active = document.activeElement as HTMLElement | null;
    assert.ok(active?.closest('[role="dialog"], [role="alertdialog"]'), `${where}: focus must be inside the dialog`);
    assert.equal(active?.textContent?.trim(), "Cancel", `${where}: initial focus must be Cancel`);
    assert.notEqual(active?.textContent?.trim(), "Delete account", `${where}: never the destructive button`);
  }

  it("Danger zone control wires the WMDS AlertDialog with destructive confirm and no focus override", () => {
    const control = readFileSync(join(process.cwd(), "components/delete-account-control.tsx"), "utf8");
    assert.match(control, /cancelLabel=\{DELETE_ACCOUNT_CANCEL\}/);
    assert.match(control, /confirmLabel=\{DELETE_ACCOUNT_ACTION\}/);
    assert.match(control, /confirmRole="destructive"/);
    assert.match(control, /role="destructive"/);
    assert.match(control, /action="\/auth\/disconnect"/, "keeps the full-erase path");
    assert.doesNotMatch(control, /autoFocus|initialFocus/, "do not override WMDS initial focus");
    const settings = readFileSync(join(process.cwd(), "components/account-settings.tsx"), "utf8");
    assert.match(settings, /<DeleteAccountControl/);
    assert.doesNotMatch(settings, /setDeleteOpen|<AlertDialog/, "delete lives in the Danger zone; disconnect in its own confirm");
    assert.match(settings, /<DisconnectInstagramDialog/);
  });

  it("opening Delete account… focuses Cancel, not Delete account", async () => {
    const { createElement, act, useState } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { AlertDialog, Button } = await import("@thewhatmatters/wmds");
    const copy = await import("./copy");
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    function Harness() {
      const [open, setOpen] = useState(false);
      return createElement(
        "div",
        null,
        createElement(Button, { role: "destructive", size: "sm", type: "button", onClick: () => setOpen(true), children: copy.DELETE_ACCOUNT_TRIGGER }),
        createElement(AlertDialog, {
          open,
          onOpenChange: setOpen,
          title: copy.DELETE_ACCOUNT_TITLE,
          description: copy.DELETE_ACCOUNT_CONFIRM,
          cancelLabel: copy.DELETE_ACCOUNT_CANCEL,
          confirmLabel: copy.DELETE_ACCOUNT_ACTION,
          confirmRole: "destructive",
          onConfirm: () => {},
        }),
      );
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Harness)));
    const trigger = [...host.querySelectorAll("button")].find((el) => el.textContent?.trim() === copy.DELETE_ACCOUNT_TRIGGER);
    assert.ok(trigger, "Delete account… trigger");
    await act(async () => {
      trigger.focus();
      trigger.click();
    });
    await act(settle);
    assertFocusOnCancel("Danger zone");
    await act(async () => root.unmount());
    host.remove();
  });

  it("type-to-confirm: Delete account stays disabled until the username matches; focus stays on Cancel", async () => {
    const { createElement, act, useState } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { AlertDialog, Input } = await import("@thewhatmatters/wmds");
    const copy = await import("./copy");
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const handle = "Demo.Creator";
    function Harness() {
      const [typed, setTyped] = useState("");
      return createElement(AlertDialog, {
        open: true,
        onOpenChange: () => {},
        title: copy.DELETE_ACCOUNT_TITLE,
        description: createElement(Input, {
          "aria-label": "confirm",
          value: typed,
          onChange: (e: { target: { value: string } }) => setTyped(e.target.value),
        }),
        cancelLabel: copy.DELETE_ACCOUNT_CANCEL,
        confirmLabel: copy.DELETE_ACCOUNT_ACTION,
        confirmRole: "destructive",
        confirmDisabled: !copy.deleteConfirmMatches(typed, handle),
        onConfirm: () => {},
      });
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Harness)));
    await act(settle);
    assertFocusOnCancel("type-to-confirm");
    const confirm = () =>
      [...document.querySelectorAll("button")].find((el) => el.textContent?.trim() === "Delete account") as HTMLButtonElement;
    // WMDS 0.5 Buttons stay focusable when disabled: `aria-disabled`, not native `disabled`.
    const disabled = () => confirm().disabled || confirm().getAttribute("aria-disabled") === "true";
    assert.equal(disabled(), true, "disabled at first");
    const input = document.querySelector('input[aria-label="confirm"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    const type = async (v: string) =>
      act(async () => {
        setter.call(input, v);
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
    await type("someone.else");
    assert.equal(disabled(), true, "wrong username stays disabled");
    await type("  @demo.creator ");
    assert.equal(disabled(), false, "right username enables");
    await act(async () => root.unmount());
    host.remove();
  });

  it("deleteConfirmMatches trims, ignores a leading @ and case", async () => {
    const { deleteConfirmMatches } = await import("./copy");
    assert.equal(deleteConfirmMatches("", "demo"), false);
    assert.equal(deleteConfirmMatches("dem", "demo"), false);
    assert.equal(deleteConfirmMatches("demo2", "demo"), false);
    assert.equal(deleteConfirmMatches("DEMO", "demo"), true);
    assert.equal(deleteConfirmMatches(" @Demo ", "demo"), true);
    assert.equal(deleteConfirmMatches("@@demo", "demo"), false);
    assert.equal(deleteConfirmMatches("", ""), false);
  });

  it("Danger zone control gates confirm, clears on close, keeps WMDS focus", () => {
    const control = readFileSync(join(process.cwd(), "components/delete-account-control.tsx"), "utf8");
    assert.match(control, /confirmDisabled=\{!matches\}/);
    assert.match(control, /if \(!next\) setTyped\(""\)/);
    assert.match(control, /<strong className="break-all">\{confirmWord\}<\/strong>/);
    assert.match(readFileSync(join(process.cwd(), "components/account-settings.tsx"), "utf8"), /confirmWord=\{`@\$\{identity\.handle\}`\}/);
    assert.match(control, /<Input/);
  });

  it("Delete account… focuses itself on click (WebKit), so Cancel returns focus to it, as Change email does", () => {
    const control = readFileSync(join(process.cwd(), "components/delete-account-control.tsx"), "utf8");
    assert.match(control, /event\.currentTarget\.focus\(\);\s*setOpen\(true\);/);
    const account = readFileSync(join(process.cwd(), "components/shell/account-view.tsx"), "utf8");
    assert.match(account, /event\.currentTarget\.focus\(\);\s*setChangeOpen\(true\);/);
  });

  it("Disconnect Instagram… focuses itself on click (WebKit), so Keep connected returns focus to it (round 2)", () => {
    const account = readFileSync(join(process.cwd(), "components/shell/account-view.tsx"), "utf8");
    assert.match(account, /event\.currentTarget\.focus\(\);\s*setDisconnectOpen\(true\);/);
    const settings = readFileSync(join(process.cwd(), "components/account-settings.tsx"), "utf8");
    assert.match(settings, /event\.currentTarget\.focus\(\);\s*onDisconnect\(\);/);
  });

  it("delete copy never says disconnect (Disconnect Instagram is its own, reversible action)", () => {
    const copy = readFileSync(join(process.cwd(), "lib/copy.ts"), "utf8");
    for (const line of copy.split("\n").filter((l) => /DELETE_ACCOUNT|DANGER_ZONE|DELETE_PAGE|EMAIL_ACCOUNT_DELETE/.test(l))) {
      assert.doesNotMatch(line, /disconnect/i, line);
    }
    const files = ["app/privacy/page.tsx", "app/delete/page.tsx", "app/data-deletion/page.tsx", "app/data-deletion/status/page.tsx", "app/not-found.tsx", "components/delete-account-control.tsx"];
    for (const f of files) {
      // The privacy policy names the separate, reversible "Disconnect Instagram" action in its retention section.
      const text = readFileSync(join(process.cwd(), f), "utf8")
        .replace(/\/auth\/disconnect/g, "")
        .replace(f === "app/privacy/page.tsx" ? /choose Disconnect Instagram|when you disconnect Instagram/g : /$^/g, "");
      assert.doesNotMatch(text, /disconnect/i, f);
    }
  });
});
