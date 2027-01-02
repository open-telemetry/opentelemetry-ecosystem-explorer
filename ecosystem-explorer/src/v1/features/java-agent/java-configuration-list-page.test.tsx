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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { JavaConfigurationListPageV1 } from "./java-configuration-list-page";

const loadGlobalConfigurationsMock = vi.fn();

vi.mock("@/lib/api/javaagent-data", () => ({
  loadGlobalConfigurations: (...args: unknown[]) => loadGlobalConfigurationsMock(...args),
}));

const MOCK_CONFIGS = [
  {
    name: "otel.instrumentation.http.client.capture-request-headers",
    declarative_name: "instrumentation/development.java.http.client.capture_request_headers",
    description: "Comma-separated list of HTTP request headers to capture as span attributes.",
    type: "list",
    default: "",
    examples: ["content-type,user-agent"],
    instrumentations: ["apache-httpclient-4.0", "okhttp-3.0"],
  },
  {
    name: "otel.instrumentation.jdbc.statement-sanitizer.enabled",
    declarative_name: "instrumentation.java.jdbc.statement_sanitizer.enabled",
    description: "Enables the DB statement sanitizer for SQL queries.",
    type: "boolean",
    default: true,
    instrumentations: ["jdbc"],
  },
  {
    name: "otel.javaagent.experimental.field-injection.enabled",
    description: "Fallback property without declarative name.",
    type: "boolean",
    default: false,
  },
];

function LocationSpy() {
  const loc = useLocation();
  return <output data-testid="location-search">{loc.search}</output>;
}

function renderPage(initialEntry = "/java-agent/configuration") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <JavaConfigurationListPageV1 />
      <LocationSpy />
    </MemoryRouter>
  );
}

describe("JavaConfigurationListPageV1", () => {
  beforeEach(() => {
    loadGlobalConfigurationsMock.mockReset();
    loadGlobalConfigurationsMock.mockResolvedValue(MOCK_CONFIGS);
  });

  it("renders V1 breadcrumbs, heading, result count, and YAML snippets by default", async () => {
    const { container } = renderPage();

    expect(screen.getByRole("link", { name: "Explorer" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Java Agent" })).toHaveAttribute("href", "/java-agent");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Java Agent Configuration");

    await waitFor(() => {
      expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();
    });

    // Declarative mode renders syntax-highlighted YAML tokens for configs with declarative_name.
    expect(container.querySelectorAll("span.y-key").length).toBeGreaterThan(0);
    expect(container.querySelectorAll("span.y-punct").length).toBeGreaterThan(0);

    // Config without declarative_name falls back to system property name.
    expect(
      screen.getByText("otel.javaagent.experimental.field-injection.enabled")
    ).toBeInTheDocument();
  });

  it("supports legacy ?format=system-property URL param and format toggle", async () => {
    renderPage("/java-agent/configuration?format=system-property");

    await waitFor(() => {
      expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();
    });

    const sysPropBtn = screen.getByRole("button", { name: "System Properties" });
    const declBtn = screen.getByRole("button", { name: "Declarative Configuration" });
    expect(sysPropBtn).toHaveAttribute("aria-pressed", "true");
    expect(declBtn).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText("otel.instrumentation.http.client.capture-request-headers")
    ).toBeInTheDocument();

    // Switching back to declarative removes ?format from the URL.
    fireEvent.click(declBtn);
    expect(declBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("location-search")).toHaveTextContent("");

    // Switching to system-property writes ?format=system-property.
    fireEvent.click(sysPropBtn);
    expect(screen.getByTestId("location-search")).toHaveTextContent("?format=system-property");
  });

  it("falls back to declarative mode for unrecognized ?format values", async () => {
    renderPage("/java-agent/configuration?format=unknown");

    await waitFor(() => {
      expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Declarative Configuration" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("filters by legacy ?search= URL param across name, declarative_name, description, and instrumentations", async () => {
    renderPage("/java-agent/configuration?search=okhttp-3.0");

    await waitFor(() => {
      expect(screen.getByText("Found 1 configuration")).toBeInTheDocument();
    });
    expect(screen.getByText("2 Instrumentations using this configuration")).toBeInTheDocument();
    expect(screen.getByText("(empty)")).toBeInTheDocument();
    expect(screen.getByText("content-type,user-agent")).toBeInTheDocument();
  });

  it("filters by type and stability facets and clears all filters", async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();
    });

    const listCheckbox = screen.getByRole("checkbox", { name: /list/i });
    fireEvent.click(listCheckbox);
    expect(screen.getByText("Found 1 configuration")).toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("?type=list");

    const clearAll = screen.getByRole("button", { name: "Clear all" });
    fireEvent.click(clearAll);
    expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("");
  });

  it("cancels a pending debounced search when Clear all is clicked", async () => {
    renderPage("/java-agent/configuration?type=list");

    await waitFor(() => {
      expect(screen.getByText("Found 1 configuration")).toBeInTheDocument();
    });

    const searchInput = screen.getByRole("searchbox", { name: "Search configurations" });
    fireEvent.change(searchInput, { target: { value: "jdbc" } });
    expect(searchInput).toHaveValue("jdbc");

    // Click Clear all before the 250ms SearchFacet debounce fires.
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));

    expect(screen.getByRole("searchbox", { name: "Search configurations" })).toHaveValue("");
    expect(screen.getByTestId("location-search")).toHaveTextContent("");
    expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();

    // Wait past the debounce window to confirm the cleared query does not come back.
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(screen.getByRole("searchbox", { name: "Search configurations" })).toHaveValue("");
    expect(screen.getByTestId("location-search")).toHaveTextContent("");
    expect(screen.getByText("Found 3 configurations")).toBeInTheDocument();
  });

  it.each([
    ["", /^Open filters$/, /^Filters$/],
    ["?search=jdbc&type=boolean", /^Open filters\b.*\b2 active\b/, /^Filters 2$/],
  ])("labels the filter button for %j", async (search, name, text) => {
    renderPage(`/java-agent/configuration${search}`);

    expect(screen.getByRole("button", { name })).toHaveTextContent(text);
    await screen.findByText(/^Found \d+ configurations?$/);
  });

  it("renders empty state when no configurations match", async () => {
    renderPage("/java-agent/configuration?search=definitely-not-a-config");

    await waitFor(() => {
      expect(screen.getByText("No configurations found matching your search.")).toBeInTheDocument();
    });
  });

  it("renders an alert when loading configurations fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    loadGlobalConfigurationsMock.mockRejectedValueOnce(new Error("network failure"));

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
    expect(
      screen.getByText("Configuration data could not be loaded. Please try again later.")
    ).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it("renders Markdown links in descriptions as links, keeping inline code", async () => {
    loadGlobalConfigurationsMock.mockResolvedValue([
      {
        name: "otel.instrumentation.jdbc.experimental.sqlcommenter.enabled",
        description:
          "See [sqlcommenter](https://google.github.io/sqlcommenter/) for more info. Set `true` to enable.",
        type: "boolean",
        default: false,
        instrumentations: ["jdbc"],
      },
    ]);
    const { container } = renderPage();

    const link = await screen.findByRole("link", { name: "sqlcommenter" });
    expect(link).toHaveAttribute("href", "https://google.github.io/sqlcommenter/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(container.textContent).not.toContain("[sqlcommenter]");
    expect(screen.getByText("true").tagName).toBe("CODE");
  });
});
