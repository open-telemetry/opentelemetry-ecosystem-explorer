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

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CollectorDetailPageV1 } from "@/v1/features/detail/detail-page";
import {
  useCollectorComponent,
  useCollectorComponents,
  useCollectorDeprecations,
  useCollectorVersions,
  useComponentReadme,
  useComponentVersions,
} from "@/hooks/use-collector-data";
import type { CollectorComponent, IndexComponent } from "@/types/collector";

vi.mock("@/hooks/use-collector-data", () => ({
  useCollectorComponent: vi.fn(),
  useCollectorComponents: vi.fn(),
  useCollectorDeprecations: vi.fn(),
  useCollectorVersions: vi.fn(),
  useComponentReadme: vi.fn(),
  useComponentVersions: vi.fn(),
}));

const component: CollectorComponent = {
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
  metrics: {
    otelcol_receiver_accepted_spans: {
      description: "Number of spans successfully pushed into the pipeline.",
      enabled: true,
      unit: "1",
      sum: { value_type: "int", monotonic: true },
    },
  },
  attributes: {
    transport: { description: "The transport protocol.", type: "string" },
  },
  resource_attributes: {
    "service.name": { description: "The service name.", type: "string" },
  },
};

const siblings: IndexComponent[] = [
  { id: "core-otlpreceiver", name: "otlpreceiver", distribution: "core", type: "receiver" },
  { id: "contrib-kafkareceiver", name: "kafkareceiver", distribution: "contrib", type: "receiver" },
  { id: "core-batchprocessor", name: "batchprocessor", distribution: "core", type: "processor" },
];

function mockHooks(overrides?: {
  componentState?: Partial<ReturnType<typeof useCollectorComponent>>;
  versionsState?: Partial<ReturnType<typeof useCollectorVersions>>;
  componentsState?: Partial<ReturnType<typeof useCollectorComponents>>;
  componentVersionsState?: Partial<ReturnType<typeof useComponentVersions>>;
}) {
  vi.mocked(useComponentVersions).mockReturnValue({
    data: ["0.150.0", "0.149.0"],
    loading: false,
    error: null,
    ...overrides?.componentVersionsState,
  });
  vi.mocked(useCollectorVersions).mockReturnValue({
    data: {
      versions: [
        { version: "0.150.0", is_latest: true },
        { version: "0.149.0", is_latest: false },
      ],
    },
    loading: false,
    error: null,
    ...overrides?.versionsState,
  });
  vi.mocked(useCollectorComponent).mockReturnValue({
    data: component,
    loading: false,
    error: null,
    ...overrides?.componentState,
  });
  vi.mocked(useCollectorComponents).mockReturnValue({
    data: siblings,
    loading: false,
    error: null,
    ...overrides?.componentsState,
  });
  vi.mocked(useCollectorDeprecations).mockReturnValue({
    data: { ecosystem: "collector", components: [] },
    loading: false,
    error: null,
  });
  vi.mocked(useComponentReadme).mockReturnValue({ data: null, loading: false, error: null });
}

function DetailNavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="location">{location.pathname + location.search + location.hash}</div>
      <button onClick={() => navigate({ hash: "#readme", search: location.search })}>
        Test README link
      </button>
      <button
        onClick={() => navigate({ hash: "#examples", search: location.search }, { replace: true })}
      >
        Test replace
      </button>
      <button onClick={() => navigate(-1)}>Test back</button>
      <button onClick={() => navigate(1)}>Test forward</button>
    </>
  );
}

function renderAtRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DetailNavigationProbe />
      <Routes>
        <Route
          path="/collector/components/:distribution/:name"
          element={<CollectorDetailPageV1 />}
        />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = "";
});

