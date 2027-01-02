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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { pythonIndex } from "@/test/python-fixtures";
import type { PythonIndex } from "@/types/python";
import { PythonListPageV1 } from "./python-list-page";

vi.mock("@/hooks/use-python-data", () => ({
  usePythonIndex: vi.fn(),
  usePythonPackage: vi.fn(),
}));

import { usePythonIndex } from "@/hooks/use-python-data";

const mockIndex = usePythonIndex as ReturnType<typeof vi.fn>;

function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="location">{location.pathname + location.search}</div>
      <button onClick={() => navigate(-1)}>Test back</button>
    </>
  );
}

function renderPage(initialPath = "/python/instrumentation", history: string[] = []) {
  return render(
    <MemoryRouter initialEntries={[...history, initialPath]}>
      <Routes>
        <Route path="/python/instrumentation" element={<PythonListPageV1 />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

/** Package names in display order, whichever density is showing. */
function names(): string[] {
  return Array.from(
    document.querySelectorAll(".td-row__name, .td-card__name, .td-table__name strong")
  ).map((el) => el.textContent ?? "");
}

function indexWith(count: number): PythonIndex {
  return {
    ecosystem: "python",
    packages: Array.from({ length: count }, (_, i) => ({
      name: `opentelemetry-instrumentation-pkg${String(i).padStart(3, "0")}`,
      description: "A package",
      supports_metrics: null,
      semantic_convention_status: null,
      version: "0.66b2",
      releases: [{ version: "0.66b2", hash: `hash${i}` }],
    })),
  };
}

beforeEach(() => {
  window.localStorage.clear();
  mockIndex.mockReturnValue({ data: pythonIndex, loading: false, error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PythonListPageV1", () => {
  it.each(["compact", "cards", "table"])(
    "blocks %s row clicks until the draft reaches the URL",
    (density) => {
      vi.useFakeTimers();
      try {
        renderPage(`/python/instrumentation?density=${density}`);
        const input = screen.getByRole("searchbox");
        const link = () => screen.getByRole("link", { name: /instrumentation-flask/ });
        fireEvent.change(input, { target: { value: "flask" } });
        act(() => {
          vi.advanceTimersByTime(249);
        });
        expect(fireEvent.click(link(), { ctrlKey: true })).toBe(false);
        expect(
          fireEvent(
            link(),
            new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 })
          )
        ).toBe(false);
        expect(link()).toHaveAttribute("tabindex", "-1");
        expect(fireEvent.click(link())).toBe(false);
        expect(screen.getByTestId("location")).not.toHaveTextContent("q=");
        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByTestId("location")).toHaveTextContent("q=flask");
        expect(link()).not.toHaveAttribute("tabindex");
        expect(link()).not.toHaveAttribute("aria-disabled", "true");
      } finally {
        vi.useRealTimers();
      }
    }
  );

  it("lists packages sorted by full name in the compact view, linking to their pages", () => {
    renderPage();

    expect(names()).toEqual([
      "opentelemetry-instrumentation-asyncpg",
      "opentelemetry-instrumentation-click",
      "opentelemetry-instrumentation-flask",
    ]);
    expect(screen.getByText("Showing 3 of 3 (3 total)")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /opentelemetry-instrumentation-flask/ })
    ).toHaveAttribute("href", "/python/instrumentation/opentelemetry-instrumentation-flask");
  });

  describe("with display names", () => {
    const DISPLAY_NAMES: Record<string, string> = {
      "opentelemetry-instrumentation-flask": "Flask",
      "opentelemetry-instrumentation-asyncpg": "Zebra",
    };

    beforeEach(() => {
      mockIndex.mockReturnValue({
        data: {
          ...pythonIndex,
          packages: pythonIndex.packages.map((pkg) => ({
            ...pkg,
            display_name: DISPLAY_NAMES[pkg.name],
          })),
        },
        loading: false,
        error: null,
      });
    });

    it.each(["compact", "cards", "table"])(
      "titles packages by display name in the %s view, sorted by it",
      (density) => {
        renderPage(`/python/instrumentation?density=${density}`);

        expect(names()).toEqual(["Flask", "opentelemetry-instrumentation-click", "Zebra"]);
      }
    );

    it.each(["compact", "cards", "table"])(
      "shows the package name beneath a different display name in the %s view",
      (density) => {
        const { container } = renderPage(`/python/instrumentation?density=${density}`);

        const slugs = Array.from(
          container.querySelectorAll(".td-row__slug, .td-card__slug, .td-table__slug")
        ).map((el) => el.textContent);
        expect(slugs).toEqual([
          "opentelemetry-instrumentation-flask",
          "opentelemetry-instrumentation-asyncpg",
        ]);
      }
    );

    it("links to the package-name URL and still finds the package by its name", async () => {
      const user = userEvent.setup();
      renderPage();

      expect(screen.getByRole("link", { name: /Flask/ })).toHaveAttribute(
        "href",
        "/python/instrumentation/opentelemetry-instrumentation-flask"
      );

      await user.type(screen.getByRole("searchbox"), "instrumentation-asyncpg");
      await waitFor(() => expect(names()).toEqual(["Zebra"]));
    });
  });

  it("renders a breadcrumb that does not link to a page that does not exist", () => {
    renderPage();

    const crumbs = screen.getByRole("navigation", { name: /breadcrumb/i });
    expect(within(crumbs).getByRole("link", { name: "Explorer" })).toHaveAttribute("href", "/");
    expect(within(crumbs).getByText("Python").closest("a")).toBeNull();
    expect(within(crumbs).getByText("Instrumentation")).toHaveAttribute("aria-current", "page");
  });

  it("shows unknown metrics as Not specified, not as No metrics", () => {
    renderPage();

    const click = screen.getByRole("link", { name: /instrumentation-click/ });
    expect(click.querySelector("[data-metrics]")).toHaveAttribute("data-metrics", "unknown");
    expect(click.querySelector("[data-metrics]")).toHaveTextContent("Not specified");
    expect(
      screen.getByRole("link", { name: /instrumentation-asyncpg/ }).querySelector("[data-metrics]")
    ).toHaveTextContent("No metrics");
  });

  it("gives every metrics pill a coloured modifier, with unknown neutral", () => {
    renderPage();

    const pill = (name: RegExp) =>
      screen.getByRole("link", { name }).querySelector("[data-metrics]");
    expect(pill(/instrumentation-flask/)).toHaveClass("td-pill--stable");
    expect(pill(/instrumentation-asyncpg/)).toHaveClass("td-pill--warning");
    expect(pill(/instrumentation-click/)).toHaveClass("td-pill--neutral");
  });

  it.each([
    ["cards", ".td-list--cards"],
    ["compact", ".td-list--compact"],
    ["table", ".td-table"],
  ])("renders the %s view from the URL with the same packages", (density, selector) => {
    const { container } = renderPage(`/python/instrumentation?density=${density}`);

    expect(container.querySelector(selector)).not.toBeNull();
    expect(names()).toHaveLength(3);
  });

  it("labels the table columns", () => {
    renderPage("/python/instrumentation?density=table");

    for (const heading of ["Package", "Latest", "Metrics", "Semantic conventions", "Releases"]) {
      expect(screen.getByRole("columnheader", { name: heading })).toBeInTheDocument();
    }
  });

  it.each(["compact", "cards", "table"])(
    "hands the current filters to the package page from the %s view",
    async (density) => {
      const user = userEvent.setup();
      function DetailProbe() {
        const location = useLocation();
        return (
          <p data-testid="detail">{`${location.pathname} ${JSON.stringify(location.state)}`}</p>
        );
      }
      render(
        <MemoryRouter initialEntries={[`/python/instrumentation?q=flask&density=${density}`]}>
          <Routes>
            <Route path="/python/instrumentation" element={<PythonListPageV1 />} />
            <Route path="/python/instrumentation/:name" element={<DetailProbe />} />
          </Routes>
        </MemoryRouter>
      );

      await user.click(screen.getByRole("link", { name: /opentelemetry-instrumentation-flask/ }));

      expect(screen.getByTestId("detail")).toHaveTextContent(
        `/python/instrumentation/opentelemetry-instrumentation-flask {"pythonListSearch":"?q=flask&density=${density}"}`
      );
    }
  );

  it("switches density, updating the URL and remembering the choice", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Table" }));

    expect(screen.getByTestId("location")).toHaveTextContent("?density=table");
    expect(window.localStorage.getItem("explorer:listDensity")).toBe("table");
    expect(screen.getByRole("columnheader", { name: "Package" })).toBeInTheDocument();
  });

  it("uses the remembered density when the URL does not choose one", () => {
    window.localStorage.setItem("explorer:listDensity", "cards");
    const { container } = renderPage();

    expect(container.querySelector(".td-list--cards")).not.toBeNull();
  });

  it("can switch back to compact after loading a remembered density", async () => {
    window.localStorage.setItem("explorer:listDensity", "cards");
    const user = userEvent.setup();
    const { container } = renderPage();

    await user.click(screen.getByRole("button", { name: /compact/i }));

    expect(container.querySelector(".td-row__name")).not.toBeNull();
    expect(container.querySelector(".td-card__name")).toBeNull();
    expect(window.localStorage.getItem("explorer:listDensity")).toBe("compact");
  });

  it("replaces the previous page's metadata with the catalogue's", () => {
    document.title = "Previous page";

    renderPage();

    expect(document.title).toContain("Python");
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute(
      "href",
      expect.stringMatching(/\/python\/instrumentation$/)
    );
  });

  it("filters on a metrics checkbox and writes it to the URL", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("checkbox", { name: /Not specified\s*1/ }));

    expect(names()).toEqual(["opentelemetry-instrumentation-click"]);
    expect(screen.getByTestId("location")).toHaveTextContent("?metrics=unknown");
  });

  it("applies URL filters, checks their boxes and shows a chip for each", () => {
    renderPage("/python/instrumentation?metrics=supported&semconv=migration&q=flask");

    expect(names()).toEqual(["opentelemetry-instrumentation-flask"]);
    expect(screen.getByRole("checkbox", { name: /Supports metrics/ })).toBeChecked();
    const chips = screen.getByLabelText("Active filters");
    expect(within(chips).getByText("Search: flask")).toBeInTheDocument();
    expect(within(chips).getByText("Metrics: Supports metrics")).toBeInTheDocument();
    expect(
      within(chips).getByText("Semantic conventions: Supports migration plan")
    ).toBeInTheDocument();
  });

  it("removes a single filter from its chip and clears all of them", async () => {
    const user = userEvent.setup();
    renderPage("/python/instrumentation?metrics=supported&q=flask");

    await user.click(screen.getByRole("button", { name: /Remove filter.*Search: flask/ }));
    expect(screen.getByTestId("location")).toHaveTextContent("?metrics=supported");

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/python\/instrumentation$/);
    expect(names()).toHaveLength(3);
  });

  it.each([
    ["Clear all", "metrics=supported"],
    ["Clear all filters", "metrics=unsupported&semconv=migration"],
  ])("cancels a pending search when clicking %s", (button, params) => {
    vi.useFakeTimers();
    try {
      renderPage(`/python/instrumentation?${params}`);
      const search = () => screen.getByRole("searchbox", { name: "Search" });
      fireEvent.change(search(), { target: { value: "flask" } });
      expect(search()).toHaveValue("flask");
      expect(screen.getByTestId("location")).toHaveTextContent(`?${params}`);

      fireEvent.click(screen.getByRole("button", { name: button }));
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/python\/instrumentation$/);

      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/python\/instrumentation$/);
      expect(search()).toHaveValue("");
      expect(names()).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("searches name and description through the search facet", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "asyncpg");

    await waitFor(() => expect(names()).toEqual(["opentelemetry-instrumentation-asyncpg"]));
    expect(screen.getByTestId("location")).toHaveTextContent("?q=asyncpg");
  });

  it("shows a filtered empty state with a way to clear it", async () => {
    const user = userEvent.setup();
    renderPage("/python/instrumentation?q=nothing-matches");

    expect(screen.getByText("No packages match")).toBeInTheDocument();
    expect(screen.queryByText(/components/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all filters" }));

    expect(names()).toHaveLength(3);
  });

  it("clears a library filter from the URL, which the V1 page has no input for yet", async () => {
    const user = userEvent.setup();
    mockIndex.mockReturnValue({
      data: {
        ...pythonIndex,
        packages: pythonIndex.packages.map((pkg) => ({
          ...pkg,
          instrumented_libraries: ["Flask"],
        })),
      },
      loading: false,
      error: null,
    });
    renderPage("/python/instrumentation?library=nothing-matches");

    expect(screen.getByText("No packages match")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all filters" }));

    expect(screen.getByTestId("location")).toHaveTextContent(/^\/python\/instrumentation$/);
    expect(names()).toHaveLength(3);
  });

  it("offers Clear all for a library-only URL that matches packages", async () => {
    const user = userEvent.setup();
    mockIndex.mockReturnValue({
      data: {
        ...pythonIndex,
        packages: pythonIndex.packages.map((pkg, i) => ({
          ...pkg,
          instrumented_libraries: i === 0 ? ["Flask"] : [],
        })),
      },
      loading: false,
      error: null,
    });
    renderPage("/python/instrumentation?library=flask");

    expect(names()).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Clear all" }));

    expect(screen.getByTestId("location")).toHaveTextContent(/^\/python\/instrumentation$/);
    expect(names()).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
  });

  it("shows an unfiltered empty state for an empty database", () => {
    mockIndex.mockReturnValue({
      data: { ecosystem: "python", packages: [] },
      loading: false,
      error: null,
    });
    renderPage();

    expect(screen.getByText("There are no Python packages to show.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /clear/i })).not.toBeInTheDocument();
  });

  it("shows loading", () => {
    mockIndex.mockReturnValue({ data: null, loading: true, error: null });
    renderPage();

    expect(screen.getAllByText("Loading Python packages…").length).toBeGreaterThan(0);
    expect(names()).toEqual([]);
  });

  it("shows an error with its message", () => {
    mockIndex.mockReturnValue({ data: null, loading: false, error: new Error("network down") });
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load Python packages");
    expect(screen.getByRole("alert")).toHaveTextContent("network down");
  });

  it("keeps all 51 real-world packages on one page", () => {
    mockIndex.mockReturnValue({ data: indexWith(51), loading: false, error: null });
    renderPage();

    expect(names()).toHaveLength(51);
    expect(screen.queryByRole("navigation", { name: /pagination/i })).not.toBeInTheDocument();
  });

  it("pages at 60 packages and keeps the page in the URL", async () => {
    const user = userEvent.setup();
    mockIndex.mockReturnValue({ data: indexWith(61), loading: false, error: null });
    renderPage();

    expect(names()).toHaveLength(60);
    await user.click(screen.getByRole("button", { name: /next/i }));

    expect(screen.getByTestId("location")).toHaveTextContent("?page=2");
    expect(names()).toEqual(["opentelemetry-instrumentation-pkg060"]);
  });

  it("keeps the current page when the density changes", async () => {
    const user = userEvent.setup();
    mockIndex.mockReturnValue({ data: indexWith(61), loading: false, error: null });
    renderPage("/python/instrumentation?page=2");

    await user.click(screen.getByRole("button", { name: /table/i }));

    expect(screen.getByTestId("location")).toHaveTextContent("page=2");
    expect(screen.getByTestId("location")).toHaveTextContent("density=table");
  });

  it("keeps one history entry while typing a search with pauses", () => {
    vi.useFakeTimers();
    try {
      renderPage("/python/instrumentation", ["/about"]);
      const search = screen.getByRole("searchbox", { name: "Search" });
      for (const value of ["k", "ka", "kaf", "kafk", "kafka"]) {
        fireEvent.change(search, { target: { value } });
        act(() => {
          vi.advanceTimersByTime(250);
        });
        expect(screen.getByTestId("location")).toHaveTextContent(new RegExp(`\\?q=${value}$`));
      }

      fireEvent.click(screen.getByRole("button", { name: "Test back" }));
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/about$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds a history entry for each facet and page change", async () => {
    const user = userEvent.setup();
    mockIndex.mockReturnValue({ data: indexWith(61), loading: false, error: null });
    renderPage("/python/instrumentation", ["/about"]);
    const location = () => screen.getByTestId("location").textContent;

    await user.click(screen.getByRole("checkbox", { name: /Not specified/ }));
    expect(location()).toBe("/python/instrumentation?metrics=unknown");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(location()).toBe("/python/instrumentation?metrics=unknown&page=2");

    const back = screen.getByRole("button", { name: "Test back" });
    for (const previous of [
      "/python/instrumentation?metrics=unknown",
      "/python/instrumentation",
      "/about",
    ]) {
      await user.click(back);
      expect(location()).toBe(previous);
    }
  });

  it("exposes the filter drawer toggle with the active filter count", () => {
    renderPage("/python/instrumentation?metrics=supported,unknown");

    expect(screen.getByRole("button", { name: "Open filters, 2 active" })).toBeInTheDocument();
  });

  it("opens the filters as a drawer on a narrow screen and closes it with Escape", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          media: query,
          matches: false,
          onchange: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
          addListener: vi.fn(),
          removeListener: vi.fn(),
        }) as unknown as MediaQueryList
    );
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open filters" }));
    expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();
    expect(
      within(screen.getByRole("dialog")).getByRole("checkbox", { name: /Supports metrics/ })
    ).toBeVisible();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
