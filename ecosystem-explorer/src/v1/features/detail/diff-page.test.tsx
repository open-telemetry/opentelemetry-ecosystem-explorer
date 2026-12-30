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
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CollectorDiffPageV1 } from "./diff-page";
import { useCollectorComponent, useComponentVersions } from "@/hooks/use-collector-data";
import type { CollectorComponent } from "@/types/collector";

vi.mock("@/hooks/use-collector-data", () => ({
  useCollectorComponent: vi.fn(),
  useComponentVersions: vi.fn(),
}));

function makeComponent(overrides: Partial<CollectorComponent>): CollectorComponent {
  return {
    id: "core-otlpreceiver",
    name: "otlpreceiver",
    ecosystem: "collector",
    type: "receiver",
    distribution: "core",
    display_name: "OTLP Receiver",
    description: "Receives data via OTLP.",
    status: { class: "receiver", stability: { alpha: ["traces"] }, distributions: ["core"] },
    ...overrides,
  };
}

// The `from` snapshot: alpha, traces only, original description.
const FROM = makeComponent({
  status: { class: "receiver", stability: { alpha: ["traces"] }, distributions: ["core"] },
  description: "Receives data via OTLP.",
});
// The `to` snapshot: promoted to beta, gained a metrics signal, reworded.
const TO = makeComponent({
  status: {
    class: "receiver",
    stability: { beta: ["traces", "metrics"] },
    distributions: ["core"],
  },
  description: "Receives telemetry via gRPC or HTTP in OTLP format.",
});

type ComponentState = ReturnType<typeof useCollectorComponent>;

function mockByVersion(map: Record<string, Partial<ComponentState>>) {
  vi.mocked(useCollectorComponent).mockImplementation((_d, _n, version) => ({
    data: null,
    loading: false,
    error: null,
    ...map[version],
  }));
}

function renderAtRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/collector/components/:distribution/:name/diff"
          element={<CollectorDiffPageV1 />}
        />
      </Routes>
    </MemoryRouter>
  );
}

const BASE = "/collector/components/core/otlpreceiver/diff";

