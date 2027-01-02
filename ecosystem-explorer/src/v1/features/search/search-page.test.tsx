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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/search", () => ({
  search: vi.fn(),
}));

import { search, type SearchResult, type SearchResultEcosystem } from "@/lib/search";
import { SearchPageV1 } from "./search-page";

const mockedSearch = vi.mocked(search);

function makeResults(ecosystem: SearchResultEcosystem, count: number): SearchResult[] {
  return Array.from({ length: count }, (_, i) => ({
    title: `${ecosystem} result ${i + 1}`,
    description: `Description ${i + 1}`,
    path: `/${ecosystem}/${i + 1}`,
    type: "item" as const,
    ecosystem,
  }));
}

// 30 matches in engine order: 20 Java Agent, 8 Collector, 2 pages.
const MATCHES = [
  ...makeResults("java-agent", 20),
  ...makeResults("collector", 8),
  ...makeResults("page", 2),
];

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/search"
          element={
            <>
              <SearchPageV1 />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

/** Skips the visually hidden status element, which repeats the visible text. */
const VISIBLE = { ignore: '[role="status"]' };

const location = () => screen.getByTestId("location").textContent;
const rows = () =>
  within(screen.getByRole("list", { name: "Search results" })).getAllByRole("link");
const ecosystemButton = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Filter results by ecosystem" })).getByRole("button", {
    name,
  });

afterEach(() => {
  mockedSearch.mockReset();
});

