import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { JSDOM } from "jsdom";

function install() {
  const { window } = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost", pretendToBeVisual: true });
  for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Node", "Element", "Event", "InputEvent", "KeyboardEvent", "FocusEvent", "MutationObserver", "navigator"]) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[key] });
  }
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, writable: true, value: (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0) });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}

describe("CodeInput (one real input drawn as 3 · 3 cells)", () => {
  before(install);

  async function mount() {
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const { CodeInput } = await import("../components/code-input");
    const completed: string[] = [];
    function Harness() {
      const [value, setValue] = React.useState("");
      return React.createElement(CodeInput, { id: "c", name: "code", value, onChange: setValue, onComplete: (v: string) => completed.push(v), "aria-label": "Sign-in code, 6 digits" });
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => createRoot(host).render(React.createElement(Harness)));
    const input = host.querySelector("input") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    const type = async (value: string) => {
      await act(async () => {
        setter.call(input, value);
        input.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
    };
    const cells = () => Array.from(host.querySelectorAll('[aria-hidden="true"] span.tabular-nums')).map((n) => n.textContent).join("");
    return { host, input, type, completed, cells };
  }

  it("is a single numeric one-time-code input; cells are decorative", async () => {
    const { host, input } = await mount();
    assert.equal(host.querySelectorAll("input").length, 1);
    assert.equal(input.getAttribute("autocomplete"), "one-time-code");
    assert.equal(input.getAttribute("inputmode"), "numeric");
    assert.equal(input.getAttribute("maxlength"), "8");
    assert.equal(host.querySelector('[aria-hidden="true"]')?.children.length, 3, "group · divider · group");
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
