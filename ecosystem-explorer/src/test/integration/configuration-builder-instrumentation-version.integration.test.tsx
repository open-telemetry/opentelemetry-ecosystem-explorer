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
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vite-plus/test";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { normalizeRegistryName } from "@/lib/normalize-instrumentation";
import type { InstrumentationListEntry, VersionsIndex } from "@/types/javaagent";
import type { ConfigVersionsIndex } from "@/types/configuration";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";
import { renderBuilderPage as renderPage } from "./helpers/render-builder-page";
import { openInstrumentationTab } from "./helpers/open-instrumentation-tab";

const MANIFESTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../public/data/javaagent/versions"
);

const javaAgentVersionsIndex = JSON.parse(
  fs.readFileSync(path.join(MANIFESTS_DIR, "..", "versions-index.json"), "utf-8")
) as VersionsIndex;

const schemaVersionsIndex = JSON.parse(
  fs.readFileSync(path.join(MANIFESTS_DIR, "../../configuration/versions-index.json"), "utf-8")
) as ConfigVersionsIndex;

const latestSchemaVersion = schemaVersionsIndex.versions.find((v) => v.is_latest)!.version;
const latestAgentVersion = javaAgentVersionsIndex.versions.find((v) => v.is_latest)!.version;
const otherAgentVersion = javaAgentVersionsIndex.versions.find((v) => !v.is_latest)?.version;

function moduleNamesFor(version: string): Set<string> {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(MANIFESTS_DIR, `${version}-index.json`), "utf-8")
  ) as { instrumentations: Record<string, string> };
  return new Set(Object.keys(manifest.instrumentations).map(normalizeRegistryName));
}

// Pick a module present in the latest agent version but absent in `otherAgentVersion`,
// so the prune test exercises the actual code path regardless of which versions ship.
const moduleOnlyInLatest = (() => {
  if (!otherAgentVersion) return undefined;
  const latest = moduleNamesFor(latestAgentVersion);
  const other = moduleNamesFor(otherAgentVersion);
  return [...latest].find((m) => !other.has(m));
})();

const oldestAgentVersion = javaAgentVersionsIndex.versions.at(-1)?.version;

function loadBundle(version: string): InstrumentationListEntry[] {
  const entry = javaAgentVersionsIndex.versions.find((v) => v.version === version)!;
  return JSON.parse(
    fs.readFileSync(
      path.join(MANIFESTS_DIR, "..", "bundles", `${version}-${entry.bundle_hash}.json`),
      "utf-8"
    )
  ) as InstrumentationListEntry[];
}

// Pick a string-typed java.* option present in the latest agent version but
// absent in the oldest one, along with a module row that exposes it, so the
// output-filter test does not depend on which versions ship.
const javaOptionOnlyInLatest = (() => {
  if (!oldestAgentVersion || oldestAgentVersion === latestAgentVersion) return undefined;
  const oldNames = new Set(
    loadBundle(oldestAgentVersion).flatMap((e) =>
      (e.configurations ?? []).map((c) => c.declarative_name)
    )
  );
  for (const entry of loadBundle(latestAgentVersion)) {
    for (const cfg of entry.configurations ?? []) {
      const name = cfg.declarative_name;
      if (!name?.startsWith("java.") || cfg.type !== "string" || oldNames.has(name)) continue;
      return { name, module: normalizeRegistryName(entry.name) };
    }
  }
  return undefined;
})();

beforeAll(() => installFetchInterceptor());
afterAll(() => uninstallFetchInterceptor());
beforeEach(() => localStorage.clear());

async function findAgentSelector(): Promise<HTMLSelectElement> {
  return (await screen.findByLabelText("Agent", {}, { timeout: 10_000 })) as HTMLSelectElement;
}

