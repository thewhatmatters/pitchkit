import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Module from "node:module";
import { join } from "node:path";
import { JSDOM } from "jsdom";

// tsx runs this file as CommonJS and WMDS exports only an `import` condition: point
// `require("@thewhatmatters/wmds")` at its ESM entry, as lib/connect-dialog.test.ts does.
const WMDS_ENTRY = join(process.cwd(), "node_modules/@thewhatmatters/wmds/dist/index.js");
type Resolver = (request: string, ...rest: unknown[]) => string;
const moduleWithResolver = Module as unknown as { _resolveFilename: Resolver };
const resolveFilename = moduleWithResolver._resolveFilename;
moduleWithResolver._resolveFilename = function (this: unknown, request: string, ...rest: unknown[]) {
  return request === "@thewhatmatters/wmds" ? WMDS_ENTRY : resolveFilename.call(this, request, ...rest);
};

let dom: JSDOM;
const roots: { unmount(): void }[] = [];

function install() {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost", pretendToBeVisual: true });
  const { window } = dom;
  for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Element", "Event", "InputEvent", "KeyboardEvent", "FocusEvent", "MutationObserver", "navigator"]) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[key] });
  }
  for (const key of ["SVGElement", "DocumentFragment", "Text", "Comment", "Document", "CustomEvent", "MouseEvent", "PointerEvent"]) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[key] });
  }
  // WMDS reads motion preferences and computed styles when its entry loads.
  const matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
  for (const [key, value] of [["matchMedia", matchMedia], ["getComputedStyle", window.getComputedStyle.bind(window)], ["ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }]] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const raf = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16) as unknown as number;
  const caf = (id: number) => clearTimeout(id);
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, writable: true, value: raf });
  Object.defineProperty(globalThis, "cancelAnimationFrame", { configurable: true, writable: true, value: caf });
  window.requestAnimationFrame = raf;
  window.cancelAnimationFrame = caf;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}

describe("WMDS CodeInput as the sign-in step uses it (one real input drawn as 3 · 3 cells)", () => {
  before(install);
  // Unmount and close the window so WMDS timers don't keep the test process alive.
  after(async () => {
    const { act } = await import("react");
    await act(async () => roots.splice(0).forEach((root) => root.unmount()));
    dom.window.close();
  });

  async function mount() {
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const { CodeInput } = await import("@thewhatmatters/wmds");
    const completed: string[] = [];
    function Harness() {
      const [value, setValue] = React.useState("");
      return React.createElement(CodeInput, { id: "c", name: "code", length: 6, maxLength: 8, groups: [3, 3], value, onChange: setValue, onComplete: (v: string) => completed.push(v), "aria-label": "Sign-in code, 6 digits" });
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    roots.push(root);
    await act(async () => root.render(React.createElement(Harness)));
    const input = host.querySelector("input") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    const type = async (value: string) => {
      await act(async () => {
        setter.call(input, value);
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
    };
    const cells = () => Array.from(host.querySelectorAll("[data-code-cell]")).map((n) => n.textContent).join("");
    return { host, input, type, completed, cells };
  }

  it("is a single numeric one-time-code input; cells are decorative", async () => {
    const { host, input } = await mount();
    assert.equal(host.querySelectorAll("input").length, 1);
    assert.equal(input.getAttribute("autocomplete"), "one-time-code");
    assert.equal(input.getAttribute("inputmode"), "numeric");
    assert.equal(host.querySelectorAll("[data-code-group]").length, 2, "group · divider · group");
    assert.equal(host.querySelectorAll("[data-code-cell]").length, 6);
    for (const group of host.querySelectorAll("[data-code-group]")) assert.equal(group.getAttribute("aria-hidden"), "true");
  });

  it("strips non-digits, renders digits in the cells, submits once at the 6th digit", async () => {
    const { input, type, completed, cells } = await mount();
    await type("12-3 45");
    assert.equal(input.value, "12345");
    assert.equal(cells(), "12345");
    assert.deepEqual(completed, []);
    await type("123456");
    assert.deepEqual(completed, ["123456"]);
    await type("1234567");
    assert.deepEqual(completed, ["123456"], "no resubmit past 6");
  });

  it("an 8-digit paste is kept whole, submitted once, and the cells show the first 6", async () => {
    const { input, type, completed, cells } = await mount();
    await type("1234 5678");
    assert.equal(input.value, "12345678");
    assert.deepEqual(completed, ["12345678"]);
    assert.equal(cells(), "123456");
  });
});
