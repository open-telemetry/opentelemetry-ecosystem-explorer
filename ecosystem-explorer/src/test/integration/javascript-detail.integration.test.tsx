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

import { webcrypto } from "node:crypto";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";
import { loadConformance, loadIndex, loadPackage } from "@/lib/api/javascript-data";
import type { JavascriptIndex } from "@/types/javascript";
import { JavascriptDetailPageV1 } from "@/v1/features/javascript/javascript-detail-page";
import { JavascriptListPageV1 } from "@/v1/features/javascript/javascript-list-page";

let index: JavascriptIndex;

beforeAll(async () => {
  vi.stubGlobal("crypto", webcrypto);
  installFetchInterceptor();
  index = await loadIndex();
});
afterAll(() => {
  uninstallFetchInterceptor();
  vi.unstubAllGlobals();
});

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <div data-testid="location">{`${pathname}${search}`}</div>;
}

function renderIntegration(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <main>
        <Routes>
          <Route path="/javascript/instrumentation" element={<JavascriptListPageV1 />} />
          <Route path="/javascript/instrumentation/:name" element={<JavascriptDetailPageV1 />} />
        </Routes>
      </main>
      <LocationProbe />
    </MemoryRouter>
  );
}

const entryFor = (name: string) => {
  const entry = index.packages.find((p) => p.name === name);
  if (!entry) throw new Error(`${name} missing from public/data/javascript/index.json`);
  return entry;
};

describe("JavascriptDetailPageV1 — integration", () => {
  it("renders a Node package from its real content-addressed release file", async () => {
    const entry = entryFor("instrumentation-express");
    const pkg = await loadPackage(entry.name, undefined, index);
    const { container } = renderIntegration("/javascript/instrumentation/instrumentation-express");

    expect(
      await screen.findByRole("heading", { level: 1, name: entry.npm_package ?? entry.name })
    ).toBeInTheDocument();
    const overview = await screen.findByRole("region", { name: "Overview" });
    expect(within(overview).getByText(pkg.node_engine!)).toBeInTheDocument();
    expect(within(overview).getByText(pkg.repository!)).toBeInTheDocument();

    const supported = screen.getByRole("region", { name: "Supported versions" });
    for (const row of pkg.supported_versions ?? []) {
      expect(within(supported).getByText(row.version_range)).toBeInTheDocument();
    }
    const tested = screen.getByRole("region", { name: "Tested versions" });
    for (const row of pkg.tested_versions ?? []) {
      expect(within(tested).getByText(row.range)).toBeInTheDocument();
    }
    expect(screen.queryByRole("region", { name: "Bundled modules" })).not.toBeInTheDocument();
    expect(container.querySelector("main main")).toBeNull();
  });

  it("renders bundled browser modules per release and switches releases", async () => {
    const user = userEvent.setup();
    const entry = entryFor("browser-instrumentation");
    const oldest = entry.releases[entry.releases.length - 1];
    const latestPkg = await loadPackage(entry.name, undefined, index);
    const oldestPkg = await loadPackage(entry.name, oldest.version, index);
    expect(latestPkg.modules?.length).toBeGreaterThan(oldestPkg.modules?.length ?? 0);

    renderIntegration("/javascript/instrumentation/browser-instrumentation");

    const modules = await screen.findByRole("region", { name: "Bundled modules" });
    // Header row plus one row per bundled module of the latest release.
    expect(within(modules).getAllByRole("row")).toHaveLength(latestPkg.modules!.length + 1);
    for (const mod of latestPkg.modules!) {
      expect(within(modules).getByText(mod.import_path)).toBeInTheDocument();
    }

    const conformance = screen.getByRole("region", { name: "Browser conformance" });
    const report = await loadConformance(entry.name, index);
    if (entry.conformance) {
      expect(report).not.toBeNull();
      const { source, target } = report!;
      const link = await within(conformance).findByRole("link", { name: source.repository });
      expect(link).toHaveAttribute(
        "href",
        `https://github.com/${source.repository}/blob/${source.revision}/${source.report_path}`
      );
      for (const scenario of target.scenario_classes) {
        expect(within(conformance).getByText(scenario)).toBeInTheDocument();
      }
      if (target.findings.length) {
        await user.click(within(conformance).getByText(/^Show \d+ findings?$/));
        const messages = within(conformance)
          .getAllByRole("listitem")
          .map((item) => item.textContent);
        for (const finding of target.findings) {
          expect(messages).toContain(finding.id + finding.message);
        }
      }
    } else {
      expect(
        await within(conformance).findByText("No scenario report is available for this package.")
      ).toBeInTheDocument();
    }
    expect(within(conformance).getByRole("note")).toHaveTextContent(
      `Release ${entry.version} is unmeasured.`
    );

    await user.selectOptions(screen.getByRole("combobox", { name: "Release" }), oldest.version);
    expect(screen.getByTestId("location")).toHaveTextContent(
      `/javascript/instrumentation/browser-instrumentation?version=${oldest.version}`
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "Bundled modules" })).getAllByRole("row")
      ).toHaveLength(oldestPkg.modules!.length + 1)
    );
  });

  it("links a related package to its catalogued detail page", async () => {
    const user = userEvent.setup();
    const withRelated = index.packages.find((p) =>
      p.related?.some((r) => index.packages.some((q) => q.npm_package === r.npm_package))
    );
    if (!withRelated) return;
    const target = index.packages.find((q) =>
      withRelated.related!.some((r) => r.npm_package === q.npm_package)
    )!;

    renderIntegration(`/javascript/instrumentation/${withRelated.name}`);
    const related = await screen.findByRole("region", { name: "Related packages" });
    await user.click(within(related).getByRole("link", { name: target.npm_package! }));

    expect(screen.getByTestId("location")).toHaveTextContent(
      `/javascript/instrumentation/${target.name}`
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: target.npm_package! })
    ).toBeInTheDocument();
  });

  it("navigates from the list to a detail page and back to the filtered list", async () => {
    const user = userEvent.setup();
    renderIntegration("/javascript/instrumentation?platform=browser");

    await user.click(
      await screen.findByRole("link", { name: "@opentelemetry/browser-instrumentation" })
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "@opentelemetry/browser-instrumentation",
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "JavaScript instrumentations" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?platform=browser"
    );
  });

  it("shows not-found states for unknown packages and releases", async () => {
    const { unmount } = renderIntegration("/javascript/instrumentation/nope-xyz-does-not-exist");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Package not found" })
    ).toBeInTheDocument();
    unmount();

    renderIntegration("/javascript/instrumentation/instrumentation-express?version=0.0.0-nope");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Release not found" })
    ).toBeInTheDocument();
  });
});
