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
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "i18next";
import { type InitialEntry, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  useCollectorComponents,
  useCollectorDeprecations,
  useCollectorVersions,
} from "@/hooks/use-collector-data";
import type { DeprecatedIndexComponent, IndexComponent } from "@/types/collector";
import { CollectorListPageV1 } from "@/v1/features/list/list-page";
import collectorEs from "../../../../public/locales/es/collector.json";

vi.mock("@/hooks/use-collector-data", () => ({
  useCollectorComponents: vi.fn(),
  useCollectorDeprecations: vi.fn(),
  useCollectorVersions: vi.fn(),
}));

const mockComponents: IndexComponent[] = [
  {
    id: "core-otlpreceiver",
    name: "otlpreceiver",
    type: "receiver",
    distribution: "core",
    display_name: "OTLP Receiver",
    description: "Receives OTLP telemetry.",
    stability: "stable",
    signals: ["traces", "metrics", "logs"],
  },
  {
    id: "contrib-prometheusreceiver",
    name: "prometheusreceiver",
    type: "receiver",
    distribution: "contrib",
    display_name: "Prometheus Receiver",
    description: "Receives Prometheus metrics.",
    stability: "beta",
    signals: ["metrics", "profiles"],
  },
  {
    id: "core-batchprocessor",
    name: "batchprocessor",
    type: "processor",
    distribution: "core",
    display_name: "Batch Processor",
    description: "Batches telemetry.",
    stability: "alpha",
    signals: ["logs"],
  },
  {
    id: "core-countconnector",
    name: "countconnector",
    type: "connector",
    distribution: "core",
    display_name: "Count Connector",
    description: "Counts telemetry into metrics.",
    stability: "development",
    signals: ["traces_to_metrics", "logs_to_metrics"],
  },
];

const deprecatedComponent: DeprecatedIndexComponent = {
  id: "contrib-jmxreceiver",
  name: "jmxreceiver",
  type: "receiver",
  distribution: "contrib",
  display_name: "JMX Receiver",
  stability: "deprecated",
  signals: ["metrics"],
  component_hash: "abc123def456",
  last_version: "0.156.0",
  deprecated_in_version: "0.157.0",
};

function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <div data-testid="location">{`${location.pathname}${location.search}${location.hash}`}</div>
      <div data-testid="location-state">{JSON.stringify(location.state ?? null)}</div>
    </>
  );
}