describe("CollectorDetailPageV1", () => {
  it("replaces the previous page's title with the component's", () => {
    document.title = "Previous page";
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(document.title).toBe("OTLP Receiver — OpenTelemetry Collector");
  });

  it("resolves the latest version and renders when the URL carries no ?version=", () => {
    // Regression guard: the list page links to a bare
    // /collector/components/:distribution/:name (no ?version=). Without the
    // is_latest fallback, useCollectorComponent gets an empty version and the
    // page renders "not found".
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("heading", { name: "OTLP Receiver" })).toBeInTheDocument();
    expect(screen.queryByText("Component not found")).not.toBeInTheDocument();
  });

  it("leaves the main landmark to V1App", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("heading", { name: "OTLP Receiver" })).toBeInTheDocument();
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });

  it("shows the loading state while versions are in flight and no ?version= is present", () => {
    mockHooks({
      versionsState: { data: null, loading: true, error: null },
      componentState: { data: null, loading: false, error: null },
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByText("Loading component…")).toBeInTheDocument();
  });

  it("shows the not-found state when the component fails to load", () => {
    mockHooks({
      componentState: { data: null, loading: false, error: new Error("boom") },
    });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("alert")).toHaveTextContent("Component not found");
    // The raw exception text is a stack-trace-grade string; users get the copy.
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/The registry has no entry/);
    expect(document.title).toBe("Page not found — OpenTelemetry Ecosystem Explorer");
  });

  it("titles a component that no release contains as not found", () => {
    mockHooks({
      componentVersionsState: { data: [] },
      componentState: { data: null, loading: false, error: new Error("boom") },
    });

    renderAtRoute("/collector/components/core/madeupreceiver");

    expect(document.title).toBe("Page not found — OpenTelemetry Ecosystem Explorer");
  });

  it("names the release a component is missing from and links one that has it", () => {
    // Reaching a version the component was never in is an expected state, not
    // a load failure, so it gets its own answer plus a way out.
    mockHooks({
      componentVersionsState: { data: ["0.150.0"] },
      componentState: { data: null, loading: false, error: new Error("not found in 0.149.0") },
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.149.0");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Not in this release");
    expect(alert).toHaveTextContent(/0\.149\.0/);
    expect(alert).not.toHaveTextContent("not found in 0.149.0");
    expect(document.title).toBe("otlpreceiver — OpenTelemetry Collector");
    expect(screen.getByRole("link", { name: "View 0.150.0 instead" })).toHaveAttribute(
      "href",
      "/collector/components/core/otlpreceiver?version=0.150.0"
    );
  });

  it("waits for the release list before classifying a failed load", () => {
    // Without the wait, the generic not-found flashes and is replaced a tick later.
    mockHooks({
      componentVersionsState: { data: null, loading: true, error: null },
      componentState: { data: null, loading: false, error: new Error("boom") },
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.149.0");

    expect(screen.getByRole("status")).toHaveTextContent("Loading component…");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("builds sibling links as /distribution/name and drops non-matching types", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    // Same-type siblings are listed with distribution/name hrefs.
    expect(screen.getByRole("link", { name: /kafkareceiver/ })).toHaveAttribute(
      "href",
      "/collector/components/contrib/kafkareceiver"
    );
    // A processor is filtered out of the receiver's sibling list.
    expect(screen.queryByRole("link", { name: /batchprocessor/ })).not.toBeInTheDocument();
  });

  it("preserves an explicit ?version= on sibling links", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.149.0");

    expect(screen.getByRole("link", { name: /kafkareceiver/ })).toHaveAttribute(
      "href",
      "/collector/components/contrib/kafkareceiver?version=0.149.0"
    );
  });

  it("resolves deprecated details through the last available version", () => {
    mockHooks({ componentVersionsState: { data: ["0.149.0"] } });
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

    renderAtRoute("/collector/components/core/otlpreceiver?version=deprecated");

    expect(useCollectorComponent).toHaveBeenCalledWith("core", "otlpreceiver", "0.149.0");
    const notice = screen.getByRole("note");
    expect(notice).toHaveClass("td-detail-notice");
    expect(notice).not.toHaveClass("td-detail-header");
    expect(notice).toHaveTextContent(/0\.149\.0.*0\.150\.0/);
  });

  it("renders the README for an active component with markdown_hash", async () => {
    const user = userEvent.setup();
    mockHooks({
      componentState: { data: { ...component, markdown_hash: "activereadme123" } },
    });
    vi.mocked(useComponentReadme).mockReturnValue({
      data: "# Active README",
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver");
    await user.click(screen.getByRole("tab", { name: "README" }));

    expect(screen.getByRole("heading", { name: "Active README" })).toBeInTheDocument();
    expect(useComponentReadme).toHaveBeenCalledWith("otlpreceiver", "activereadme123");
  });

  it("renders the fallback README tab when markdown_hash is absent", async () => {
    const user = userEvent.setup();
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");
    await user.click(screen.getByRole("tab", { name: "README" }));

    expect(useComponentReadme).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /README/i })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector/tree/main/receiver/otlpreceiver"
    );
  });

  it("renders the preserved README from the deprecated component's last version", async () => {
    const user = userEvent.setup();
    mockHooks({
      componentState: { data: { ...component, markdown_hash: "readmehash123" } },
      componentVersionsState: { data: ["0.149.0"] },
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
    vi.mocked(useComponentReadme).mockReturnValue({
      data: "# Preserved README",
      loading: false,
      error: null,
    });

    renderAtRoute("/collector/components/core/otlpreceiver?version=deprecated");
    await user.click(screen.getByRole("tab", { name: "README" }));

    expect(screen.getByRole("heading", { name: "Preserved README" })).toBeInTheDocument();
    expect(useComponentReadme).toHaveBeenCalledWith("otlpreceiver", "readmehash123");
  });

  it("renders the right rail: version timeline, diff selector, and compatibility card", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    // Right-rail landmark, disambiguated from the left rail by its label.
    expect(
      screen.getByRole("complementary", { name: "Version history and compatibility" })
    ).toBeInTheDocument();

    // Timeline links the current version back to itself with an explicit ?version=.
    expect(screen.getByRole("heading", { name: "Version history" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "0.150.0" })).toHaveAttribute(
      "href",
      "/collector/components/core/otlpreceiver?version=0.150.0"
    );

    // Diff selector defaults to previous -> current and builds the query-param diff link.
    expect(screen.getByRole("link", { name: /Diff/ })).toHaveAttribute(
      "href",
      "/collector/components/core/otlpreceiver/diff?from=0.149.0&to=0.150.0"
    );

    // Compatibility card renders (it returns null unless distributions exist).
    expect(screen.getByRole("heading", { name: "Compatibility" })).toBeInTheDocument();
  });

  it("shows per-signal stability with a level legend", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    const table = screen.getByRole("table", { name: "Stability Levels" });
    expect(within(table).getByRole("columnheader", { name: "Traces" })).toBeInTheDocument();
    expect(within(table).getAllByText("Stable")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "Stability Legend" })).toBeInTheDocument();
  });

  it("keeps the selected tab when the Stability anchor is clicked", async () => {
    const user = userEvent.setup();
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver#attributes");
    await user.click(screen.getByRole("button", { name: "Stability" }));

    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByTestId("location")).toHaveTextContent(/#attributes$/);
    expect(document.getElementById("stability")).toHaveFocus();
  });

  it("shows emitted metrics with their type and unit", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    const table = screen.getByRole("table", { name: "Emitted Telemetry" });
    const row = within(table).getByRole("row", { name: /otelcol_receiver_accepted_spans/ });
    expect(within(row).getByText("Sum")).toBeInTheDocument();
    expect(within(row).getByText("1")).toBeInTheDocument();
  });

  it("omits the emitted telemetry section and anchor when there are no metrics", () => {
    mockHooks({ componentState: { data: { ...component, metrics: undefined } } });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("heading", { name: "Emitted Telemetry" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Emitted telemetry" })).not.toBeInTheDocument();
  });

  it("keeps the selected tab when the Emitted telemetry anchor is clicked", async () => {
    const user = userEvent.setup();
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver#attributes");
    await user.click(screen.getByRole("button", { name: "Emitted telemetry" }));

    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByTestId("location")).toHaveTextContent(/#attributes$/);
    expect(document.getElementById("telemetry")).toHaveFocus();
  });

  it("shows feature gates and keeps the selected tab when their anchor is clicked", async () => {
    const user = userEvent.setup();
    mockHooks({
      componentState: {
        data: {
          ...component,
          feature_gates: [
            { id: "receiver.otlp.UseNewPath", stage: "alpha", description: "Use the new path." },
          ],
        },
      },
    });

    renderAtRoute("/collector/components/core/otlpreceiver#attributes");

    expect(screen.getByRole("heading", { name: "Feature Gates" })).toBeInTheDocument();
    expect(screen.getByText("receiver.otlp.UseNewPath")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Feature gates" }));

    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByTestId("location")).toHaveTextContent(/#attributes$/);
    expect(document.getElementById("feature-gates")).toHaveFocus();
  });

  it("omits feature gates when the component has none", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("heading", { name: "Feature Gates" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Feature gates" })).not.toBeInTheDocument();
  });

  it("shows where the component ships, with the docker pull command", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("heading", { name: "Distribution Availability" })).toBeInTheDocument();
    expect(screen.getByText("docker pull otel/opentelemetry-collector:latest")).toBeInTheDocument();
  });

  it("keeps the selected tab when the Distributions anchor is clicked", async () => {
    const user = userEvent.setup();
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver#attributes");
    await user.click(screen.getByRole("button", { name: "Distributions" }));

    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByTestId("location")).toHaveTextContent(/#attributes$/);
    expect(document.getElementById("distributions")).toHaveFocus();
  });

  it("hides the distributions section when viewing an older release", () => {
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.149.0");

    expect(screen.getByRole("heading", { name: "OTLP Receiver" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Distribution Availability" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/docker pull/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Distributions" })).not.toBeInTheDocument();
  });

  it("hides the distributions section for a removed component", () => {
    mockHooks({ componentVersionsState: { data: ["0.149.0"] } });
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

    renderAtRoute("/collector/components/core/otlpreceiver?version=deprecated");

    expect(
      screen.queryByRole("heading", { name: "Distribution Availability" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/docker pull/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Distributions" })).not.toBeInTheDocument();
  });

  it("lists only the releases the component actually appears in", () => {
    // Regression: the rail was fed the global versions index, so a component
    // introduced in the newest release still linked every older version. Those
    // links resolve to a manifest with no entry for the component, and the page
    // renders "not found".
    mockHooks({ componentVersionsState: { data: ["0.150.0"] } });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("link", { name: "0.150.0" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "0.149.0" })).not.toBeInTheDocument();
  });

  it("hides the diff selector when the component exists in a single release", () => {
    // Nothing to compare against, so the selector renders nothing rather than
    // offering a diff whose `from` version has no manifest entry.
    mockHooks({ componentVersionsState: { data: ["0.150.0"] } });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.queryByRole("link", { name: /Diff/ })).not.toBeInTheDocument();
  });

  it("shows only the viewed release while component versions are in flight", () => {
    // The fallback must not be the global index: rendering it during the fetch
    // would make the dead links clickable for exactly that window.
    mockHooks({ componentVersionsState: { data: null, loading: true, error: null } });

    renderAtRoute("/collector/components/core/otlpreceiver?version=0.149.0");

    expect(screen.getByRole("link", { name: "0.149.0" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "0.150.0" })).not.toBeInTheDocument();
  });

  it("defaults the diff selector to a pair drawn from the filtered releases", () => {
    // 0.148.0 is in the component's own history but not in the two-entry global
    // index the other tests mock, proving the selector reads the filtered list.
    mockHooks({ componentVersionsState: { data: ["0.150.0", "0.148.0"] } });

    renderAtRoute("/collector/components/core/otlpreceiver");

    expect(screen.getByRole("link", { name: /Diff/ })).toHaveAttribute(
      "href",
      "/collector/components/core/otlpreceiver/diff?from=0.148.0&to=0.150.0"
    );
  });

  it("wires component telemetry into the attributes tab", async () => {
    const user = userEvent.setup();
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    await user.click(screen.getByRole("tab", { name: "Attributes" }));

    // Scoped to the tab panel: the emitted telemetry section repeats the metric names.
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("otelcol_receiver_accepted_spans")).toBeInTheDocument();
    expect(within(panel).getByText("transport")).toBeInTheDocument();
    expect(within(panel).getByText("service.name")).toBeInTheDocument();
    expect(within(panel).getByText("Metric")).toBeInTheDocument();
    expect(screen.getByText("Resource attribute")).toBeInTheDocument();
  });

  it("switches tabs from the on-page anchor instead of leaving a dead hash link", async () => {
    // Regression: on-page tab anchors and the tablist once shared the same
    // hash namespace, so clicking an anchor for an inactive tab flipped the
    // tab as a side effect and never scrolled. The anchor is now a button that
    // drives the tab switch directly.
    const user = userEvent.setup();
    mockHooks();

    renderAtRoute("/collector/components/core/otlpreceiver");

    // Configuration is the default tab; its empty state is showing.
    expect(screen.getByText("No configuration schema yet")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Emitted attributes" }));

    expect(
      within(screen.getByRole("tabpanel")).getByText("otelcol_receiver_accepted_spans")
    ).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("#attributes");
  });
});

describe("Collector detail tab routing", () => {
  beforeEach(() => {
    mockHooks();
  });

  it("reads direct hashes and follows same-route router navigation and history", async () => {
    const user = userEvent.setup();
    renderAtRoute("/collector/components/core/otlpreceiver?version=0.149.0#attributes");
    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await user.click(screen.getByRole("button", { name: "Test README link" }));
    expect(screen.getByRole("tab", { name: "README" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await user.click(screen.getByRole("button", { name: "Test forward" }));
    expect(screen.getByRole("tab", { name: "README" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Test replace" }));
    expect(screen.getByRole("tab", { name: "Examples" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "Configuration" }));
    expect(screen.getByTestId("location")).toHaveTextContent("?version=0.149.0#configuration");
    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(screen.getByRole("tab", { name: "Attributes" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await user.click(screen.getByRole("button", { name: "Test forward" }));
    expect(screen.getByRole("tab", { name: "Configuration" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it.each(["", "#unknown", "#placement"])(
    "defaults to Configuration for %s without rewriting the URL",
    (hash) => {
      const path = `/collector/components/core/otlpreceiver?version=0.149.0${hash}`;
      renderAtRoute(path);
      expect(screen.getByRole("tab", { name: "Configuration" })).toHaveAttribute(
        "aria-selected",
        "true"
      );
      expect(screen.getByTestId("location").textContent).toBe(path);
    }
  );
});

describe("Collector detail release changes", () => {
  it.each([
    ["+0.149.0+", "0.149.0", "?version=0.149.0", "v0.149.0"],
    ["+%09+", "0.150.0", "", "main"],
    ["v0.149.0", "0.149.0", "?version=0.149.0", "v0.149.0"],
    ["+v0.149.0+", "0.149.0", "?version=0.149.0", "v0.149.0"],
  ])(
    "keeps data, source and navigation consistent for version=%s",
    (query, version, suffix, ref) => {
      mockHooks();
      renderAtRoute(`/collector/components/core/otlpreceiver?version=${query}`);
      expect(useCollectorComponent).toHaveBeenLastCalledWith("core", "otlpreceiver", version);
      expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute(
        "href",
        `https://github.com/open-telemetry/opentelemetry-collector/tree/${ref}/receiver/otlpreceiver`
      );
      expect(screen.getByRole("link", { name: /kafkareceiver/ })).toHaveAttribute(
        "href",
        `/collector/components/contrib/kafkareceiver${suffix}`
      );
      expect(screen.getByRole("link", { name: "Components" })).toHaveAttribute(
        "href",
        `/collector/components${suffix}`
      );
    }
  );

  it("follows timeline links and resets the diff defaults to the viewed release", async () => {
    const user = userEvent.setup();
    mockHooks();
    renderAtRoute("/collector/components/core/otlpreceiver#attributes");
    await user.click(screen.getByRole("link", { name: "0.149.0" }));
    expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector/tree/v0.149.0/receiver/otlpreceiver"
    );
    expect(screen.getByLabelText("To")).toHaveValue("0.149.0");
    expect(screen.getByRole("link", { name: /kafkareceiver/ })).toHaveAttribute(
      "href",
      "/collector/components/contrib/kafkareceiver?version=0.149.0"
    );
    expect(screen.getByRole("link", { name: "Components" })).toHaveAttribute(
      "href",
      "/collector/components?version=0.149.0"
    );
    expect(screen.getByRole("tab", { name: "Configuration" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });
});
