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
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { InstrumentationHandler } from "@/features/java-agent/instrumentation-handler";
import { JavaInstrumentationDetailPageV1 } from "./java-instrumentation-detail-page";
import type { InstrumentationData, InstrumentationListEntry } from "@/types/javaagent";

vi.mock("@/hooks/use-javaagent-data", () => ({
  useVersions: vi.fn(),
  useInstrumentation: vi.fn(),
  useInstrumentations: vi.fn(),
  useInstrumentationVersions: vi.fn(),
}));

vi.mock(
  "@/features/java-agent/components/telemetry-comparison/telemetry-comparison-section",
  () => ({
    TelemetryComparisonSection: vi.fn(() => <div data-testid="telemetry-comparison-mock" />),
  })
);

vi.mock("@/features/java-agent/components/standalone-library-tab", () => ({
  StandaloneLibraryTab: vi.fn(({ name }: { name: string }) => (
    <div data-testid="standalone-library-mock">{name}</div>
  )),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: vi.fn(),
  };
});

import {
  useVersions,
  useInstrumentation,
  useInstrumentations,
  useInstrumentationVersions,
} from "@/hooks/use-javaagent-data";
import { TelemetryComparisonSection } from "@/features/java-agent/components/telemetry-comparison/telemetry-comparison-section";

const mockVersionsData = {
  versions: [
    { version: "2.0.0", is_latest: true },
    { version: "1.9.0", is_latest: false },
  ],
};

const mockSiblings: InstrumentationListEntry[] = [
  {
    name: "jdbc",
    display_name: "JDBC",
    scope: { name: "jdbc" },
    has_spans: true,
    has_metrics: false,
    _is_custom: false,
  },
  {
    name: "spring-webmvc-6.0",
    display_name: "Spring WebMVC 6.0",
    scope: { name: "spring-webmvc-6.0" },
    has_spans: true,
    has_metrics: true,
    _is_custom: false,
  },
];

const mockInstrumentation: InstrumentationData = {
  name: "jdbc",
  display_name: "JDBC",
  description: "Instrumentation for JDBC database connections",
  scope: { name: "io.opentelemetry.jdbc", schema_url: "https://opentelemetry.io/schemas/1.24.0" },
  library_link: "https://example.com/jdbc",
  source_path: "instrumentation/jdbc",
  has_javaagent: true,
  minimum_java_version: 8,
  javaagent_target_versions: ["1.0.0", "2.0.0"],
  has_standalone_library: true,
  features: ["CONTEXT_PROPAGATION"],
};

const mockInstrumentationWithSemconv: InstrumentationData = {
  ...mockInstrumentation,
  semantic_conventions: ["HTTP_CLIENT_SPANS", "DATABASE_CLIENT_SPANS", "UNKNOWN_CONVENTION"],
};

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderWithRouter(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="/java-agent/instrumentation/:param"
          element={
            <InstrumentationHandler>
              <JavaInstrumentationDetailPageV1 />
            </InstrumentationHandler>
          }
        />
        <Route path="/java-agent/instrumentation" element={<div data-testid="list-redirect" />} />
      </Routes>
      <LocationDisplay />
    </MemoryRouter>
  );
}

