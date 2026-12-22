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
import "@/test/dom-matchers";
import { beforeAll, vi } from "vite-plus/test";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import commonEn from "../../public/locales/en/common.json";
import layoutEn from "../../public/locales/en/layout.json";
import homeEn from "../../public/locales/en/home.json";
import collectorEn from "../../public/locales/en/collector.json";
import javaAgentEn from "../../public/locales/en/java-agent.json";
import javascriptEn from "../../public/locales/en/javascript.json";
import ecosystemEn from "../../public/locales/en/ecosystem.json";
import aboutEn from "../../public/locales/en/about.json";
import listEn from "../../public/locales/en/list.json";
import detailEn from "../../public/locales/en/detail.json";
import semanticConventionsEn from "../../public/locales/en/semantic-conventions.json";
import pythonEn from "../../public/locales/en/python.json";
import rubyEn from "../../public/locales/en/ruby.json";

void i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  ns: [
    "common",
    "layout",
    "home",
    "collector",
    "java-agent",
    "javascript",
    "ecosystem",
    "about",
    "list",
    "detail",
    "semantic-conventions",
    "python",
    "ruby",
  ],
  defaultNS: "common",
  resources: {
    en: {
      common: commonEn,
      layout: layoutEn,
      home: homeEn,
      collector: collectorEn,
      "java-agent": javaAgentEn,
      javascript: javascriptEn,
      ecosystem: ecosystemEn,
      about: aboutEn,
      list: listEn,
      detail: detailEn,
      "semantic-conventions": semanticConventionsEn,
      python: pythonEn,
      ruby: rubyEn,
    },
  },
});

/*
 * jsdom doesn't ship `window.matchMedia`, but `ThemeProvider` calls it on
 * mount (via `useSyncExternalStore`) to resolve `auto` mode. Provide a stub
 * globally so tests that render anything under the provider don't have to
 * wire it up themselves. It returns `matches: true` for every query, including
 * dark-mode preferences and desktop breakpoints. Drawer and breakpoint tests
 * must install an explicit viewport mock.
 *
 * beforeAll is correct here: the stub is a constant value that never needs
 * resetting between tests in the same file.
 */
beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

class ResizeObserverMock {
  constructor() {}

  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock as typeof ResizeObserver;
HTMLElement.prototype.scrollIntoView = vi.fn();
HTMLElement.prototype.hasPointerCapture = vi.fn();
HTMLElement.prototype.releasePointerCapture = vi.fn();