describe("CollectorDiffPageV1", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Both releases carry the component unless a test says otherwise.
    vi.mocked(useComponentVersions).mockReturnValue({
      data: ["0.150.0", "0.149.0"],
      loading: false,
      error: null,
    });
  });

  it("replaces the previous page's title with a comparison title", () => {
    document.title = "Previous page";
    mockByVersion({
      "0.149.0": { data: FROM, loading: false, error: null },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(document.title).toBe("Compare OTLP Receiver versions — OpenTelemetry Collector");
  });

  it("renders the invalid-params state when from/to are missing", () => {
    mockByVersion({});

    renderAtRoute(BASE);

    expect(screen.getByRole("alert")).toHaveTextContent("Pick two versions to compare");
    // No diff sections render without a valid pair.
    expect(screen.queryByText("Configuration schema")).not.toBeInTheDocument();
  });

  it("renders the heading as one interpolated string, not a concatenation", () => {
    mockByVersion({
      "0.149.0": { data: FROM, loading: false, error: null },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Comparing otlpreceiver");
  });

  it("renders the live metadata diff between two versions", () => {
    mockByVersion({
      "0.149.0": { data: FROM, loading: false, error: null },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    // Stability levels changed (alpha -> beta), rendered as a readable list —
    // never the "|"-joined form used internally to compare the two sets.
    expect(screen.getByText("Stability levels:").closest("li")).toHaveTextContent(
      "Stability levels: alpha → beta"
    );
    expect(screen.getByText("Stability (traces):").closest("li")).toHaveTextContent(
      "Stability (traces): alpha → beta"
    );
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument();
    // A metrics signal was added between the two versions.
    expect(screen.getByText("+ signal metrics")).toBeInTheDocument();
    expect(screen.queryByText("Stability (metrics):")).not.toBeInTheDocument();
    // The description was reworded.
    expect(screen.getByText("Description was updated.")).toBeInTheDocument();
  });

  it("detects Elasticsearch metrics promotion when the overall stability levels stay the same", () => {
    const from = makeComponent({
      id: "contrib-elasticsearchexporter",
      name: "elasticsearchexporter",
      type: "exporter",
      distribution: "contrib",
      display_name: "Elasticsearch Exporter",
      description: "Exports telemetry to Elasticsearch.",
      status: {
        class: "exporter",
        stability: { beta: ["logs", "traces"], development: ["metrics", "profiles"] },
        distributions: ["contrib"],
      },
    });
    const to = makeComponent({
      ...from,
      status: {
        class: "exporter",
        stability: { beta: ["logs", "metrics", "traces"], development: ["profiles"] },
        distributions: ["contrib"],
      },
    });
    vi.mocked(useComponentVersions).mockReturnValue({
      data: ["0.163.0", "0.154.0"],
      loading: false,
      error: null,
    });
    mockByVersion({ "0.154.0": { data: from }, "0.163.0": { data: to } });

    renderAtRoute(
      "/collector/components/contrib/elasticsearchexporter/diff?from=0.154.0&to=0.163.0"
    );

    expect(screen.getByText("Stability (metrics):").closest("li")).toHaveTextContent(
      "Stability (metrics): development → beta"
    );
    expect(screen.queryByText("Stability levels:")).not.toBeInTheDocument();
    expect(screen.queryByText("Stability (logs):")).not.toBeInTheDocument();
    expect(screen.queryByText("+ signal metrics")).not.toBeInTheDocument();
    expect(screen.queryByText("− signal metrics")).not.toBeInTheDocument();
    expect(
      screen.queryByText("No metadata changes between these versions.")
    ).not.toBeInTheDocument();
  });

  it("compares every stability level for a signal and keeps removed signals separate", () => {
    const from = makeComponent({
      status: {
        class: "receiver",
        stability: { beta: ["traces", "logs"], alpha: ["traces"] },
        distributions: ["core"],
      },
    });
    const to = makeComponent({
      status: {
        class: "receiver",
        stability: { stable: ["traces"], beta: ["traces"] },
        distributions: ["core"],
      },
    });
    mockByVersion({ "0.149.0": { data: from }, "0.150.0": { data: to } });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByText("Stability (traces):").closest("li")).toHaveTextContent(
      "Stability (traces): alpha, beta → beta, stable"
    );
    expect(screen.getByText("− signal logs")).toBeInTheDocument();
    expect(screen.queryByText("Stability (logs):")).not.toBeInTheDocument();
  });

  it("ignores ordering differences in stability levels and signals", () => {
    const from = makeComponent({
      status: {
        class: "receiver",
        stability: { beta: ["traces", "logs"], alpha: ["traces"] },
        distributions: ["core"],
      },
    });
    const to = makeComponent({
      status: {
        class: "receiver",
        stability: { alpha: ["traces"], beta: ["logs", "traces", "traces"] },
        distributions: ["core"],
      },
    });
    mockByVersion({ "0.149.0": { data: from }, "0.150.0": { data: to } });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByText("No metadata changes between these versions.")).toBeInTheDocument();
  });

  it("shows the designed empty state for the config-schema section", () => {
    mockByVersion({
      "0.149.0": { data: FROM, loading: false, error: null },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByText("Configuration schema")).toBeInTheDocument();
    expect(screen.getByText(/doesn't yet expose a per-version config schema/)).toBeInTheDocument();
  });

  it("reports no metadata changes when the two snapshots are identical", () => {
    mockByVersion({
      "0.149.0": { data: FROM, loading: false, error: null },
      "0.150.0": { data: FROM, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByText("No metadata changes between these versions.")).toBeInTheDocument();
  });

  it("shows the loading state while either version is in flight", () => {
    mockByVersion({
      "0.149.0": { data: null, loading: true, error: null },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByRole("status")).toHaveTextContent("Loading both versions…");
  });

  it("shows the error state when a version fails to load", () => {
    mockByVersion({
      "0.149.0": { data: null, loading: false, error: new Error("boom") },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the diff");
    // The raw exception text is a stack-trace-grade string; users get guidance.
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Check the version numbers in the URL/);
  });

  it("names the release the component is missing from instead of erroring", () => {
    // The component was introduced in 0.150.0, so a `from` of 0.149.0 is not a
    // failure to report — it is a release the component was never part of.
    vi.mocked(useComponentVersions).mockReturnValue({
      data: ["0.150.0"],
      loading: false,
      error: null,
    });
    mockByVersion({
      "0.149.0": { data: null, loading: false, error: new Error("not found in version 0.149.0") },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Not in both releases");
    expect(alert).toHaveTextContent(/0\.149\.0/);
    expect(alert).not.toHaveTextContent("not found in version");
    expect(screen.queryByText("Couldn't load the diff")).not.toBeInTheDocument();
  });

  it("waits for the release list before classifying a failed load", () => {
    // Without the wait, the generic error flashes and is replaced a tick later.
    vi.mocked(useComponentVersions).mockReturnValue({ data: null, loading: true, error: null });
    mockByVersion({
      "0.149.0": { data: null, loading: false, error: new Error("boom") },
      "0.150.0": { data: TO, loading: false, error: null },
    });

    renderAtRoute(`${BASE}?from=0.149.0&to=0.150.0`);

    expect(screen.getByRole("status")).toHaveTextContent("Loading both versions…");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