describe("JavaInstrumentationDetailPageV1", () => {
  const mockNavigate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useNavigate).mockReturnValue(mockNavigate);
    vi.mocked(useVersions).mockReturnValue({
      data: mockVersionsData,
      loading: false,
      error: null,
    });
    vi.mocked(useInstrumentations).mockReturnValue({
      data: mockSiblings,
      loading: false,
      error: null,
    });
    vi.mocked(useInstrumentationVersions).mockReturnValue({
      data: ["2.0.0", "1.9.0"],
      loading: false,
      error: null,
    });
  });

  it("shows loading state while fetching data", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: true,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    expect(screen.getByText("Loading instrumentation...")).toBeInTheDocument();
  });

  it("shows error state when versions fail to load", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const versionsErr = new Error("Network failure");
    vi.mocked(useVersions).mockReturnValue({
      data: null,
      loading: false,
      error: versionsErr,
    });
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const alert = screen.getByRole("alert");
    expect(
      screen.getByRole("heading", { name: "Error loading versions", level: 1 })
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent("Please try refreshing the page.");
    expect(alert).not.toHaveTextContent("Network failure");
    expect(consoleError).toHaveBeenCalledWith("Failed to load Java agent versions:", versionsErr);
  });

  it("shows accessible version-not-found state with link to latest", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=9.9.9");

    expect(
      screen.getByRole("heading", { name: "Version not found", level: 1 })
    ).toBeInTheDocument();
    expect(screen.getByText("Version 9.9.9 does not exist in the registry.")).toBeInTheDocument();
    const link = screen.getByRole("link", {
      name: "View jdbc under the latest version (2.0.0)",
    });
    expect(link).toHaveAttribute("href", "/java-agent/instrumentation/jdbc?version=2.0.0");
  });

  it("shows error message when instrumentation fails to load", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadErr = new Error("Failed to fetch instrumentation data");
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: loadErr,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const alert = screen.getByRole("alert");
    expect(
      screen.getByRole("heading", { name: "Error loading instrumentation", level: 1 })
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent("Please try refreshing the page.");
    expect(alert).not.toHaveTextContent("Failed to fetch instrumentation data");
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to load Java agent instrumentation:",
      loadErr
    );
  });

  it("shows error message when instrumentation is null without error", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    expect(screen.getByText("Error loading instrumentation")).toBeInTheDocument();
    expect(screen.getByText("Instrumentation not found")).toBeInTheDocument();
  });

  it("renders V1 breadcrumbs, sibling navigator, header, tabs, and version timeline", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    // SubNav breadcrumbs instead of BackButton
    const breadcrumb = screen.getByRole("navigation", { name: /breadcrumb/i });
    expect(within(breadcrumb).getByRole("link", { name: "Explorer" })).toHaveAttribute("href", "/");
    expect(within(breadcrumb).getByRole("link", { name: "Java Agent" })).toHaveAttribute(
      "href",
      "/java-agent"
    );
    expect(within(breadcrumb).getByRole("link", { name: "Instrumentations" })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation"
    );

    // Header
    const header = screen.getByRole("banner");
    expect(screen.getByRole("heading", { name: "JDBC", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Instrumentation for JDBC database connections")).toBeInTheDocument();
    expect(within(header).getByText("jdbc").tagName).toBe("CODE");
    expect(within(header).getByText("Enabled by Default")).toBeInTheDocument();

    // Sibling navigator
    expect(screen.getByRole("link", { name: /Spring WebMVC 6\.0/ })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation/spring-webmvc-6.0"
    );

    // Tabs & focusable tabpanel
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Telemetry" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Configuration" })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel")).toHaveAttribute("tabindex", "0");

    // Version timeline
    const timeline = screen.getByRole("region", { name: /version/i });
    expect(within(timeline).getByRole("link", { name: "2.0.0" })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation/jdbc"
    );
    expect(within(timeline).getByRole("link", { name: "1.9.0" })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation/jdbc?version=1.9.0"
    );
  });

  it("filters timeline and release selector to versions containing the instrumentation", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });
    vi.mocked(useInstrumentationVersions).mockReturnValue({
      data: ["1.9.0"],
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=1.9.0");

    const timeline = screen.getByRole("region", { name: /version/i });
    expect(within(timeline).getByRole("link", { name: "1.9.0" })).toBeInTheDocument();
    expect(within(timeline).queryByRole("link", { name: "2.0.0" })).not.toBeInTheDocument();

    const select = screen.getByRole("combobox", { name: /release/i });
    expect(within(select).getByRole("option", { name: "1.9.0" })).toBeInTheDocument();
    expect(within(select).queryByRole("option", { name: /2\.0\.0/ })).not.toBeInTheDocument();
  });

  it("falls back to the current version in the timeline while availability is loading", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });
    vi.mocked(useInstrumentationVersions).mockReturnValue({
      data: null,
      loading: true,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=1.9.0");

    const timeline = screen.getByRole("region", { name: /version/i });
    expect(within(timeline).getByRole("link", { name: "1.9.0" })).toBeInTheDocument();
    expect(within(timeline).queryByRole("link", { name: "2.0.0" })).not.toBeInTheDocument();
    expect(screen.queryByText("Could not load other releases.")).not.toBeInTheDocument();
  });

  it("shows a localized note and keeps the current release when other releases fail to load", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });
    vi.mocked(useInstrumentationVersions).mockReturnValue({
      data: null,
      loading: false,
      error: new Error("503 Service Unavailable"),
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=1.9.0");

    const timeline = screen.getByRole("region", { name: /version/i });
    expect(within(timeline).getByRole("link", { name: "1.9.0" })).toBeInTheDocument();
    expect(within(timeline).queryByRole("link", { name: "2.0.0" })).not.toBeInTheDocument();

    const note = screen.getByRole("status");
    expect(note).toHaveTextContent("Could not load other releases.");

    const select = screen.getByRole("combobox", { name: /release/i });
    expect(select).toHaveAttribute("aria-describedby", note.id);
    expect(within(select).getByRole("option", { name: "1.9.0" })).toBeInTheDocument();
  });

  it("renders tooltip triggers as labeled native buttons", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    for (const name of [
      "More information about Target Versions",
      "More information about Instrumentation Scope",
    ]) {
      const trigger = screen.getByRole("button", { name });
      expect(trigger.tagName).toBe("BUTTON");
      expect(trigger).toHaveAttribute("type", "button");
      expect(trigger).toHaveProperty("tabIndex", 0);
    }
  });

  it("navigates to new version when release selector changes", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const select = screen.getByRole("combobox", { name: /release/i });
    fireEvent.change(select, { target: { value: "1.9.0" } });

    expect(mockNavigate).toHaveBeenCalledWith("/java-agent/instrumentation/jdbc?version=1.9.0");
  });

  it("redirects from 'latest' to resolved version without fetching 'latest'", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=latest");

    expect(useInstrumentation).toHaveBeenCalledWith("", "");
    expect(screen.getByText("Loading instrumentation...")).toBeInTheDocument();
    expect(mockNavigate).toHaveBeenCalledWith("/java-agent/instrumentation/jdbc", {
      replace: true,
    });
  });

  it("redirects version-like :param through InstrumentationHandler", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/2.0.0");

    expect(screen.getByTestId("list-redirect")).toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toBe(
      "/java-agent/instrumentation?version=2.0.0"
    );
  });

  it("renders semantic conventions as links for known values and plain tags for unknown values", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentationWithSemconv,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const httpLink = screen.getByRole("link", { name: "HTTP Client Spans" });
    expect(httpLink).toHaveAttribute(
      "href",
      "https://opentelemetry.io/docs/specs/semconv/http/http-spans/#http-client-span"
    );
    expect(httpLink).toHaveAttribute("target", "_blank");
    expect(screen.getByText("UNKNOWN_CONVENTION")).toBeInTheDocument();
  });

  it("passes instrumentationName to TelemetryComparisonSection", async () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: {
        ...mockInstrumentation,
        telemetry: [{ when: "always", metrics: [] }],
      },
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/my-test-identifier");

    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Telemetry" }));
    await user.click(await screen.findByRole("button", { name: /Comparison/i }));

    expect(TelemetryComparisonSection).toHaveBeenCalledWith(
      expect.objectContaining({
        instrumentationName: "my-test-identifier",
      }),
      undefined
    );
  });

  describe("tab URL state and keyboard navigation", () => {
    beforeEach(() => {
      vi.mocked(useInstrumentation).mockReturnValue({
        data: mockInstrumentation,
        loading: false,
        error: null,
      });
    });

    it("restores the selected tab from ?tab=", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=telemetry");

      expect(screen.getByRole("tab", { name: "Telemetry" })).toHaveAttribute(
        "aria-selected",
        "true"
      );
      expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute(
        "aria-selected",
        "false"
      );
    });

    it("falls back to Details when ?tab= is invalid", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=bogus");

      expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    });

    it("falls back to Details without rewriting the URL when standalone-library tab is unavailable", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=standalone-library");

      expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?tab=standalone-library"
      );
    });

    it("renders Standalone Library tab when markdown_hash is present", async () => {
      vi.mocked(useInstrumentation).mockReturnValue({
        data: { ...mockInstrumentation, markdown_hash: "abc123" },
        loading: false,
        error: null,
      });

      const user = userEvent.setup();
      renderWithRouter("/java-agent/instrumentation/jdbc");

      await user.click(screen.getByRole("tab", { name: "Standalone Library" }));
      expect(screen.getByTestId("standalone-library-mock")).toHaveTextContent("jdbc");
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?tab=standalone-library"
      );
    });

    it("writes the tab to the URL, keeps other params, and omits the default tab", async () => {
      const user = userEvent.setup();
      renderWithRouter("/java-agent/instrumentation/jdbc?version=1.9.0");

      await user.click(screen.getByRole("tab", { name: "Telemetry" }));
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?version=1.9.0&tab=telemetry"
      );

      await user.click(screen.getByRole("tab", { name: "Details" }));
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?version=1.9.0"
      );
    });

    it("supports keyboard navigation across tabs with Arrow keys, Home, and End", async () => {
      const user = userEvent.setup();
      renderWithRouter("/java-agent/instrumentation/jdbc");

      const detailsTab = screen.getByRole("tab", { name: "Details" });
      detailsTab.focus();

      await user.keyboard("{ArrowRight}");
      expect(screen.getByRole("tab", { name: "Telemetry" })).toHaveAttribute(
        "aria-selected",
        "true"
      );

      await user.keyboard("{End}");
      expect(screen.getByRole("tab", { name: "Configuration" })).toHaveAttribute(
        "aria-selected",
        "true"
      );

      await user.keyboard("{Home}");
      expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    });

    it("keeps the tab when the version changes and when redirecting from 'latest'", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=telemetry");

      const select = screen.getByRole("combobox", { name: /release/i });
      fireEvent.change(select, { target: { value: "1.9.0" } });
      expect(mockNavigate).toHaveBeenCalledWith(
        "/java-agent/instrumentation/jdbc?version=1.9.0&tab=telemetry"
      );

      fireEvent.change(select, { target: { value: "2.0.0" } });
      expect(mockNavigate).toHaveBeenCalledWith("/java-agent/instrumentation/jdbc?tab=telemetry");
    });

    it("keeps the tab when redirecting from 'latest' to the resolved version", () => {
      vi.mocked(useInstrumentation).mockReturnValue({ data: null, loading: false, error: null });

      renderWithRouter("/java-agent/instrumentation/jdbc?version=latest&tab=telemetry");

      expect(mockNavigate).toHaveBeenCalledWith("/java-agent/instrumentation/jdbc?tab=telemetry", {
        replace: true,
      });
    });

    it("scrolls to and focuses the tabpanel when selecting a section from On this page", async () => {
      const user = userEvent.setup();
      const scrollIntoViewMock = vi.fn();
      const origRaf = window.requestAnimationFrame;
      window.requestAnimationFrame = (cb) => {
        cb(0);
        return 0;
      };

      try {
        renderWithRouter("/java-agent/instrumentation/jdbc");
        const panel = screen.getByRole("tabpanel");
        panel.scrollIntoView = scrollIntoViewMock;

        const onPageNav = screen.getByRole("navigation", { name: /on this page/i });
        await user.click(within(onPageNav).getByRole("button", { name: "Telemetry" }));

        expect(screen.getByRole("tab", { name: "Telemetry" })).toHaveAttribute(
          "aria-selected",
          "true"
        );
        expect(scrollIntoViewMock).toHaveBeenCalledWith(
          expect.objectContaining({ block: "start" })
        );
        expect(panel).toHaveFocus();
      } finally {
        window.requestAnimationFrame = origRaf;
      }
    });
  });
});
