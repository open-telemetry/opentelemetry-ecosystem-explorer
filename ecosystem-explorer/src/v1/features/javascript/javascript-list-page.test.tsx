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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { JavascriptIndex, JavascriptIndexPackage } from "@/types/javascript";
import type { DataState } from "@/hooks/data-state";
import javascriptEs from "../../../../public/locales/es/javascript.json";
import listEs from "../../../../public/locales/es/list.json";
import { JavascriptListPageV1 } from "./javascript-list-page";

const useJavascriptIndexMock = vi.fn<() => DataState<JavascriptIndex>>();

vi.mock("@/hooks/use-javascript-data", () => ({
  useJavascriptIndex: () => useJavascriptIndexMock(),
}));

const SAMPLE_PACKAGES: JavascriptIndexPackage[] = [
  {
    name: "browser-instrumentation",
    npm_package: "@opentelemetry/browser-instrumentation",
    description: "OpenTelemetry browser instrumentations.",
    in_auto_instrumentations_node: false,
    platform: "browser",
    module_names: ["console", "errors", "fetch", "web-vitals", "xhr"],
    version: "0.13.0",
    releases: [
      { version: "0.13.0", hash: "aaa" },
      { version: "0.12.1", hash: "bbb" },
      { version: "0.12.0", hash: "bbb" },
    ],
  },
  {
    name: "instrumentation-express",
    npm_package: "@opentelemetry/instrumentation-express",
    description: "Express instrumentation for OpenTelemetry.",
    in_auto_instrumentations_node: true,
    version: "0.52.0",
    releases: [{ version: "0.52.0", hash: "ccc" }],
  },
  {
    name: "instrumentation-browser-navigation",
    npm_package: "@opentelemetry/instrumentation-browser-navigation",
    description: "Browser navigation instrumentation.",
    in_auto_instrumentations_node: false,
    platform: "browser",
    related: [
      {
        npm_package: "@opentelemetry/browser-instrumentation",
        import_path: "@opentelemetry/browser-instrumentation/experimental/navigation",
        reference_url: "https://github.com/open-telemetry/opentelemetry-browser/issues/238",
        note: "Successor for browser navigation instrumentation.",
      },
    ],
    version: "0.2.0",
    releases: [
      { version: "0.2.0", hash: "ddd" },
      { version: "0.1.0", hash: "eee" },
    ],
  },
];

function LocationProbe() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{`${pathname}${search}`}</output>
      <button onClick={() => navigate(-1)}>Test back</button>
    </>
  );
}

