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
import i18n from "@/i18n/config";
import { loadKapa } from "@/lib/kapa";
import { isLikelyBot, trackEvent } from "@/lib/telemetry";
import { shouldRenderV1 } from "@/lib/v1-preview";

const websiteId = import.meta.env.VITE_KAPA_WEBSITE_ID;

// Bots get no widget: it would only add a third-party bundle to crawls and Lighthouse runs.
if (websiteId && !isLikelyBot()) {
  // The widget reads its strings once, from the script tag, so wait until i18next has
  // detected the language and loaded the locale file. `i18n/config.ts` starts init without
  // awaiting it; loading the namespace before init finishes could fetch only the English
  // fallback. A later language switch keeps the strings of the language the page loaded in.
  const initialized = i18n.isInitialized
    ? Promise.resolve()
    : new Promise<void>((resolve) => i18n.on("initialized", () => resolve()));
  void initialized
    .then(() => i18n.loadNamespaces("layout"))
    .then(() => {
      const t = i18n.getFixedT(null, "layout");
      loadKapa({
        websiteId,
        openOnCommandK: !shouldRenderV1(),
        strings: {
          modalTitle: t("askAi.modalTitle"),
          disclaimer: t("askAi.disclaimer"),
          exampleQuestions: t("askAi.exampleQuestions", { returnObjects: true }) as string[],
        },
        onModalOpen: () => trackEvent("ask_ai_open", { path: window.location.pathname }),
      });
    });
}