describe("SearchPageV1", () => {
  it("prompts for a query and does not search when the query is empty", () => {
    renderPage("/search");

    expect(screen.getByRole("heading", { level: 1, name: "Search" })).toBeInTheDocument();
    expect(screen.getByText("Search the ecosystem")).toBeInTheDocument();
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it("shows every match from a direct link, 25 per page", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http");

    expect(
      await screen.findByRole("heading", { level: 1, name: 'Results for "http"' })
    ).toBeInTheDocument();
    await screen.findByText("30 matches", VISIBLE);
    expect(mockedSearch).toHaveBeenCalledWith("http");
    expect(rows()).toHaveLength(25);
    expect(rows()[0]).toHaveAttribute("href", "/java-agent/1");
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));

    expect(location()).toBe("/search?q=http&page=2");
    expect(rows()).toHaveLength(5);
    expect(rows()[0]).toHaveAttribute("href", "/collector/6");
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    scrollTo.mockRestore();
  });

  it("renders backticks as inline code and keeps the hover title plain text", async () => {
    mockedSearch.mockResolvedValue([
      {
        ...makeResults("collector", 1)[0],
        description: "Fetches stats using the `server-status?auto` endpoint.",
      },
    ]);
    renderPage("/search?q=server-status");

    expect(await screen.findByText("server-status?auto", { selector: "code" })).toBeInTheDocument();
    expect(rows()[0]).not.toHaveTextContent("`");
    expect(rows()[0]).toHaveAttribute(
      "title",
      "Fetches stats using the server-status?auto endpoint."
    );
  });

  it("shows a loading state while a direct link's search is pending", () => {
    mockedSearch.mockReturnValue(new Promise(() => {}));
    renderPage("/search?q=http");

    expect(screen.getByText("Searching…", VISIBLE)).toBeInTheDocument();
    expect(screen.queryByText(/No matches/)).not.toBeInTheDocument();
  });

  it("hides the previous query's count while a new query is loading", async () => {
    mockedSearch.mockResolvedValueOnce(MATCHES).mockReturnValueOnce(new Promise(() => {}));
    renderPage("/search?q=http");
    await screen.findByText("30 matches", VISIBLE);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "kafka" },
    });
    await waitFor(() => expect(mockedSearch).toHaveBeenLastCalledWith("kafka"));

    // The stale rows stay on screen, dimmed, but their count must not be announced for "kafka".
    expect(rows()).toHaveLength(25);
    expect(screen.queryByText("30 matches")).not.toBeInTheDocument();
  });

  it("does not navigate to the previous query's rows while a new query is loading", async () => {
    let resolveKafka!: (results: SearchResult[]) => void;
    mockedSearch.mockResolvedValueOnce(MATCHES).mockReturnValueOnce(
      new Promise<SearchResult[]>((resolve) => {
        resolveKafka = resolve;
      })
    );
    renderPage("/search?q=http");
    await screen.findByText("30 matches", VISIBLE);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "kafka" },
    });
    await waitFor(() => expect(location()).toBe("/search?q=kafka"));
    await waitFor(() => expect(mockedSearch).toHaveBeenLastCalledWith("kafka"));

    const stale = rows()[0];
    expect(stale).toHaveAttribute("href", "/java-agent/1");
    expect(
      screen.getByRole("navigation", { name: "Pagination" }).closest("[inert]")
    ).not.toBeNull();
    expect(stale).toHaveAttribute("aria-disabled", "true");
    expect(stale).toHaveAttribute("tabindex", "-1");

    // A plain click (and Enter, which fires click) must not open the "http" match.
    fireEvent.click(stale);
    expect(location()).toBe("/search?q=kafka");
    // Link has no auxclick handler of its own, so a prevented default means the guard ran.
    const middleClick = new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 });
    expect(fireEvent(stale, middleClick)).toBe(false);

    // Once the new results land, rows are links again.
    resolveKafka(makeResults("collector", 3));
    await screen.findByText("3 matches", VISIBLE);
    expect(rows()[0]).toHaveAttribute("href", "/collector/1");
    expect(rows()[0]).toHaveAttribute("aria-disabled", "false");
    expect(rows()[0]).not.toHaveAttribute("tabindex");
  });

  it("does not page through the previous query's results while a new query is loading", async () => {
    mockedSearch.mockResolvedValueOnce(MATCHES).mockReturnValueOnce(new Promise(() => {}));
    renderPage("/search?q=http");
    await screen.findByText("30 matches", VISIBLE);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "kafka" },
    });
    await waitFor(() => expect(location()).toBe("/search?q=kafka"));
    await waitFor(() => expect(mockedSearch).toHaveBeenLastCalledWith("kafka"));

    // Still the "http" page count: following Next would open page 2 of "kafka" once it lands.
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Pagination" }).closest("[inert]")
    ).not.toBeNull();
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));

    expect(location()).toBe("/search?q=kafka");
    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
  });

  it("clamps an out-of-range page to the last page", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http&page=9");

    await screen.findByText("Page 2 of 2");
    expect(rows()).toHaveLength(5);
  });

  it("filters by ecosystem while keeping the counts of every match", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http&page=2");
    await screen.findByText("30 matches", VISIBLE);

    expect(ecosystemButton(/^All 30$/)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(ecosystemButton(/^Collector 8$/));

    expect(location()).toBe("/search?q=http&ecosystem=collector");
    expect(ecosystemButton(/^Collector 8$/)).toHaveAttribute("aria-pressed", "true");
    expect(ecosystemButton(/^All 30$/)).toHaveAttribute("aria-pressed", "false");
    expect(ecosystemButton(/^Java Agent 20$/)).toBeInTheDocument();
    expect(ecosystemButton(/^Pages 2$/)).toBeInTheDocument();
    expect(screen.getByText("8 of 30 matches", VISIBLE)).toBeInTheDocument();
    expect(rows()).toHaveLength(8);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
  });

  it("treats an unknown ecosystem as every ecosystem", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http&ecosystem=nope");
    await screen.findByText("30 matches", VISIBLE);

    expect(ecosystemButton(/^All 30$/)).toHaveAttribute("aria-pressed", "true");
    expect(rows()).toHaveLength(25);
  });

  it("writes an edited query to the URL and goes back to page 1", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http&ecosystem=collector&page=2");
    await screen.findByText("8 of 30 matches", VISIBLE);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
      target: { value: "kafka" },
    });

    await waitFor(() => expect(location()).toBe("/search?q=kafka&ecosystem=collector"));
    await waitFor(() => expect(mockedSearch).toHaveBeenLastCalledWith("kafka"));
  });

  it("keeps a trailing space in the input after the edit settles", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http");
    await screen.findByText("30 matches", VISIBLE);
    const input = screen.getByRole("searchbox", { name: "Search" });

    fireEvent.change(input, { target: { value: "kafka " } });
    await waitFor(() => expect(location()).toBe("/search?q=kafka+"));

    // The URL write re-renders the input from `q`; a trimmed `q` would drop the space here and
    // run the next word into this one.
    expect(input).toHaveValue("kafka ");
    await waitFor(() => expect(mockedSearch).toHaveBeenLastCalledWith("kafka"));
  });

  it("says so when nothing matches", async () => {
    mockedSearch.mockResolvedValue([]);
    renderPage("/search?q=zzz");

    expect(await screen.findByText('No matches for "zzz"')).toBeInTheDocument();
    expect(screen.queryByText("0 matches")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Search results" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Filter results by ecosystem" })).toBeNull();
  });

  it("offers every ecosystem when the selected one has no matches", async () => {
    mockedSearch.mockResolvedValue(makeResults("collector", 3));
    renderPage("/search?q=http&ecosystem=page");

    expect(await screen.findByText('No matches for "http"')).toBeInTheDocument();
    expect(ecosystemButton(/^Pages 0$/)).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Show all ecosystems" }));

    expect(location()).toBe("/search?q=http");
    expect(rows()).toHaveLength(3);
  });

  it("shows an error when the search index cannot be reached", async () => {
    mockedSearch.mockRejectedValue(new Error("index unavailable"));
    renderPage("/search?q=http");

    expect(await screen.findByText("Search is unavailable")).toBeInTheDocument();
  });

  it("announces each outcome by changing the text of one mounted status element", async () => {
    mockedSearch
      .mockResolvedValueOnce(MATCHES)
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("index unavailable"));
    renderPage("/search");
    const status = screen.getByRole("status");
    const input = screen.getByRole("searchbox", { name: "Search" });
    expect(status).toBeEmptyDOMElement();

    fireEvent.change(input, { target: { value: "http" } });
    expect(status).toHaveTextContent(/^Searching…$/);
    await waitFor(() => expect(status).toHaveTextContent(/^30 matches$/));

    fireEvent.change(input, { target: { value: "zzz" } });
    expect(status).toHaveTextContent(/^Searching…$/);
    await waitFor(() => expect(status).toHaveTextContent(/^No matches for "zzz"\./));

    fireEvent.change(input, { target: { value: "kafka" } });
    await waitFor(() => expect(status).toHaveTextContent(/^Search is unavailable\./));

    expect(screen.getByRole("status")).toBe(status);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("announces the prompt, not a search, when the query is cleared", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http");
    await screen.findByText("30 matches", VISIBLE);
    const status = screen.getByRole("status");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "" } });
    expect(status).toBeEmptyDOMElement();

    await waitFor(() => expect(status).toHaveTextContent(/^Search the ecosystem\./));
    expect(location()).toBe("/search");
  });

  it("announces the filtered count when an ecosystem is selected", async () => {
    mockedSearch.mockResolvedValue(MATCHES);
    renderPage("/search?q=http");
    await screen.findByText("30 matches", VISIBLE);

    fireEvent.click(ecosystemButton(/^Collector 8$/));

    expect(screen.getByRole("status")).toHaveTextContent(/^8 of 30 matches$/);
  });

  it("sets a localized document title", () => {
    renderPage("/search");

    expect(document.title).toBe("Search — OpenTelemetry Ecosystem Explorer");
  });
});

it("blocks the previous search during debounce and restores it on undo", async () => {
  mockedSearch.mockResolvedValueOnce(MATCHES);
  renderPage("/search?q=http");
  await screen.findByText("30 matches", VISIBLE);
  const stale = rows()[0];
  const input = screen.getByRole("searchbox", { name: "Search" });
  fireEvent.change(input, { target: { value: "kafka" } });
  expect(mockedSearch).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("navigation", { name: "Pagination" }).closest("[inert]")).not.toBeNull();
  expect(stale).toHaveAttribute("aria-disabled", "true");
  expect(fireEvent.click(stale)).toBe(false);
  expect(screen.getByTestId("location").textContent).toBe("/search?q=http");
  fireEvent.change(input, { target: { value: "http" } });
  expect(stale).toHaveAttribute("aria-disabled", "false");
});
