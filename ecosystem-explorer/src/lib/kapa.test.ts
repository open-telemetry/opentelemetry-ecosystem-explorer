/*
 * Copyright The OpenTelemetry Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { KAPA_SCRIPT_SRC, type KapaOptions, kapaScriptAttributes, loadKapa } from "@/lib/kapa";

const options: KapaOptions = {
  websiteId: "site-id",
  openOnCommandK: true,
  strings: {
    modalTitle: "Title",
    disclaimer: "Disclaimer [link](https://example.com)",
    exampleQuestions: ["First?", "Second, with comma?"],
  },
};

function cleanup() {
  document.head.querySelectorAll(`script[src="${KAPA_SCRIPT_SRC}"]`).forEach((s) => s.remove());
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-kapa-near-footer");
  delete window.Kapa;
  vi.unstubAllGlobals();
}

describe("kapaScriptAttributes", () => {
  it("passes the website id, strings and theme selector", () => {
    const attrs = kapaScriptAttributes(options);
    expect(attrs["data-website-id"]).toBe("site-id");
    expect(attrs["data-modal-title"]).toBe("Title");
    expect(attrs["data-chat-disclaimer"]).toBe("Disclaimer [link](https://example.com)");
    expect(attrs["data-color-scheme-selector"]).toBe("[data-theme='dark']");
  });

  it("strips commas inside example questions, since Kapa splits on them", () => {
    expect(kapaScriptAttributes(options)["data-example-questions"]).toBe(
      "First?,Second with comma?"
    );
  });

  it("leaves ⌘K to the app when asked", () => {
    expect(kapaScriptAttributes({ ...options, openOnCommandK: false })).toMatchObject({
      "data-modal-open-on-command-k": "false",
    });
  });
});

describe("loadKapa", () => {
  beforeEach(cleanup);
  afterEach(cleanup);

  it("injects one async script tag, even when called twice", () => {
    loadKapa(options);
    loadKapa(options);
    const scripts = document.head.querySelectorAll<HTMLScriptElement>(
      `script[src="${KAPA_SCRIPT_SRC}"]`
    );
    expect(scripts).toHaveLength(1);
    expect(scripts[0].async).toBe(true);
    expect(scripts[0].getAttribute("data-website-id")).toBe("site-id");
  });

  it("queues the modal-open callback until the bundle loads", () => {
    const onModalOpen = vi.fn();
    loadKapa({ ...options, onModalOpen });
    expect(window.Kapa?.q).toContainEqual(["onModalOpen", onModalOpen]);
  });

  /** Stubs IntersectionObserver and returns a function that reports footer visibility. */
  function stubIntersectionObserver(): (visible: boolean) => void {
    let report: (visible: boolean) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          report = (visible) => cb([{ isIntersecting: visible }]);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    return (visible) => report(visible);
  }

  const FOOTER_HEIGHT = 80;

  /**
   * jsdom has no layout, so place the footer by hand: at the bottom of a page of the given
   * height, with the page scrolled to the top.
   */
  function setPageHeight(height: number) {
    const footerTop = height - FOOTER_HEIGHT;
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: height,
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element
    ) {
      return { top: this.tagName === "FOOTER" ? footerTop : 0 } as DOMRect;
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
    delete (document.documentElement as { scrollHeight?: number }).scrollHeight;
  });

  it("fades the launcher while the footer of a scrolling page is in view and the modal is closed", () => {
    const report = stubIntersectionObserver();
    setPageHeight(window.innerHeight * 3);
    document.body.innerHTML = "<footer></footer>";
    loadKapa(options);
    const root = document.documentElement;

    report(true);
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(true);

    // Replay the queued modal handlers the way the bundle would.
    const handler = (name: string) =>
      window.Kapa!.q!.find(([event]) => event === name)![1] as () => void;
    handler("onModalOpen")();
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(false);
    handler("onModalClose")();
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(true);

    report(false);
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(false);
  });

  it("shows the launcher again when navigation leaves a page that fits, with the same footer", async () => {
    const report = stubIntersectionObserver();
    setPageHeight(window.innerHeight * 3);
    document.body.innerHTML = "<footer></footer>";
    loadKapa(options);
    const root = document.documentElement;

    report(true);
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(true);

    // A route change swaps the page content but keeps the footer element.
    setPageHeight(window.innerHeight);
    document.body.prepend(document.createElement("main"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(false);
  });

  it("shows the launcher again when a resize makes the page fit the viewport", () => {
    const report = stubIntersectionObserver();
    const originalHeight = window.innerHeight;
    setPageHeight(originalHeight * 2);
    document.body.innerHTML = "<footer></footer>";
    loadKapa(options);
    const root = document.documentElement;

    report(true);
    expect(root.hasAttribute("data-kapa-near-footer")).toBe(true);

    // The footer stays in view, so IntersectionObserver does not fire again.
    Object.defineProperty(window, "innerHeight", { configurable: true, value: originalHeight * 3 });
    try {
      window.dispatchEvent(new Event("resize"));
      expect(root.hasAttribute("data-kapa-near-footer")).toBe(false);
    } finally {
      Object.defineProperty(window, "innerHeight", { configurable: true, value: originalHeight });
    }
  });

  it("keeps the launcher on a page that overflows by less than the footer height", () => {
    const report = stubIntersectionObserver();
    // Scrolls by 20px, but the footer is in view at every scroll position.
    setPageHeight(window.innerHeight + 20);
    document.body.innerHTML = "<footer></footer>";
    loadKapa(options);

    report(true);
    expect(document.documentElement.hasAttribute("data-kapa-near-footer")).toBe(false);
  });

  it("keeps the launcher on pages that fit in the viewport", () => {
    const report = stubIntersectionObserver();
    setPageHeight(window.innerHeight);
    document.body.innerHTML = "<footer></footer>";
    loadKapa(options);

    report(true);
    expect(document.documentElement.hasAttribute("data-kapa-near-footer")).toBe(false);
  });
});
