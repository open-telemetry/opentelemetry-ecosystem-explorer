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
import { render, screen } from "@testing-library/react";
import i18n from "i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import javaAgentEs from "../../../../public/locales/es/java-agent.json";
import { VersionSelectorPanel } from "./telemetry-comparison/version-selector-panel";
import { VersionSelector } from "./version-selector";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

it.each([
  ["en", "2.0 (latest)"],
  ["es", "2.0 (última)"],
])("marks only the latest version in all three selectors in %s", async (language, latest) => {
  i18n.addResourceBundle("es", "java-agent", javaAgentEs);
  await i18n.changeLanguage(language);
  const versions = [
    { version: "2.0", is_latest: true },
    { version: "1.0", is_latest: false },
  ];

  render(
    <>
      <VersionSelector versions={versions} currentVersion="2.0" onVersionChange={vi.fn()} />
      <VersionSelectorPanel
        versions={versions}
        fromVersion="1.0"
        toVersion="2.0"
        onFromVersionChange={vi.fn()}
        onToVersionChange={vi.fn()}
        whenCondition="default"
        onWhenConditionChange={vi.fn()}
        availableConditions={["default"]}
      />
    </>
  );

  expect(screen.getAllByRole("option", { name: latest })).toHaveLength(3);
  expect(screen.getAllByRole("option", { name: "1.0" })).toHaveLength(3);
});