function renderPage(initialEntry = "/javascript/instrumentation", history: string[] = []) {
  return render(
    <MemoryRouter initialEntries={[...history, initialEntry]}>
      <Routes>
        <Route path="/javascript/instrumentation" element={<JavascriptListPageV1 />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

describe("JavascriptListPageV1", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useJavascriptIndexMock.mockReturnValue({
      data: { ecosystem: "javascript", packages: SAMPLE_PACKAGES },
      loading: false,
      error: null,
    });
  });

  afterEach(async () => {
    if (i18n.language !== "en") {
      await i18n.changeLanguage("en");
    }
  });

  it.each(["compact", "cards", "table"])(
    "blocks %s row clicks until the draft reaches the URL",
    (density) => {
      vi.useFakeTimers();
      try {
        renderPage(`/javascript/instrumentation?density=${density}`);
        const input = screen.getByRole("searchbox");
        const link = () => screen.getByRole("link", { name: /instrumentation-express/ });
        fireEvent.change(input, { target: { value: "express" } });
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
        expect(screen.getByTestId("location")).toHaveTextContent("q=express");
        expect(link()).not.toHaveAttribute("tabindex");
        expect(link()).not.toHaveAttribute("aria-disabled", "true");
      } finally {
        vi.useRealTimers();
      }
    }
  );

  it("renders loading and error states cleanly", () => {
    useJavascriptIndexMock.mockReturnValue({ data: null, loading: true, error: null });
    const { unmount } = renderPage();
    expect(screen.getAllByText("Loading packages…").length).toBeGreaterThan(0);
    unmount();

    useJavascriptIndexMock.mockReturnValue({
      data: null,
      loading: false,
      error: new Error("network down"),
    });
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load JavaScript packages");
    expect(screen.getByRole("alert")).toHaveTextContent("network down");
  });

  it("renders packages with detail page links, module badges, and related notes", () => {
    renderPage();

    expect(screen.getByText("Showing 3 of 3 (3 total)")).toBeInTheDocument();
    const browserLink = screen.getByRole("link", {
      name: "@opentelemetry/browser-instrumentation",
    });
    expect(browserLink).toHaveAttribute(
      "href",
      "/javascript/instrumentation/browser-instrumentation"
    );
    expect(browserLink).not.toHaveAttribute("target");
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href")?.startsWith("https://www.npmjs.com/"))
    ).toEqual([]);
    expect(screen.getByText("5 modules")).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: "@opentelemetry/browser-instrumentation/experimental/navigation",
      })
    ).toHaveAttribute("href", "https://github.com/open-telemetry/opentelemetry-browser/issues/238");
  });

  it("searches across bundled browser module_names and shows matched modules", async () => {
    const user = userEvent.setup();
    renderPage();

    const searchInput = screen.getByRole("searchbox", { name: "Search" });
    await user.type(searchInput, "web-vitals");

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/javascript/instrumentation?q=web-vitals"
      );
    });
    expect(screen.getByText("Showing 1 of 1 (3 total)")).toBeInTheDocument();
    expect(screen.getByText("Matched modules: web-vitals")).toBeInTheDocument();
  });

  it.each(["compact", "cards", "table"])(
    "renders backticks in %s descriptions as inline code",
    (density) => {
      useJavascriptIndexMock.mockReturnValue({
        data: {
          ecosystem: "javascript",
          packages: [
            { ...SAMPLE_PACKAGES[1], description: "Instrumentation for the `express` framework" },
          ],
        },
        loading: false,
        error: null,
      });

      renderPage(`/javascript/instrumentation?density=${density}`);

      expect(screen.getByText("express", { selector: "code" })).toBeInTheDocument();
      expect(screen.queryByText(/`/)).not.toBeInTheDocument();
    }
  );

  it("filters by Browser platform and auto-instrumentations-node facets via URL", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("checkbox", { name: /Browser/i }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?platform=browser"
    );
    expect(screen.getByText("Showing 2 of 2 (3 total)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/javascript/instrumentation");

    await user.click(screen.getByRole("checkbox", { name: /In auto-instrumentations-node/i }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?bundle=included"
    );
    expect(screen.getByText("Showing 1 of 1 (3 total)")).toBeInTheDocument();
  });

  it("renders empty state when filters match nothing and clears all filters", async () => {
    const user = userEvent.setup();
    renderPage("/javascript/instrumentation?q=does-not-exist");

    expect(screen.getByText("No matching packages")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(screen.getByText("Showing 3 of 3 (3 total)")).toBeInTheDocument();
  });

  it("switches density across cards and table without resetting pagination", async () => {
    const many: JavascriptIndexPackage[] = Array.from({ length: 65 }, (_, i) => ({
      name: `pkg-${String(i).padStart(2, "0")}`,
      npm_package: `@opentelemetry/pkg-${String(i).padStart(2, "0")}`,
      description: `Package ${i}`,
      in_auto_instrumentations_node: i % 2 === 0,
      version: "1.0.0",
      releases: [{ version: "1.0.0", hash: `h${i}` }],
    }));
    useJavascriptIndexMock.mockReturnValue({
      data: { ecosystem: "javascript", packages: many },
      loading: false,
      error: null,
    });

    const user = userEvent.setup();
    renderPage("/javascript/instrumentation?page=2");

    expect(screen.getByText("Showing 5 of 65 (65 total)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cards" }));
    expect(screen.getByTestId("location")).toHaveTextContent("density=cards");
    expect(screen.getByTestId("location")).toHaveTextContent("page=2");

    await user.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("density=table");
    expect(screen.getByTestId("location")).toHaveTextContent("page=2");
  });

  it("sorts by release count descending and resets to page 1", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.selectOptions(screen.getByRole("combobox", { name: /Sort by/i }), "releases");
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?sort=releases"
    );
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/javascript/instrumentation/"));
    expect(links[0]).toHaveTextContent("@opentelemetry/browser-instrumentation");
  });

  it("keeps one history entry while typing a search with pauses", () => {
    vi.useFakeTimers();
    try {
      renderPage("/javascript/instrumentation", ["/about"]);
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

  it("adds a history entry for each facet, sort and page change", async () => {
    const user = userEvent.setup();
    useJavascriptIndexMock.mockReturnValue({
      data: {
        ecosystem: "javascript",
        packages: Array.from({ length: 61 }, (_, i) => ({
          ...SAMPLE_PACKAGES[0],
          name: `pkg-${i}`,
          npm_package: `@opentelemetry/pkg-${i}`,
        })),
      },
      loading: false,
      error: null,
    });
    renderPage("/javascript/instrumentation", ["/about"]);
    const location = () => screen.getByTestId("location").textContent;

    await user.click(screen.getByRole("checkbox", { name: /Browser/i }));
    expect(location()).toBe("/javascript/instrumentation?platform=browser");
    await user.selectOptions(screen.getByRole("combobox", { name: /Sort by/i }), "releases");
    expect(location()).toBe("/javascript/instrumentation?platform=browser&sort=releases");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(location()).toBe("/javascript/instrumentation?platform=browser&sort=releases&page=2");

    const back = screen.getByRole("button", { name: "Test back" });
    for (const previous of [
      "/javascript/instrumentation?platform=browser&sort=releases",
      "/javascript/instrumentation?platform=browser",
      "/javascript/instrumentation",
      "/about",
    ]) {
      await user.click(back);
      expect(location()).toBe(previous);
    }
  });

  it("opens the package detail page and hands it the current list filters", async () => {
    const user = userEvent.setup();
    function DetailProbe() {
      const location = useLocation();
      return <p data-testid="detail">{`${location.pathname} ${JSON.stringify(location.state)}`}</p>;
    }
    render(
      <MemoryRouter initialEntries={["/javascript/instrumentation?platform=browser&q=fetch"]}>
        <Routes>
          <Route path="/javascript/instrumentation" element={<JavascriptListPageV1 />} />
          <Route path="/javascript/instrumentation/:name" element={<DetailProbe />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole("link", { name: "@opentelemetry/browser-instrumentation" }));
    expect(screen.getByTestId("detail")).toHaveTextContent(
      '/javascript/instrumentation/browser-instrumentation {"javascriptListSearch":"?platform=browser&q=fetch"}'
    );
  });

  it("renders Spanish translations when language switches to es", async () => {
    i18n.addResourceBundle("es", "javascript", javascriptEs, true, true);
    i18n.addResourceBundle("es", "list", listEs, true, true);
    await i18n.changeLanguage("es");

    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Instrumentaciones de JavaScript"
    );
    expect(screen.getByText("Mostrando 3 de 3 (3 en total)")).toBeInTheDocument();
  });

  it("opens and dismisses the mobile filter drawer with Escape and resumes it across a desktop resize", async () => {
    let isDesktop = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return isDesktop;
      },
      addEventListener: (_event: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_event: string, fn: () => void) => listeners.delete(fn),
    }));

    try {
      const user = userEvent.setup();
      renderPage();

      await user.click(screen.getByRole("button", { name: "Open filters" }));
      expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument();

      // Reopen on mobile, widen to desktop (rail), then shrink back: the requested drawer resumes,
      // matching FacetPanelShell on the Collector and Python list pages.
      await user.click(screen.getByRole("button", { name: "Open filters" }));
      expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();
      act(() => {
        isDesktop = true;
        for (const fn of listeners) fn();
      });
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument();
      act(() => {
        isDesktop = false;
        for (const fn of listeners) fn();
      });
      expect(screen.getByRole("dialog", { name: "Filters" })).toBeInTheDocument();
    } finally {
      vi.stubGlobal("matchMedia", () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
    }
  });

  it("preserves trailing spaces when pausing mid-query during multiword search", async () => {
    const user = userEvent.setup();
    renderPage();

    const searchInput = screen.getByRole("searchbox", { name: "Search" });
    await user.type(searchInput, "browser ");
    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/javascript/instrumentation?q=browser"
      );
    });
    expect(searchInput).toHaveValue("browser ");

    await user.type(searchInput, "navigation");
    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/javascript/instrumentation?q=browser+navigation"
      );
    });
    expect(screen.getByText("Showing 1 of 1 (3 total)")).toBeInTheDocument();
  });

  it("cross-filters facet counts, preserves explicit compact density, and keeps related links in table view", async () => {
    window.localStorage.setItem("explorer:listDensity", "table");
    const user = userEvent.setup();
    renderPage("/javascript/instrumentation?density=compact");

    await user.click(screen.getByRole("checkbox", { name: /Browser/i }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?platform=browser&density=compact"
    );
    expect(
      screen.getByRole("checkbox", { name: /In auto-instrumentations-node/i }).closest("label")
    ).toHaveTextContent("0");

    await user.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?platform=browser&density=table"
    );
    expect(
      screen.getByRole("link", {
        name: "@opentelemetry/browser-instrumentation/experimental/navigation",
      })
    ).toBeInTheDocument();

    // Switching back to Compact must keep density=compact in the URL so
    // shared links override another visitor's saved density preference.
    await user.click(screen.getByRole("button", { name: "Compact" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation?platform=browser&density=compact"
    );
  });

  it("cancels pending debounced search input when filters are cleared externally", async () => {
    const user = userEvent.setup();
    renderPage("/javascript/instrumentation?q=express");

    const searchInput = screen.getByRole("searchbox", { name: "Search" });
    expect(searchInput).toHaveValue("express");

    await user.type(searchInput, " stale");
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/javascript/instrumentation");
    expect(searchInput).toHaveValue("");

    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(screen.getByTestId("location")).toHaveTextContent("/javascript/instrumentation");
    expect(searchInput).toHaveValue("");
  });

  it("cancels pending debounced search on Clear all even when committed query was empty", async () => {
    const user = userEvent.setup();
    renderPage("/javascript/instrumentation?platform=browser");

    const searchInput = screen.getByRole("searchbox", { name: "Search" });
    await user.type(searchInput, "express");
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/javascript/instrumentation");
    expect(searchInput).toHaveValue("");

    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(screen.getByTestId("location")).toHaveTextContent("/javascript/instrumentation");
    expect(searchInput).toHaveValue("");
  });

  it("ignores unsafe non-http related URLs and renders plain text fallback", () => {
    useJavascriptIndexMock.mockReturnValue({
      data: {
        ecosystem: "javascript",
        packages: [
          {
            ...SAMPLE_PACKAGES[2],
            related: [
              {
                npm_package: "@opentelemetry/browser-instrumentation",
                import_path: "@opentelemetry/browser-instrumentation/navigation",
                reference_url: "javascript:alert(1)",
                note: "Successor note.",
              },
            ],
          },
        ],
      },
      loading: false,
      error: null,
    });
    renderPage();
    expect(
      screen.queryByRole("link", { name: "@opentelemetry/browser-instrumentation/navigation" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("@opentelemetry/browser-instrumentation/navigation")
    ).toBeInTheDocument();
  });
});
