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

import { describe, it, expect, vi, beforeEach } from "vite-plus/test";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { JavaReleaseComparisonPageV1 } from "./java-release-comparison-page";
import type { InstrumentationDiff, ReleaseDiff } from "@/features/java-agent/utils/release-diff";

vi.mock("@/hooks/use-javaagent-data", () => ({
  useVersions: vi.fn(),
}));

vi.mock("@/features/java-agent/hooks/use-release-comparison", () => ({
  useReleaseComparison: vi.fn(),
}));

import { useVersions } from "@/hooks/use-javaagent-data";
import { useReleaseComparison } from "@/features/java-agent/hooks/use-release-comparison";

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderPage(initialPath = "/java-agent/releases?from=1.0.0&to=2.0.0") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/java-agent/releases" element={<JavaReleaseComparisonPageV1 />} />
      </Routes>
      <LocationDisplay />
    </MemoryRouter>
  );
}

const mockVersions = {
  data: {
    versions: [
      { version: "2.1.0", is_latest: true },
      { version: "2.0.0", is_latest: false },
      { version: "1.0.0", is_latest: false },
    ],
  },
  loading: false,
  error: null,
};

function makeInstrumentation(
  id: string,
  status: InstrumentationDiff["status"],
  options: {
    spans?: number;
    metrics?: number;
    configAdded?: string[];
    configChanged?: string[];
    configRemoved?: string[];
  } = {}
): InstrumentationDiff {
  const {
    spans = 0,
    metrics = 0,
    configAdded = [],
    configChanged = [],
    configRemoved = [],
  } = options;
  const hasConfigDiff =
    configAdded.length > 0 || configChanged.length > 0 || configRemoved.length > 0;
  return {
    id,
    displayName: `${id} Display`,
    status,
    configDiff: hasConfigDiff
      ? { added: configAdded, changed: configChanged, removed: configRemoved }
      : undefined,
    telemetryDiff: {
      spans: Array.from({ length: spans }, () => ({
        status: "changed" as const,
        span: { span_kind: "CLIENT" as const },
      })),
      metrics: Array.from({ length: metrics }, (_, i) => ({
        status: "changed" as const,
        metric: {
          name: `metric-${i}`,
          description: "Metric description",
          instrument: "counter" as const,
          data_type: "COUNTER" as const,
          unit: "1",
        },
      })),
    },
  };
}

function makeDiff(): ReleaseDiff {
  return {
    fromVersion: "1.0.0",
    toVersion: "2.0.0",
    instrumentations: [
      makeInstrumentation("added-1", "added", { spans: 1 }),
      makeInstrumentation("changed-1", "changed", {
        metrics: 2,
        configAdded: ["otel.instrumentation.changed.enabled"],
        configChanged: ["otel.instrumentation.changed.mode"],
        configRemoved: ["otel.instrumentation.changed.legacy"],
      }),
      makeInstrumentation("removed-1", "removed", { spans: 1, metrics: 1 }),
      makeInstrumentation("unchanged-1", "unchanged"),
    ],
    aggregateMetrics: [
      {
        name: "http.server.request.duration",
        description: "Duration of HTTP server requests.",
        emittedBy: ["spring-webmvc-6.0", "servlet-5.0"],
      },
    ],
    totals: { added: 1, changed: 1, removed: 1 },
  };
}