function renderPage(initialEntry: InitialEntry = "/collector/components") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/collector/components"
          element={
            <>
              <CollectorListPageV1 />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("CollectorListPageV1", () => {
  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: {
        versions: [
          { version: "0.150.0", is_latest: true },
          { version: "0.149.0", is_latest: false },
        ],
      },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponents).mockReturnValue({
      data: mockComponents,
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorDeprecations).mockReturnValue({
      data: { ecosystem: "collector", components: [] },
      loading: false,
      error: null,
    });
  });

  it("replaces the previous page's title", () => {
    document.title = "OpenTelemetry Collector";

    renderPage();

    expect(document.title).toBe("Collector Components — OpenTelemetry Ecosystem Explorer");
  });

  it("renders all rows with no filters applied", () => {
    renderPage();

    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.getByText("Prometheus Receiver")).toBeInTheDocument();
    expect(screen.getByText("Batch Processor")).toBeInTheDocument();
    expect(screen.getByText("Count Connector")).toBeInTheDocument();
    expect(screen.getByText("Showing 4 of 4 (4 total)")).toBeInTheDocument();
  });

  it.each(["compact", "cards", "table"])(
    "preserves the selected release in %s row links",
    (density) => {
      renderPage(`/collector/components?version=0.149.0&density=${density}`);
      expect(useCollectorComponents).toHaveBeenCalledWith("0.149.0");
      expect(screen.getByRole("link", { name: /OTLP Receiver/ })).toHaveAttribute(
        "href",
        "/collector/components/core/otlpreceiver?version=0.149.0"
      );
    }
  );

  it.each(["compact", "cards"])("shows Markdown links in %s descriptions as text", (density) => {
    vi.mocked(useCollectorComponents).mockReturnValue({
      data: [
        {
          ...mockComponents[0],
          description: "Uses [Apache Arrow](https://example.com/arrow) over gRPC.",
        },
      ],
      loading: false,
      error: null,
    });

    renderPage(`/collector/components?density=${density}`);

    expect(screen.getByText("Uses Apache Arrow over gRPC.")).toBeInTheDocument();
  });

  it.each(["compact", "cards"])(
    "renders backticks in %s descriptions as inline code",
    (density) => {
      vi.mocked(useCollectorComponents).mockReturnValue({
        data: [
          {
            ...mockComponents[0],
            description: "Fetches stats using the `server-status?auto` endpoint.",
          },
        ],
        loading: false,
        error: null,
      });

      renderPage(`/collector/components?density=${density}`);

      expect(screen.getByText("server-status?auto", { selector: "code" })).toBeInTheDocument();
      expect(screen.queryByText(/`/)).not.toBeInTheDocument();
    }
  );

  it("filters the distribution facet by membership, not source repository", () => {
    vi.mocked(useCollectorComponents).mockReturnValue({
      data: [
        { ...mockComponents[0], distributions: ["core", "contrib", "otlp"] },
        { ...mockComponents[1], distributions: ["contrib", "ebpf-profiler"] },
        // Authoritative empty list: ships nowhere, so it must not fall back to its repository.
        { ...mockComponents[2], distributions: [] },
        // No membership recorded: falls back to the source repository.
        mockComponents[3],
      ],
      loading: false,
      error: null,
    });

    renderPage("/collector/components?distribution=otlp");
    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.queryByText("Prometheus Receiver")).not.toBeInTheDocument();
    expect(screen.queryByText("Batch Processor")).not.toBeInTheDocument();
    expect(screen.queryByText("Count Connector")).not.toBeInTheDocument();
    cleanup();

    renderPage("/collector/components?distribution=core");
    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.getByText("Count Connector")).toBeInTheDocument();
    expect(screen.queryByText("Batch Processor")).not.toBeInTheDocument();
  });

  it("filters by type via the URL", () => {
    renderPage("/collector/components?type=receiver");

    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.getByText("Prometheus Receiver")).toBeInTheDocument();
    expect(screen.queryByText("Batch Processor")).not.toBeInTheDocument();
    expect(screen.queryByText("Count Connector")).not.toBeInTheDocument();
  });

  it("accepts legacy ?search= URLs and rewrites them to ?q=", () => {
    renderPage("/collector/components?search=otlp");

    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.queryByText("Prometheus Receiver")).not.toBeInTheDocument();
    expect(screen.queryByText("Batch Processor")).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("otlp");
    expect(screen.getByTestId("location").textContent).toBe("/collector/components?q=otlp");
  });

  it("prefers q over legacy search and strips search from the URL", () => {
    renderPage("/collector/components?q=prometheus&search=otlp");

    expect(screen.getByText("Prometheus Receiver")).toBeInTheDocument();
    expect(screen.queryByText("OTLP Receiver")).not.toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toBe("/collector/components?q=prometheus");
  });

  it("strips blank legacy ?search= from the URL", () => {
    renderPage("/collector/components?search=%20%20");

    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.getByText("Prometheus Receiver")).toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toBe("/collector/components");
  });

  it("preserves hash and router state when rewriting legacy ?search=", () => {
    renderPage({
      pathname: "/collector/components",
      search: "?search=otlp",
      hash: "#results",
      state: { from: "redirect" },
    });

    expect(screen.getByTestId("location").textContent).toBe("/collector/components?q=otlp#results");
    expect(screen.getByTestId("location-state").textContent).toBe(
      JSON.stringify({ from: "redirect" })
    );
  });

  it.each([
    ["?search=otlp&ref=docs", "?ref=docs&q=otlp&density=table"],
    ["?q=otlp&ref=docs", "?q=otlp&ref=docs&density=table"],
    ["?search=otlp&density=cards", "?density=cards&q=otlp"],
  ])("applies the saved view to %s without dropping the rest of the URL", (search, expected) => {
    window.localStorage.setItem("explorer:listDensity", "table");
    renderPage({
      pathname: "/collector/components",
      search,
      hash: "#results",
      state: { from: "redirect" },
    });

    expect(screen.getByTestId("location").textContent).toBe(
      `/collector/components${expected}#results`
    );
    expect(screen.getByTestId("location-state").textContent).toBe(
      JSON.stringify({ from: "redirect" })
    );
    expect(screen.queryByText("Prometheus Receiver")).not.toBeInTheDocument();
  });

  it.each([
    ["+0.149.0+", "0.149.0", "?version=0.149.0", "0.149.0"],
    ["+%09+", "", "", ""],
    ["v0.149.0", "0.149.0", "?version=0.149.0", "0.149.0"],
    ["+v0.149.0+", "0.149.0", "?version=0.149.0", "0.149.0"],
  ])(
    "uses the same normalized version for the facet, data and links: %s",
    async (query, dataVersion, suffix, facetVersion) => {
      const user = userEvent.setup();
      renderPage(`/collector/components?version=${query}`);
      expect(useCollectorComponents).toHaveBeenLastCalledWith(dataVersion);
      expect(screen.getByRole("combobox", { name: "Version" })).toHaveValue(facetVersion);
      expect(screen.getByTestId("location")).toHaveTextContent(
        `/collector/components?version=${query}`
      );
      if (facetVersion) {
        expect(
          screen.getByRole("button", { name: `Remove filter Version: ${facetVersion}` })
        ).toBeInTheDocument();
      } else {
        expect(screen.queryByRole("button", { name: /Remove filter Version:/ })).toBeNull();
      }
      expect(screen.getByRole("link", { name: /OTLP Receiver/ })).toHaveAttribute(
        "href",
        `/collector/components/core/otlpreceiver${suffix}`
      );
      await user.click(screen.getByRole("button", { name: "Cards" }));
      expect(screen.getByTestId("location").textContent).toBe(
        `/collector/components${suffix ? `${suffix}&` : "?"}density=cards`
      );
      expect(useCollectorComponents).toHaveBeenLastCalledWith(dataVersion);
    }
  );

  it.each(["deprecated", "+deprecated+"])(
    "renders the %s catalog without changing the list layout",
    (version) => {
      vi.mocked(useCollectorDeprecations).mockReturnValue({
        data: { ecosystem: "collector", components: [deprecatedComponent] },
        loading: false,
        error: null,
      });

      renderPage(`/collector/components?version=${version}`);

      expect(screen.getByText("JMX Receiver")).toBeInTheDocument();
      expect(screen.getByText("Removed in 0.157.0")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /JMX Receiver/ })).toHaveAttribute(
        "href",
        "/collector/components/contrib/jmxreceiver?version=deprecated"
      );
      expect(useCollectorComponents).toHaveBeenCalledWith(null);
    }
  );

  it("only matches the four known Signal literals — profiles and connector compound tokens don't count (decision #10)", () => {
    renderPage("/collector/components?signal=metrics");

    // OTLP Receiver (traces/metrics/logs) and Prometheus Receiver (metrics/
    // profiles) both carry the literal "metrics" token — both match.
    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
    expect(screen.getByText("Prometheus Receiver")).toBeInTheDocument();
    // Count Connector's tokens are "traces_to_metrics"/"logs_to_metrics", not
    // the literal "metrics" — must NOT match even though it conceptually
    // touches the metrics signal.
    expect(screen.queryByText("Count Connector")).not.toBeInTheDocument();
    // Batch Processor only has "logs" — doesn't match "metrics" either way.
    expect(screen.queryByText("Batch Processor")).not.toBeInTheDocument();
  });

  it("shows the empty state when a filter matches nothing, and clears filters on request", async () => {
    const user = userEvent.setup();
    renderPage("/collector/components?type=exporter");

    expect(screen.getByText("No matching components")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all filters" }));

    expect(screen.getByTestId("location")).toHaveTextContent("/collector/components");
  });

  it("shows a loading state while versions or components are in flight", () => {
    vi.mocked(useCollectorComponents).mockReturnValue({ data: null, loading: true, error: null });
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent("Loading components…");
  });

  it("shows a translated error message without leaking the exception when the data layer fails", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadError = new Error("network down");
    vi.mocked(useCollectorComponents).mockReturnValue({
      data: null,
      loading: false,
      error: loadError,
    });
    renderPage();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load components");
    expect(alert).toHaveTextContent("Please try refreshing the page.");
    expect(alert).not.toHaveTextContent("network down");
    expect(screen.queryByText(/Showing \d/)).not.toBeInTheDocument();
    expect(consoleError).toHaveBeenCalledWith("Failed to load collector components:", loadError);
  });

  it("redirects an unknown version to latest, keeps filters, and shows a dismissible notice", async () => {
    const user = userEvent.setup();
    renderPage("/collector/components?version=9.9.9&type=receiver");

    expect(vi.mocked(useCollectorComponents)).not.toHaveBeenCalledWith("9.9.9");
    expect(screen.getByTestId("location").textContent).toBe(
      "/collector/components?type=receiver&redirectedFrom=9.9.9"
    );
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(
      'Version "9.9.9" was not found. Showing the latest version (0.150.0) instead.'
    );
    expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toBe("/collector/components?type=receiver");
  });

  it("preserves router state and hash when redirecting an unknown version", () => {
    renderPage({
      pathname: "/collector/components",
      search: "?search=otlp&version=9.9.9",
      hash: "#results",
      state: { from: "redirect" },
    });

    expect(screen.getByTestId("location").textContent).toBe(
      "/collector/components?q=otlp&redirectedFrom=9.9.9#results"
    );
    expect(screen.getByTestId("location-state").textContent).toBe(
      JSON.stringify({ from: "redirect" })
    );
  });

  it("keeps the unknown-version notice across filter changes until a version is picked", async () => {
    const user = userEvent.setup();
    renderPage("/collector/components?version=9.9.9");

    expect(screen.getByRole("status")).toHaveTextContent(
      'Version "9.9.9" was not found. Showing the latest version (0.150.0) instead.'
    );

    await user.click(screen.getByRole("checkbox", { name: /Receiver/ }));
    expect(screen.getByTestId("location").textContent).toBe(
      "/collector/components?type=receiver&redirectedFrom=9.9.9"
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      'Version "9.9.9" was not found. Showing the latest version (0.150.0) instead.'
    );

    await user.selectOptions(screen.getByRole("combobox", { name: "Version" }), "0.149.0");
    expect(screen.getByTestId("location").textContent).toBe(
      "/collector/components?type=receiver&version=0.149.0"
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("does not fetch an explicit version before the versions index loads", () => {
    vi.mocked(useCollectorVersions).mockReturnValue({ data: null, loading: true, error: null });
    renderPage("/collector/components?version=9.9.9");

    expect(vi.mocked(useCollectorComponents)).toHaveBeenCalledWith(null);
    expect(vi.mocked(useCollectorComponents)).not.toHaveBeenCalledWith("9.9.9");
  });

  it("keeps listed versions without redirecting", () => {
    renderPage("/collector/components?version=0.149.0");

    expect(vi.mocked(useCollectorComponents)).toHaveBeenCalledWith("0.149.0");
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/collector/components?version=0.149.0"
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("opens the facet drawer as a modal from the toggle and restores focus on close", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "matchMedia").mockImplementation((media) => ({
      matches: false,
      media,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    renderPage();

    const toggle = screen.getByRole("button", { name: "Open filters" });
    await user.click(toggle);

    expect(screen.getByRole("dialog", { name: "Filters" })).toHaveAttribute("aria-modal", "true");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it("switches density views and persists the choice to localStorage", async () => {
    const user = userEvent.setup();
    renderPage("/collector/components?density=table");

    expect(screen.getByRole("table")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cards" }));
    expect(screen.getByTestId("location")).toHaveTextContent("density=cards");
    expect(window.localStorage.getItem("explorer:listDensity")).toBe("cards");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  describe("in Spanish", () => {
    beforeEach(async () => {
      i18n.addResourceBundle("es", "collector", collectorEs, true, true);
      await i18n.changeLanguage("es");
    });

    afterEach(async () => {
      await i18n.changeLanguage("en");
    });

    it("renders the breadcrumbs, heading and result count", () => {
      renderPage("/collector/components?type=receiver");

      const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
      expect(
        within(breadcrumb)
          .getAllByRole("listitem")
          .map((crumb) => crumb.textContent)
      ).toEqual(["Explorador", "Collector", "Componentes"]);
      const heading = screen.getByRole("heading", { level: 1, name: "Componentes del Collector" });
      expect(within(heading).getByText("Collector")).toHaveClass("td-cover-block__title-accent");
      expect(screen.getByText("Mostrando 2 de 2 (4 en total)")).toBeInTheDocument();
    });

    it("renders the loading state", () => {
      vi.mocked(useCollectorComponents).mockReturnValue({ data: null, loading: true, error: null });
      renderPage();

      expect(screen.getAllByText("Cargando componentes…")).toHaveLength(2);
      expect(screen.queryByText("Loading components…")).not.toBeInTheDocument();
    });

    it("renders the translated error state without leaking the exception", () => {
      vi.mocked(useCollectorComponents).mockReturnValue({
        data: null,
        loading: false,
        error: new Error("network down"),
      });
      renderPage();

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("No se pudieron cargar los componentes");
      expect(alert).toHaveTextContent("Intenta recargar la página.");
      expect(alert).not.toHaveTextContent("network down");
    });

    it("renders the unknown version notice in Spanish", () => {
      renderPage("/collector/components?version=9.9.9");

      expect(screen.getByRole("status")).toHaveTextContent(
        'La versión "9.9.9" no fue encontrada. Mostrando la versión más reciente (0.150.0) en su lugar.'
      );
      expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
    });
  });
});
