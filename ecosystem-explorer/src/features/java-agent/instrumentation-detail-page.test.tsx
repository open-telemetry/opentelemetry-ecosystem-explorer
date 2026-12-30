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
import { InstrumentationDetailPage } from "./instrumentation-detail-page";
import type { InstrumentationData } from "@/types/javaagent";

vi.mock("@/hooks/use-javaagent-data", () => ({
  useVersions: vi.fn(),
  useInstrumentation: vi.fn(),
}));

vi.mock("@/components/ui/back-button", () => ({
  BackButton: () => <button>Back</button>,
}));

vi.mock("./components/telemetry-comparison/telemetry-comparison-section", () => ({
  TelemetryComparisonSection: vi.fn(() => <div data-testid="telemetry-comparison-mock" />),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: vi.fn(),
  };
});

import { useVersions, useInstrumentation } from "@/hooks/use-javaagent-data";
import { TelemetryComparisonSection } from "./components/telemetry-comparison/telemetry-comparison-section";

const mockVersionsData = {
  versions: [
    { version: "2.0.0", is_latest: true },
    { version: "1.9.0", is_latest: false },
  ],
};

const mockInstrumentation: InstrumentationData = {
  name: "jdbc",
  display_name: "JDBC",
  description: "Instrumentation for JDBC database connections",
  scope: { name: "jdbc" },
  library_link: "https://example.com/jdbc",
  source_path: "https://github.com/example/jdbc",
  has_javaagent: true,
  javaagent_target_versions: ["1.0.0", "2.0.0"],
  has_standalone_library: true,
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
        <Route path="/java-agent/instrumentation/:param" element={<InstrumentationDetailPage />} />
      </Routes>
      <LocationDisplay />
    </MemoryRouter>
  );
}

describe("InstrumentationDetailPage", () => {
  const mockNavigate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useNavigate).mockReturnValue(mockNavigate);
    vi.mocked(useVersions).mockReturnValue({
      data: mockVersionsData,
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

  it("shows error message when instrumentation fails to load", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: new Error("Failed to fetch instrumentation data"),
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    expect(screen.getByText("Error loading instrumentation")).toBeInTheDocument();
    expect(screen.getByText("Failed to fetch instrumentation data")).toBeInTheDocument();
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

  it("renders instrumentation details successfully", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const header = screen.getByRole("banner");

    expect(screen.getByRole("heading", { name: "JDBC", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Instrumentation for JDBC database connections")).toBeInTheDocument();

    const scopeNameCode = within(header).getByText("jdbc");
    expect(scopeNameCode.tagName).toBe("CODE");

    expect(within(header).getByText("Enabled by Default")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Details/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Telemetry/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Configuration/i })).toBeInTheDocument();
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

  it("renders version selector with available versions", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const select = screen.getByRole("combobox", { name: /version/i });
    expect(select).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /2\.0\.0/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /1\.9\.0/ })).toBeInTheDocument();
  });

  it("navigates to new version when version selector changes", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    const select = screen.getByRole("combobox", { name: /version/i });
    fireEvent.change(select, { target: { value: "1.9.0" } });

    expect(mockNavigate).toHaveBeenCalledWith("/java-agent/instrumentation/jdbc?version=1.9.0");
  });

  it("shows loading spinner on latest URL after versions load, never shows error card", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=latest");

    expect(screen.getByText("Loading instrumentation...")).toBeInTheDocument();
    expect(screen.queryByText("Instrumentation not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Error loading instrumentation")).not.toBeInTheDocument();
  });

  it("does not fetch instrumentation when version is 'latest'", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=latest");

    expect(useInstrumentation).toHaveBeenCalledWith("", "");
  });

  it("redirects from 'latest' to resolved version", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: null,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc?version=latest");

    expect(mockNavigate).toHaveBeenCalledWith("/java-agent/instrumentation/jdbc", {
      replace: true,
    });
  });

  it("renders semantic conventions as linked badges for known values", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentationWithSemconv,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    expect(screen.getByRole("heading", { name: "Semantic Conventions" })).toBeInTheDocument();

    const httpLink = screen.getByRole("link", { name: "HTTP Client Spans" });
    expect(httpLink).toBeInTheDocument();
    expect(httpLink).toHaveAttribute(
      "href",
      "https://opentelemetry.io/docs/specs/semconv/http/http-spans/#http-client-span"
    );
    expect(httpLink).toHaveAttribute("target", "_blank");

    const dbLink = screen.getByRole("link", { name: "Database Client Spans" });
    expect(dbLink).toBeInTheDocument();
    expect(dbLink).toHaveAttribute(
      "href",
      "https://opentelemetry.io/docs/specs/semconv/database/database-spans/"
    );
  });

  it("renders unknown semantic conventions as plain text", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentationWithSemconv,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/jdbc");

    expect(screen.getByText("UNKNOWN_CONVENTION")).toBeInTheDocument();
  });

  it("does not render semantic conventions section when none are present", () => {
    vi.mocked(useInstrumentation).mockReturnValue({
      data: mockInstrumentation,
      loading: false,
      error: null,
    });

    renderWithRouter("/java-agent/instrumentation/2.0.0/jdbc");

    expect(screen.queryByRole("heading", { name: "Semantic Conventions" })).not.toBeInTheDocument();
  });

  it("passes correct instrumentationName to TelemetryComparisonSection from route parameter", async () => {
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
    const telemetryTab = screen.getByRole("tab", { name: /Telemetry/i });
    await user.click(telemetryTab);

    const comparisonButton = await screen.findByRole("button", { name: /Comparison/i });
    await user.click(comparisonButton);

    expect(TelemetryComparisonSection).toHaveBeenCalledWith(
      expect.objectContaining({
        instrumentationName: "my-test-identifier",
      }),
      undefined
    );
  });
  describe("tab URL state", () => {
    beforeEach(() => {
      vi.mocked(useInstrumentation).mockReturnValue({
        data: mockInstrumentation,
        loading: false,
        error: null,
      });
    });

    it("restores the selected tab from the URL", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=telemetry");

      expect(screen.getByRole("tab", { name: /Telemetry/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
      expect(screen.getByRole("tab", { name: /Details/i })).toHaveAttribute(
        "aria-selected",
        "false"
      );
    });

    it("falls back to Details when the tab param is invalid", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=bogus");

      expect(screen.getByRole("tab", { name: /Details/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });

    it("falls back to Details, without rewriting the URL, when the standalone library tab is unavailable", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=standalone-library");

      expect(screen.getByRole("tab", { name: /Details/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?tab=standalone-library"
      );
    });

    it("writes the tab to the URL, keeps other params, and omits the default tab", async () => {
      const user = userEvent.setup();
      renderWithRouter("/java-agent/instrumentation/jdbc?version=1.9.0");

      await user.click(screen.getByRole("tab", { name: /Telemetry/i }));
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?version=1.9.0&tab=telemetry"
      );

      await user.click(screen.getByRole("tab", { name: /Details/i }));
      expect(screen.getByTestId("location").textContent).toBe(
        "/java-agent/instrumentation/jdbc?version=1.9.0"
      );
    });

    it("keeps the tab when the version changes", () => {
      renderWithRouter("/java-agent/instrumentation/jdbc?tab=telemetry");

      const select = screen.getByRole("combobox", { name: /version/i });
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
  });
});