describe("JavaReleaseComparisonPageV1", () => {
  beforeEach(() => {
    vi.mocked(useVersions).mockReturnValue(mockVersions);
    vi.mocked(useReleaseComparison).mockReturnValue({
      diff: makeDiff(),
      loading: false,
      error: null,
    });
  });

  it("renders SubNav breadcrumbs and page title", () => {
    renderPage();

    const nav = screen.getByRole("navigation", { name: /breadcrumb/i });
    expect(within(nav).getByRole("link", { name: "Explorer" })).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "OpenTelemetry Java Agent" })).toHaveAttribute(
      "href",
      "/java-agent"
    );
    expect(within(nav).getByText("Release Comparison")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Release Comparison" })
    ).toBeInTheDocument();
  });

  it("populates default from and to query parameters when omitted", () => {
    renderPage("/java-agent/releases");
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/java-agent/releases?from=2.0.0&to=2.1.0"
    );
  });

  it("updates URL when changing version selectors", async () => {
    const user = userEvent.setup();
    renderPage("/java-agent/releases?from=1.0.0&to=2.0.0");

    await user.selectOptions(screen.getByLabelText("To"), "2.1.0");
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/java-agent/releases?from=1.0.0&to=2.1.0"
    );
  });

  it("renders single and multiple changelog links", () => {
    const { unmount } = renderPage("/java-agent/releases?from=2.0.0&to=2.1.0");
    const singleLink = screen.getByRole("link", { name: /View Changelog for 2\.1\.0/i });
    expect(singleLink).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/tag/v2.1.0"
    );
    unmount();

    renderPage("/java-agent/releases?from=1.0.0&to=2.1.0");
    expect(screen.getByText("View Changelogs...")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Release 2.1.0" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Release 2.0.0" })).toBeInTheDocument();
  });

  it("filters modules by status and persists ?status= in URL", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText("added-1 Display")).toBeInTheDocument();
    expect(screen.getByText("changed-1 Display")).toBeInTheDocument();
    expect(screen.getByText("removed-1 Display")).toBeInTheDocument();
    expect(screen.queryByText("unchanged-1 Display")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "added");

    expect(screen.getByTestId("location")).toHaveTextContent("status=added");
    expect(screen.getByText("added-1 Display")).toBeInTheDocument();
    expect(screen.queryByText("changed-1 Display")).not.toBeInTheDocument();
    expect(screen.queryByText("removed-1 Display")).not.toBeInTheDocument();
  });

  it("toggles telemetry filters with aria-pressed and persists ?telemetry=", async () => {
    const user = userEvent.setup();
    renderPage();

    const spansBtn = screen.getByRole("button", { name: "Spans" });
    const metricsBtn = screen.getByRole("button", { name: "Metrics" });
    expect(spansBtn).toHaveAttribute("aria-pressed", "false");
    expect(metricsBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(metricsBtn);
    expect(metricsBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("location")).toHaveTextContent("telemetry=metrics");
    expect(screen.queryByText("added-1 Display")).not.toBeInTheDocument();
    expect(screen.getByText("changed-1 Display")).toBeInTheDocument();
    expect(screen.getByText("removed-1 Display")).toBeInTheDocument();
  });

  it("shows empty filtered state and resets filters via Clear all", async () => {
    const user = userEvent.setup();
    renderPage("/java-agent/releases?from=1.0.0&to=2.0.0&status=added&telemetry=metrics");

    expect(screen.getByText("No modules match the selected filters.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/java-agent/releases?from=1.0.0&to=2.0.0"
    );
    expect(screen.getByText("added-1 Display")).toBeInTheDocument();
  });

  it("links removed instrumentations to fromVersion and active ones to toVersion", () => {
    renderPage("/java-agent/releases?from=1.0.0&to=2.0.0");

    const links = screen.getAllByRole("link", { name: "View Instrumentation Details" });
    expect(links).toHaveLength(3);
    expect(links[0]).toHaveAttribute("href", "/java-agent/instrumentation/added-1?version=2.0.0");
    expect(links[1]).toHaveAttribute("href", "/java-agent/instrumentation/changed-1?version=2.0.0");
    expect(links[2]).toHaveAttribute("href", "/java-agent/instrumentation/removed-1?version=1.0.0");
  });

  it("expands a diff card to show configuration changes and telemetry diff", async () => {
    const user = userEvent.setup();
    renderPage();

    const expandBtn = screen.getByRole("button", {
      name: "Toggle differences for changed-1 Display",
    });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");

    await user.click(expandBtn);
    expect(expandBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Configuration Changes")).toBeInTheDocument();
    expect(screen.getByText("otel.instrumentation.changed.enabled")).toBeInTheDocument();
    expect(screen.getByText("otel.instrumentation.changed.mode")).toBeInTheDocument();
    expect(screen.getByText("otel.instrumentation.changed.legacy")).toBeInTheDocument();
    expect(
      screen.getByText("This module has telemetry or configuration changes")
    ).toBeInTheDocument();
    expect(screen.getByText("Added:")).toBeInTheDocument();
    expect(screen.getByText("Changed:")).toBeInTheDocument();
    expect(screen.getByText("Removed:")).toBeInTheDocument();
  });

  it("hides empty telemetry diff section when a module has only configuration changes", async () => {
    const user = userEvent.setup();
    vi.mocked(useReleaseComparison).mockReturnValue({
      diff: {
        fromVersion: "1.0.0",
        toVersion: "2.0.0",
        instrumentations: [
          makeInstrumentation("config-only-1", "changed", {
            configChanged: ["otel.instrumentation.config-only.enabled"],
          }),
        ],
        aggregateMetrics: [],
        totals: { added: 0, changed: 1, removed: 0 },
      },
      loading: false,
      error: null,
    });

    renderPage();

    await user.click(
      screen.getByRole("button", { name: "Toggle differences for config-only-1 Display" })
    );

    expect(screen.getByText("Configuration Changes")).toBeInTheDocument();
    expect(screen.getByText("otel.instrumentation.config-only.enabled")).toBeInTheDocument();
    expect(screen.queryByText("No differences found")).not.toBeInTheDocument();
  });

  it("switches tabs via click and keyboard and renders scrollable metrics table", async () => {
    const user = userEvent.setup();
    renderPage();

    const changesTab = screen.getByRole("tab", { name: "Changes Summary" });
    const metricsTab = screen.getByRole("tab", { name: "All Metrics (2.0.0)" });

    changesTab.focus();
    await user.keyboard("{ArrowRight}");

    expect(metricsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("location")).toHaveTextContent("tab=metrics");

    const tableRegion = screen.getByRole("region", { name: "Aggregate Metrics" });
    expect(tableRegion).toHaveAttribute("tabindex", "0");
    const table = within(tableRegion).getByRole("table");
    expect(table.closest(".td-table-wrap")).toBe(tableRegion);
    expect(screen.getByText("http.server.request.duration")).toBeInTheDocument();
    expect(screen.getByText("spring-webmvc-6.0")).toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");
    expect(changesTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("location")).not.toHaveTextContent("tab=");
  });

  it("renders invalid comparison warning when from version is newer than to version", () => {
    renderPage("/java-agent/releases?from=2.1.0&to=1.0.0");

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Invalid Comparison")).toBeInTheDocument();
    expect(
      within(alert).getByText(
        "Comparisons are usually performed from an older version to a newer version."
      )
    ).toBeInTheDocument();
  });

  it("renders same-version prompt when from equals to", () => {
    renderPage("/java-agent/releases?from=2.0.0&to=2.0.0");
    expect(screen.getByText("Select two different versions to see changes.")).toBeInTheDocument();
  });

  it("renders loading and error states", () => {
    vi.mocked(useReleaseComparison).mockReturnValue({
      diff: null,
      loading: true,
      error: null,
    });
    const { unmount } = renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Comparing Releases...");
    unmount();

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadErr = new Error("Network failure");
    vi.mocked(useReleaseComparison).mockReturnValue({
      diff: null,
      loading: false,
      error: loadErr,
    });
    renderPage();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Error loading comparison data");
    expect(alert).toHaveTextContent("Please try refreshing the page.");
    expect(alert).not.toHaveTextContent("Network failure");
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to load Java agent release comparison:",
      loadErr
    );
  });
});