describe("ConfigurationBuilderPage version selectors", () => {
  it("renders Schema and Agent selectors side by side in the page header", async () => {
    renderPage();
    const schema = (await screen.findByLabelText(
      "Schema",
      {},
      { timeout: 10_000 }
    )) as HTMLSelectElement;
    const agent = await findAgentSelector();
    expect(schema.value).toBe(latestSchemaVersion);
    expect(agent.value).toBe(latestAgentVersion);
  });

  it("re-runs the registry lookup and updates the Instrumentation tab when the Agent version changes", async () => {
    if (!otherAgentVersion) return;
    renderPage();
    const user = userEvent.setup();
    const agent = await findAgentSelector();

    await openInstrumentationTab(user);
    await screen.findByTestId("instrumentation-row-reactor", {}, { timeout: 10_000 });
    const preview = (await screen.findByLabelText(
      "Output Preview",
      {},
      { timeout: 10_000 }
    )) as HTMLElement;
    expect(preview.textContent).toContain(`Java agent: ${latestAgentVersion}`);

    await user.selectOptions(agent, otherAgentVersion);

    await waitFor(
      () => {
        expect(preview.textContent).toContain(`Java agent: ${otherAgentVersion}`);
      },
      { timeout: 10_000 }
    );
    expect(preview.textContent).not.toContain(`Java agent: ${latestAgentVersion}`);
    await screen.findByTestId("instrumentation-row-reactor", {}, { timeout: 10_000 });
  });

  it("updates the YAML preview header from the SDK tab when the Agent version changes", async () => {
    if (!otherAgentVersion) return;
    renderPage();
    const user = userEvent.setup();
    const preview = (await screen.findByLabelText(
      "Output Preview",
      {},
      { timeout: 10_000 }
    )) as HTMLElement;
    expect(preview.textContent).toContain(`Java agent: ${latestAgentVersion}`);

    const agent = await findAgentSelector();
    await user.selectOptions(agent, otherAgentVersion);

    await waitFor(() => {
      expect(preview.textContent).toContain(`Java agent: ${otherAgentVersion}`);
    });
    expect(preview.textContent).not.toContain(`Java agent: ${latestAgentVersion}`);
  });

  it("preserves user-entered configuration values when the Agent version changes", async () => {
    if (!otherAgentVersion) return;
    renderPage();
    const user = userEvent.setup();
    const resourceToggle = await screen.findByRole(
      "switch",
      { name: /Enable Resource/i },
      { timeout: 10_000 }
    );
    expect(resourceToggle).toHaveAttribute("aria-checked", "true");
    await user.click(resourceToggle);
    await waitFor(() => expect(resourceToggle).toHaveAttribute("aria-checked", "false"));

    const agent = await findAgentSelector();
    await user.selectOptions(agent, otherAgentVersion);

    expect(resourceToggle).toHaveAttribute("aria-checked", "false");
  });

  it("prunes instrumentation customizations referencing modules absent from the selected Agent version", async () => {
    if (!otherAgentVersion || !moduleOnlyInLatest) return;
    const orphan = moduleOnlyInLatest;
    const orphanLineRe = new RegExp(`\\b${orphan}:`);
    renderPage();
    const user = userEvent.setup();
    const agent = await findAgentSelector();

    await openInstrumentationTab(user);
    const row = (await screen.findByTestId(
      `instrumentation-row-${orphan}`,
      {},
      { timeout: 10_000 }
    )) as HTMLElement;

    // Expand the row
    await user.click(within(row).getByRole("heading", { name: orphan }));
    // Disable to customize it
    await user.click(within(row).getByRole("button", { name: /Disabled/i }));

    const preview = (await screen.findByLabelText(
      "Output Preview",
      {},
      { timeout: 10_000 }
    )) as HTMLElement;
    await waitFor(() => expect(preview.textContent).toMatch(orphanLineRe));

    await user.selectOptions(agent, otherAgentVersion);

    await waitFor(
      () => {
        expect(preview.textContent).toContain(`Java agent: ${otherAgentVersion}`);
        expect(preview.textContent).not.toMatch(orphanLineRe);
        expect(preview.textContent).not.toMatch(/^distribution:/m);
      },
      { timeout: 10_000 }
    );
  });

  it("hides java.* option values the selected Agent version lacks and restores them on switch back", async () => {
    if (!oldestAgentVersion || !javaOptionOnlyInLatest) return;
    const { name, module } = javaOptionOnlyInLatest;
    const marker = "ecosystem_explorer_marker_value";
    renderPage();
    const user = userEvent.setup();
    const agent = await findAgentSelector();

    await openInstrumentationTab(user);
    const row = (await screen.findByTestId(
      `instrumentation-row-${module}`,
      {},
      { timeout: 10_000 }
    )) as HTMLElement;
    await user.click(within(row).getByRole("heading", { name: module }));

    const field = within(row).getByTestId(`config-field-${name}`);
    await user.click(within(field).getByRole("button", { name: /Customize/i }));
    const input = within(field).getByRole("textbox", { name });
    await user.clear(input);
    await user.type(input, marker);

    const preview = (await screen.findByLabelText(
      "Output Preview",
      {},
      { timeout: 10_000 }
    )) as HTMLElement;
    await waitFor(() => expect(preview.textContent).toContain(marker));

    await user.selectOptions(agent, oldestAgentVersion);
    await waitFor(
      () => {
        expect(preview.textContent).toContain(`Java agent: ${oldestAgentVersion}`);
        expect(preview.textContent).not.toContain(marker);
      },
      { timeout: 10_000 }
    );

    await user.selectOptions(agent, latestAgentVersion);
    await waitFor(
      () => {
        expect(preview.textContent).toContain(`Java agent: ${latestAgentVersion}`);
        expect(preview.textContent).toContain(marker);
      },
      { timeout: 10_000 }
    );
  });

  it("does not persist the Agent selection: remount resets to latest with empty localStorage", async () => {
    if (!otherAgentVersion) return;
    const { unmount } = renderPage();
    const user = userEvent.setup();
    const agent = await findAgentSelector();
    await user.selectOptions(agent, otherAgentVersion);
    expect(agent.value).toBe(otherAgentVersion);

    unmount();
    expect(localStorage.length).toBe(0);

    renderPage();
    const reloaded = await findAgentSelector();
    expect(reloaded.value).toBe(latestAgentVersion);
  });
});
