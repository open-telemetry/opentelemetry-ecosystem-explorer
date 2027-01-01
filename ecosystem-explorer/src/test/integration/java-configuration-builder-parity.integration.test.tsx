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
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, expect, it, vi } from "vite-plus/test";
import { ConfigurationBuilderPage } from "@/features/java-agent/configuration/configuration-builder-page";
import { loadConfigVersions } from "@/lib/api/configuration-data";
import { loadVersions } from "@/lib/api/javaagent-data";
import { JavaConfigurationBuilderPageV1 } from "@/v1/features/java-agent/java-configuration-builder-page";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";

beforeAll(() => {
  installFetchInterceptor();
  vi.stubGlobal("confirm", () => true);
});
afterAll(() => {
  uninstallFetchInterceptor();
  vi.unstubAllGlobals();
});

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pick = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value } });

/** What a visitor can read and set below the breadcrumbs. */
function readPage() {
  const editor = screen.getByRole("tabpanel");
  const titleRow = screen.getByRole("heading", { level: 1 }).parentElement!;
  return {
    title: document.title,
    header: titleRow.parentElement!.textContent,
    links: [...document.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')].map(
      ({ href, textContent }) => [textContent, href]
    ),
    selects: ["Schema", "Agent", "Target"].map((label) => {
      const select = screen.getByRole<HTMLSelectElement>("combobox", { name: label });
      return [select.id, select.value, ...[...select.options].map(({ text }) => text)];
    }),
    text: editor.textContent,
    switches: within(editor)
      .queryAllByRole("switch")
      .map((toggle) => [toggle.getAttribute("aria-label"), toggle.getAttribute("aria-checked")]),
  };
}

/** Takes one page through every control its header has and both tabs, and reads it at each stop. */
async function walk(Page: ComponentType) {
  // Both would otherwise carry over from the last walk: the builder saves its edits here.
  localStorage.clear();
  document.title = "";
  const { versions: schemas } = await loadConfigVersions();
  const { versions: agents } = await loadVersions();
  const oldSchema = schemas.at(-1)!.version;
  const oldAgent = agents.at(-1)!.version;
  const stops: Record<string, ReturnType<typeof readPage>> = {};
  const stop = async (name: string, yaml: RegExp) => {
    await waitFor(
      () => {
        expect(screen.getByRole("region", { name: "Generated YAML" })).toHaveTextContent(yaml);
        expect(screen.queryByText(/^Loading/)).toBeNull();
      },
      { timeout: 8_000 }
    );
    stops[name] = readPage();
  };

  render(
    <MemoryRouter initialEntries={["/java-agent/configuration/builder"]}>
      <Page />
    </MemoryRouter>
  );
  await stop("start", /Java agent: .* resource:/);
  press("Add all");
  await stop("every section added", /attribute_limits:/);
  pick("Target", "spring_starter");
  await stop("Spring Boot starter", /otel: file_format/);
  pick("Agent", oldAgent);
  await stop("oldest agent", new RegExp(`Java agent: ${oldAgent} `));
  await userEvent.click(screen.getByRole("tab", { name: "Instrumentation" }));
  await stop("Instrumentation tab", /attribute_limits:/);
  press("Add all instrumentation configs");
  await stop("every instrumentation setting added", /instrumentation\/development:/);
  pick("Schema", oldSchema);
  await stop(
    "oldest schema, still on the Instrumentation tab",
    new RegExp(`version: ${oldSchema}`)
  );
  await userEvent.click(screen.getByRole("tab", { name: "SDK" }));
  await stop("oldest schema, SDK tab", new RegExp(`version: ${oldSchema}`));
  cleanup();
  return stops;
}

it("shows and generates the same on the legacy page and its V1 port", async () => {
  const legacy = await walk(ConfigurationBuilderPage);
  expect(await walk(JavaConfigurationBuilderPageV1)).toEqual(legacy);
}, 60_000);
