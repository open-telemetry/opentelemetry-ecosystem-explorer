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
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CollectorDetailPage } from "./collector-detail-page";
import {
  useCollectorComponent,
  useCollectorDeprecations,
  useCollectorVersions,
  useComponentReadme,
} from "@/hooks/use-collector-data";
import type { CollectorComponent } from "@/types/collector";

vi.mock("@/hooks/use-collector-data", () => ({
  useCollectorComponent: vi.fn(),
  useCollectorDeprecations: vi.fn(),
  useCollectorVersions: vi.fn(),
  useComponentReadme: vi.fn(),
}));

const mockComponentWithoutTelemetry: CollectorComponent = {
  id: "core-otlpreceiver",
  name: "otlpreceiver",
  ecosystem: "collector",
  type: "receiver",
  distribution: "core",
  display_name: "OTLP Receiver",
  description: "Receives data via OTLP.",
  repository: "opentelemetry-collector",
  status: {
    class: "receiver",
    stability: { stable: ["traces", "metrics", "logs"] },
    distributions: ["core"],
  },
};

const mockComponentWithTelemetry: CollectorComponent = {
  ...mockComponentWithoutTelemetry,
  metrics: {
    "my.metric.name": {
      description: "A test metric",
      enabled: true,
      unit: "bytes",
      sum: {
        monotonic: true,
        value_type: "int",
        aggregation_temporality: "cumulative",
      },
    },
  },
};

const mockComponentWithInternalTelemetry: CollectorComponent = {
  ...mockComponentWithoutTelemetry,
  telemetry: {
    metrics: {
      processor_test_internal_metric: {
        description: "An internal self-observability metric",
        enabled: true,
        unit: "1",
        sum: {
          monotonic: true,
          value_type: "int",
        },
      },
    },
  },
};

const mockComponentWithReadme: CollectorComponent = {
  ...mockComponentWithoutTelemetry,
  markdown_hash: "abc123def456",
};

const mockComponentWithFeatureGates: CollectorComponent = {
  ...mockComponentWithoutTelemetry,
  feature_gates: [
    {
      id: "receiver.otlpreceiver.MyGate",
      stage: "alpha",
      description: "A test feature gate.",
      from_version: "v0.158.0",
      reference_url: "https://github.com/open-telemetry/opentelemetry-collector-contrib/issues/1",
    },
  ],
};

const mockComponentWithBacktickDescription: CollectorComponent = {
  ...mockComponentWithoutTelemetry,
  description: "Fetches metrics via the `/metrics/json` endpoint.",
};

function renderAtRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/collector/components/:distribution/:name" element={<CollectorDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("CollectorDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useComponentReadme).mockReturnValue({ data: null, loading: false, error: null });
    vi.mocked(useCollectorDeprecations).mockReturnValue({
      data: { ecosystem: "collector", components: [] },
      loading: false,
      error: null,
    });
  });

  it("shows an error state instead of an infinite loading spinner when the versions fetch fails and no ?version= is present", () => {
    // Regression guard for the versions-fetch-failure deadlock: with no
    // ?version= in the URL, `version` can only ever be resolved from
    // useCollectorVersions()'s data. If that fetch fails, the page must
    // fall through to the error UI instead of spinning forever.
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: null,
      loading: false,
      error: new Error("Failed to load collector-versions-index: 500 Internal Server Error"),
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("heading", { name: "Error loading component" })).toBeInTheDocument();
    expect(
      screen.getByText("Failed to load collector-versions-index: 500 Internal Server Error")
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading component...")).not.toBeInTheDocument();
    // The error state must still offer a way out.
    expect(screen.getByRole("button", { name: /go back/i })).toBeInTheDocument();
  });

  it("still shows the loading state while versions are genuinely in flight (no error yet)", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: null,
      loading: true,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByText("Loading component...")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Error loading component" })
    ).not.toBeInTheDocument();
  });

  it("renders the component when the version resolves and the component loads successfully", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Error loading component" })
    ).not.toBeInTheDocument();
  });

  it("renders backtick-wrapped text in the description as code elements", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithBacktickDescription,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByText("/metrics/json").tagName).toBe("CODE");
  });

  it("preserves the existing error UI when the component fetch itself fails with a valid version", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: null,
      loading: false,
      error: new Error('Collector component "core-otlpreceiver" not found in version 0.150.0'),
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.150.0");

    expect(screen.getByRole("heading", { name: "Error loading component" })).toBeInTheDocument();
    expect(
      screen.getByText('Collector component "core-otlpreceiver" not found in version 0.150.0')
    ).toBeInTheDocument();
  });

  it("shows an unavailable state instead of silently rendering nothing when Version Comparison is opened and the versions fetch failed", async () => {
    // Regression guard: with ?version= present, the page can render before/without
    // useCollectorVersions() resolving. If it settles with an error, `versionData` stays
    // null forever, and the comparison toggle must show an explicit error state instead of
    // rendering nothing.
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: null,
      loading: false,
      error: new Error("Failed to load collector-versions-index"),
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithInternalTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.150.0");

    const internalTelemetryTab = screen.getByRole("tab", { name: "Internal Telemetry" });
    await user.click(internalTelemetryTab);

    const comparisonButton = screen.getByRole("button", { name: "Version Comparison" });
    await user.click(comparisonButton);

    expect(screen.getByText("Comparison unavailable")).toBeInTheDocument();
    expect(
      screen.getByText("Could not load the list of versions needed for comparison.")
    ).toBeInTheDocument();
    // This panel explains the failure in translated copy, unlike the whole-page error state
    // above, which does surface the raw hook message. The raw error must not leak in here.
    expect(screen.queryByText("Failed to load collector-versions-index")).not.toBeInTheDocument();
  });

  it("resolves the version from the URL immediately when ?version= is present, independent of the versions fetch", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: null,
      loading: false,
      error: new Error("Failed to load collector-versions-index"),
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.150.0");

    expect(useCollectorComponent).toHaveBeenCalledWith("core", "otlpreceiver", "0.150.0");
    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
  });

  it("resolves a deprecated component through its last version and shows removal details", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.157.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorDeprecations).mockReturnValue({
      data: {
        ecosystem: "collector",
        components: [
          {
            id: "core-otlpreceiver",
            name: "otlpreceiver",
            distribution: "core",
            type: "receiver",
            component_hash: "abc123def456",
            last_version: "0.149.0",
            deprecated_in_version: "0.150.0",
          },
        ],
      },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithReadme,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=deprecated");

    expect(useCollectorComponent).toHaveBeenCalledWith("core", "otlpreceiver", "0.149.0");
    expect(screen.getByRole("note")).toHaveTextContent(/0\.149\.0.*0\.150\.0/);
    expect(
      screen.queryByRole("heading", { name: "This component has been removed" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("Deprecated")).toBeInTheDocument();
  });

  it("does not render Telemetry tab when component has no metrics", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("tab", { name: /telemetry/i })).not.toBeInTheDocument();
  });

  it("renders Telemetry tab when component has metrics and displays content on click", async () => {
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const telemetryTab = screen.getByRole("tab", { name: /telemetry/i });
    expect(telemetryTab).toBeInTheDocument();

    await user.click(telemetryTab);

    expect(screen.getByText("my.metric.name")).toBeInTheDocument();
  });

  it("does not render Internal Telemetry tab when component has no telemetry field", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("tab", { name: "Internal Telemetry" })).not.toBeInTheDocument();
  });

  it("renders Internal Telemetry tab when component has internal telemetry and shows the Current view by default", async () => {
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithInternalTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const internalTelemetryTab = screen.getByRole("tab", { name: "Internal Telemetry" });
    expect(internalTelemetryTab).toBeInTheDocument();

    await user.click(internalTelemetryTab);

    expect(screen.getByText("processor_test_internal_metric")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Current View" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Version Comparison" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("renders the existing Telemetry tab and the new Internal Telemetry tab independently when a component has both metrics and internal telemetry", async () => {
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: {
        ...mockComponentWithTelemetry,
        telemetry: mockComponentWithInternalTelemetry.telemetry,
      },
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const telemetryTab = screen.getByRole("tab", { name: "Telemetry" });
    const internalTelemetryTab = screen.getByRole("tab", { name: "Internal Telemetry" });
    expect(telemetryTab).toBeInTheDocument();
    expect(internalTelemetryTab).toBeInTheDocument();

    await user.click(telemetryTab);
    expect(screen.getByText("my.metric.name")).toBeInTheDocument();
    expect(screen.queryByText("processor_test_internal_metric")).not.toBeInTheDocument();

    await user.click(internalTelemetryTab);
    expect(screen.getByText("processor_test_internal_metric")).toBeInTheDocument();
    expect(screen.queryByText("my.metric.name")).not.toBeInTheDocument();
  });

  it("does not render Feature Gates tab when component has no feature_gates", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("tab", { name: /feature gates/i })).not.toBeInTheDocument();
  });

  it("renders Feature Gates tab when component has feature_gates and displays content on click", async () => {
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithFeatureGates,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const featureGatesTab = screen.getByRole("tab", { name: /feature gates/i });
    expect(featureGatesTab).toBeInTheDocument();

    await user.click(featureGatesTab);

    expect(screen.getByText("receiver.otlpreceiver.MyGate")).toBeInTheDocument();
  });

  it("does not render Readme tab when component has no markdown_hash", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("tab", { name: /readme/i })).not.toBeInTheDocument();
  });

  it("renders Readme tab when component has markdown_hash and displays content on click", async () => {
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithReadme,
      loading: false,
      error: null,
    });
    vi.mocked(useComponentReadme).mockReturnValue({
      data: "# Usage Notes\n\nSome readme content.",
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const readmeTab = screen.getByRole("tab", { name: /readme/i });
    expect(readmeTab).toBeInTheDocument();

    await user.click(readmeTab);

    expect(useComponentReadme).toHaveBeenCalledWith("otlpreceiver", "abc123def456");
    expect(screen.getByText("Usage Notes")).toBeInTheDocument();
    expect(screen.getByText("Some readme content.")).toBeInTheDocument();
  });

  it("shows Distribution Availability under the Details tab instead of Stability", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: {
        ...mockComponentWithoutTelemetry,
        status: {
          class: "receiver",
          stability: { stable: ["traces", "metrics", "logs"] },
          distributions: ["core", "contrib", "k8s", "otlp", "prometheus", "ebpf-profiler"],
        },
      },
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    // Details is the default active tab, so Distribution Availability should
    // already be visible without switching tabs.
    expect(screen.getByText("Distribution Availability")).toBeInTheDocument();
    expect(screen.getByText("OpenTelemetry Collector Contrib")).toBeInTheDocument();
    expect(screen.getByText("OpenTelemetry Collector K8s")).toBeInTheDocument();
    expect(screen.getByText("OpenTelemetry Collector OTLP")).toBeInTheDocument();
    expect(screen.getByText("OpenTelemetry Collector Prometheus")).toBeInTheDocument();
    expect(screen.getByText("OpenTelemetry Collector eBPF Profiler")).toBeInTheDocument();

    // The renamed source-repo field replaces the old ambiguous "Distribution" label.
    expect(screen.getByText("Source Repository")).toBeInTheDocument();
    expect(screen.queryByText("Distribution", { selector: "h4" })).not.toBeInTheDocument();
  });

  it("no longer renders Distribution Availability under the Stability tab", async () => {
    const user = userEvent.setup();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: {
        ...mockComponentWithoutTelemetry,
        status: {
          class: "receiver",
          stability: { stable: ["traces", "metrics", "logs"] },
          distributions: ["core", "contrib"],
        },
      },
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const stabilityTab = screen.getByRole("tab", { name: /stability/i });
    await user.click(stabilityTab);

    expect(screen.getByText("Stability Levels")).toBeInTheDocument();
    expect(screen.queryByText("Distribution Availability")).not.toBeInTheDocument();
  });

  it("View Source Code link points to the main branch when no version is explicitly selected", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    const sourceLink = screen.getByRole("link", { name: /source code/i });
    expect(sourceLink).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector/tree/main/receiver/otlpreceiver"
    );
  });

  it("View Source Code link points to the specific v-tagged branch when a version is explicitly selected", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.150.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: mockComponentWithoutTelemetry,
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.150.0");

    const sourceLink = screen.getByRole("link", { name: /source code/i });
    expect(sourceLink).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector/tree/v0.150.0/receiver/otlpreceiver"
    );
  });
  it("shows manifest-only components with their pinned source and unknown metadata", () => {
    const module = "github.com/prometheus/prometheus-opentelemetry-collector/receivers/yace";
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.166.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: {
        id: "external-yace-unique",
        name: "yace-unique",
        display_name: "yace",
        distribution: "external",
        type: "receiver",
        ecosystem: "collector",
        module,
        metadata_available: false,
        module_versions: { prometheus: "v0.3.0", contrib: "v0.2.0" },
        source_urls: {
          "v0.3.0":
            "https://github.com/prometheus/prometheus-opentelemetry-collector/tree/receivers/yace/v0.3.0/receivers/yace",
          "v0.2.0":
            "https://github.com/prometheus/prometheus-opentelemetry-collector/tree/receivers/yace/v0.2.0/receivers/yace",
        },
        status: { class: "receiver", stability: {}, distributions: ["prometheus", "contrib"] },
      },
      loading: false,
      error: null,
    });
    renderAtRoute("/collector/components/external/yace-unique?version=0.166.0");
    expect(screen.getByRole("heading", { name: "yace" })).toBeInTheDocument();
    expect(screen.getByText(/upstream metadata is not available yet/i)).toBeInTheDocument();
    expect(screen.getByText("prometheus: v0.3.0")).toBeInTheDocument();
    expect(screen.getByText("contrib: v0.2.0")).toBeInTheDocument();
    expect(screen.getByText(module)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /source code \(v0.3.0\)/i })).toHaveAttribute(
      "href",
      "https://github.com/prometheus/prometheus-opentelemetry-collector/tree/receivers/yace/v0.3.0/receivers/yace"
    );
    expect(screen.getAllByRole("link", { name: /source code/i })).toHaveLength(2);
  });

  it("uses the source-file index for vanity modules instead of inventing an OTel GitHub path", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: { versions: [{ version: "0.166.0", is_latest: true }] },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockReturnValue({
      data: {
        id: "external-profiler",
        name: "profiler",
        display_name: "profiler",
        type: "receiver",
        distribution: "external",
        ecosystem: "collector",
        module: "go.opentelemetry.io/ebpf-profiler",
        source_urls: {
          "v0.1.0":
            "https://pkg.go.dev/go.opentelemetry.io/ebpf-profiler@v0.1.0#section-sourcefiles",
        },
      },
      loading: false,
      error: null,
    });
    renderAtRoute("/collector/components/external/profiler");
    expect(screen.getByRole("link", { name: /source code/i })).toHaveAttribute(
      "href",
      "https://pkg.go.dev/go.opentelemetry.io/ebpf-profiler@v0.1.0#section-sourcefiles"
    );
    expect(screen.getByText("View module source files")).toBeInTheDocument();
  });
});
