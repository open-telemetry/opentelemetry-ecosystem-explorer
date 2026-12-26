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
import type { TFunction } from "i18next";

/**
 * Kapa.ai "Ask AI" widget, the same assistant opentelemetry.io runs (see its
 * `layouts/_partials/hooks/head-end.html`). Loaded only when `VITE_KAPA_WEBSITE_ID`
 * is set, which netlify.toml does for production, deploy previews and the v1 branch deploy:
 * Kapa accepts questions only from domains enabled on the integration, so other builds
 * would show a launcher that cannot answer.
 *
 * Widget attributes: https://docs.kapa.ai/integrations/website-widget/configuration/behavior
 */

export const KAPA_SCRIPT_SRC = "https://widget.kapa.ai/kapa-widget.bundle.js";

const FOOTER_FLAG = "data-kapa-near-footer";

type KapaQueue = ((...args: unknown[]) => void) & {
  q?: unknown[][];
  c?: (args: unknown[]) => void;
};

declare global {
  interface Window {
    Kapa?: KapaQueue;
  }
}

export interface KapaOptions {
  websiteId: string;
  /**
   * The v1 redesign binds ⌘K to its own search box (`v1/components/home/global-search.tsx`),
   * so the widget only takes the shortcut in the legacy app.
   */
  openOnCommandK: boolean;
  /** Translated UI strings; the caller resolves them from the `layout` namespace. */
  strings: {
    modalTitle: string;
    /** Markdown; may contain links. */
    disclaimer: string;
    exampleQuestions: string[];
  };
  /** Called when the modal opens, for usage telemetry. */
  onModalOpen?: () => void;
}

/**
 * Resolves the widget strings from the `layout` namespace. i18next resolves
 * `loadNamespaces` even when the locale file fails to load, and `t` then returns the key,
 * so the text needs defaults and the questions may not be an array.
 */
export function kapaStrings(t: TFunction<"layout">): KapaOptions["strings"] {
  const questions: unknown = t("askAi.exampleQuestions", { returnObjects: true });
  return {
    modalTitle: t("askAi.modalTitle", { defaultValue: "OpenTelemetry AI" }),
    disclaimer: t("askAi.disclaimer", { defaultValue: "Answers can be wrong." }),
    exampleQuestions: Array.isArray(questions) ? questions : [],
  };
}

/** Attributes for the widget script tag. Exported for tests. */
export function kapaScriptAttributes({
  websiteId,
  openOnCommandK,
  strings,
}: KapaOptions): Record<string, string> {
  // Kapa splits this attribute on commas, so a question must not contain one.
  const exampleQuestions = strings.exampleQuestions.map((q) => q.replaceAll(",", "")).join(",");
  return {
    "data-website-id": websiteId,
    "data-project-name": "OpenTelemetry",
    "data-project-color": "#f5a800",
    "data-project-logo": "/img/logos/opentelemetry-logo-nav.png",
    "data-launcher-button-image": "/img/logos/opentelemetry-icon-white.svg",
    "data-modal-open-on-command-k": String(openOnCommandK),
    // Lets any element with this id open the modal, as opentelemetry.io's navbar button does.
    "data-modal-override-open-id": "ask-ai-trigger",
    "data-modal-title": strings.modalTitle,
    "data-chat-disclaimer": strings.disclaimer,
    ...(exampleQuestions && { "data-example-questions": exampleQuestions }),
    "data-user-analytics-fingerprint-enabled": "true",
    "data-modal-size": "80%",
    "data-font-size-lg": "1rem",
    // ThemeProvider resolves Auto into this attribute on <html>.
    "data-color-scheme-selector": "[data-theme='dark']",
    "data-mcp-enabled": "true",
    "data-mcp-server-url": "https://opentelemetry.mcp.kapa.ai",
  };
}

/**
 * Queues `window.Kapa(...)` calls until the bundle loads.
 * https://docs.kapa.ai/integrations/website-widget/javascript-api/preinitialize
 */
function preinitialize(win: Window): KapaQueue {
  if (!win.Kapa) {
    const queue: KapaQueue = (...args: unknown[]) => queue.c!(args);
    queue.q = [];
    queue.c = (args) => queue.q!.push(args);
    win.Kapa = queue;
  }
  return win.Kapa;
}

/**
 * Fades the launcher while a page footer is in view and the modal is closed, so it does not
 * cover the footer links (port of opentelemetry.io's `assets/js/kapa-footer-yield.js`).
 * React mounts and swaps the footer after load, so a MutationObserver re-targets the
 * IntersectionObserver whenever the footer element changes.
 *
 * Unlike opentelemetry.io, several explorer pages (home, about) fit in the viewport, so their
 * footer is always in view; fading there would hide the launcher for good. The launcher only
 * yields where the footer starts below the fold, so scrolling up brings it back.
 */
function yieldToFooter(doc: Document, kapa: KapaQueue): void {
  const win = doc.defaultView;
  if (!win || !("IntersectionObserver" in win) || !("MutationObserver" in win)) return;

  const root = doc.documentElement;
  let modalOpen = false;
  let footerVisible = false;
  let observed: Element | null = null;

  const update = () => {
    // Fade only when scrolling to the top would bring the footer out of view, and with it the
    // launcher back. A page that fits, or barely overflows, shows its footer at every scroll
    // position, so fading there would hide the launcher for good.
    const footerTop = observed ? observed.getBoundingClientRect().top + win.scrollY : 0;
    const footerCanLeave = footerTop >= win.innerHeight;
    root.toggleAttribute(FOOTER_FLAG, footerCanLeave && footerVisible && !modalOpen);
  };

  kapa("onModalOpen", () => {
    modalOpen = true;
    update();
  });
  kapa("onModalClose", () => {
    modalOpen = false;
    update();
  });

  const io = new win.IntersectionObserver((entries) => {
    footerVisible = entries[entries.length - 1].isIntersecting;
    update();
  });

  // Runs on every DOM change. The legacy footer survives route changes, so a page can stop
  // scrolling while the footer stays in view and IntersectionObserver never fires again:
  // re-evaluate the flag even when the footer element is unchanged.
  const retarget = () => {
    const footer = doc.querySelector("footer");
    if (footer !== observed) {
      if (observed) io.unobserve(observed);
      observed = footer;
      footerVisible = false;
      if (footer) io.observe(footer);
    }
    update();
  };

  new win.MutationObserver(retarget).observe(doc.body, { childList: true, subtree: true });
  // Resizing the window can stop the page from scrolling without any DOM change or
  // intersection change, so the flag needs re-evaluating there too.
  win.addEventListener("resize", update, { passive: true });
  retarget();
}

/** Injects the widget script once. Safe to call more than once. */
export function loadKapa(options: KapaOptions, doc: Document = document): void {
  if (doc.querySelector(`script[src="${KAPA_SCRIPT_SRC}"]`)) return;

  const kapa = preinitialize(doc.defaultView ?? window);
  if (options.onModalOpen) kapa("onModalOpen", options.onModalOpen);

  const script = doc.createElement("script");
  script.async = true;
  script.src = KAPA_SCRIPT_SRC;
  for (const [name, value] of Object.entries(kapaScriptAttributes(options))) {
    script.setAttribute(name, value);
  }
  doc.head.appendChild(script);

  yieldToFooter(doc, kapa);
}
