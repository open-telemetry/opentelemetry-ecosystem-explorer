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
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/search", () => ({
  search: vi.fn(),
}));

import { search, type SearchResult } from "@/lib/search";
import { GlobalSearch } from "./global-search";

const mockedSearch = vi.mocked(search);

/** Skips the visually hidden status element, which repeats the visible text. */
const VISIBLE = { ignore: '[role="status"]' };

function renderSearch(props: Parameters<typeof GlobalSearch>[0] = {}) {
  return render(
    <MemoryRouter>
      <GlobalSearch {...props} />
    </MemoryRouter>
  );
}

function makeResult(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    title: "Kafka Receiver",
    description: "Receives messages from Apache Kafka",
    path: "/collector/components/contrib/kafka?version=v0.150.0",
    type: "item",
    ecosystem: "collector",
    facets: ["receiver"],
    stability: "beta",
    version: "v0.150.0",
    ...overrides,
  };
}

beforeEach(() => {
  mockedSearch.mockResolvedValue([]);
});

afterEach(() => {
  window.sessionStorage.clear();
  mockedSearch.mockReset();
});

describe("GlobalSearch", () => {
  it("renders an accessible combobox with the canonical placeholder", () => {
    renderSearch();
    const input = screen.getByRole("combobox", { name: /search the ecosystem/i });
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute(
      "placeholder",
      "Search components, instrumentations, packages, metrics…"
    );
  });

  it("links each example query to its results page", () => {
    renderSearch();
    const list = screen.getByRole("list", { name: "Try:" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["kafka", "/search?q=kafka"],
      ["otlp", "/search?q=otlp"],
      ["jdbc", "/search?q=jdbc"],
      ["db.client", "/search?q=db.client"],
      ["flask", "/search?q=flask"],
    ]);
  });

  it("focuses the input when ⌘K / Ctrl+K is pressed", () => {
    renderSearch();
    const input = screen.getByRole("combobox") as HTMLInputElement;
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true })
      );
    });
    expect(document.activeElement).toBe(input);
  });

  it("renders engine results with ecosystem + stability pills, description, and meta line", async () => {
    mockedSearch.mockResolvedValueOnce([makeResult()]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "kafka" } });

    const option = await screen.findByRole(
      "option",
      { name: /Kafka Receiver/i },
      { timeout: 2000 }
    );
    expect(option).toHaveAttribute("href", "/collector/components/contrib/kafka?version=v0.150.0");
    expect(within(option).getByText("Collector")).toBeInTheDocument(); // lead pill
    expect(within(option).getByText("Beta")).toBeInTheDocument(); // StatusPill renders capitalized label
    expect(within(option).getByText("Receives messages from Apache Kafka")).toBeInTheDocument();
    expect(within(option).getByText("Collector · receiver · v0.150.0")).toBeInTheDocument();
  });

  it("renders backticks as inline code and keeps the hover title plain text", async () => {
    mockedSearch.mockResolvedValueOnce([
      makeResult({ description: "Fetches stats using the `server-status?auto` endpoint." }),
    ]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "kafka" } });

    const option = await screen.findByRole("option", { name: /Kafka Receiver/i });
    expect(
      within(option).getByText("server-status?auto", { selector: "code" })
    ).toBeInTheDocument();
    expect(option).not.toHaveTextContent("`");
    expect(option).toHaveAttribute("title", "Fetches stats using the server-status?auto endpoint.");
  });

  it("fills in the ecosystem's translated fallback for a result with no description", async () => {
    mockedSearch.mockResolvedValueOnce([
      makeResult({
        title: "click",
        description: "",
        path: "/python/instrumentation/opentelemetry-instrumentation-click",
        ecosystem: "python",
        facets: [],
        stability: undefined,
        version: "0.67b2",
      }),
    ]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "click" } });

    const option = await screen.findByRole("option", { name: /click/i });
    expect(within(option).getByText("OpenTelemetry Python instrumentation")).toBeInTheDocument();
  });

  it("renders no description line when the result has none and its ecosystem has no fallback", async () => {
    mockedSearch.mockResolvedValueOnce([
      makeResult({ title: "Bare Result", description: "", ecosystem: "collector" }),
    ]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "bare" } });

    const option = await screen.findByRole("option", { name: /Bare Result/i });
    expect(option.querySelector(".td-search__result-description")).toHaveTextContent("");
  });

  it("omits the stability pill when a result has no stability (Java Agent items)", async () => {
    mockedSearch.mockResolvedValueOnce([
      makeResult({
        title: "Apache Kafka Client",
        description: "Messaging instrumentation for Kafka",
        path: "/java-agent/instrumentation/2.28.0/kafka-client",
        ecosystem: "java-agent",
        facets: [],
        stability: undefined,
        version: "2.28.0",
      }),
    ]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "kafka" } });

    const option = await screen.findByRole("option", { name: /Apache Kafka Client/i });
    expect(within(option).getByText("Java Agent")).toBeInTheDocument();
    expect(within(option).queryByText(/^Beta$|^Stable$|^Alpha$/)).not.toBeInTheDocument();
    expect(within(option).getByText("Java Agent · 2.28.0")).toBeInTheDocument();
  });

  it("renders a standalone-library facet in the meta line for Java Agent items that ship as one", async () => {
    mockedSearch.mockResolvedValueOnce([
      makeResult({
        title: "JDBC Instrumentation",
        description: "Database instrumentation",
        path: "/java-agent/instrumentation/2.28.0/jdbc",
        ecosystem: "java-agent",
        facets: ["standalone library"],
        stability: undefined,
        version: "2.28.0",
      }),
    ]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "jdbc" } });

    const option = await screen.findByRole("option", { name: /JDBC Instrumentation/i });
    expect(
      within(option).getByText("Java Agent · standalone library · 2.28.0")
    ).toBeInTheDocument();
  });

  it("caps the visible results to 10 and shows an overflow footer", async () => {
    const many = Array.from({ length: 23 }, (_, i) =>
      makeResult({
        title: `Result ${i + 1}`,
        path: `/r/${i + 1}`,
      })
    );
    mockedSearch.mockResolvedValueOnce(many);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "anything" } });

    await screen.findByRole("option", { name: /\bResult 1\b/i });
    expect(screen.getAllByRole("option")).toHaveLength(10);
    expect(screen.getByText(/Showing 10 of 23 matches/i, VISIBLE)).toBeInTheDocument();
  });

  it("links the overflow footer to the results page for the typed query", async () => {
    const many = Array.from({ length: 23 }, (_, i) =>
      makeResult({ title: `Result ${i + 1}`, path: `/r/${i + 1}` })
    );
    mockedSearch.mockResolvedValueOnce(many);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: " http client " } });
    await screen.findByRole("option", { name: /\bResult 1\b/i });

    const seeAll = screen.getByRole("link", { name: "See all 23 results" });
    expect(seeAll).toHaveAttribute("href", "/search?q=http+client");

    fireEvent.click(seeAll);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("hides the results-page link while a newer query is pending", async () => {
    const results = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        makeResult({ title: `Result ${i + 1}`, path: `/r/${i + 1}` })
      );
    mockedSearch.mockResolvedValueOnce(results(23)).mockResolvedValueOnce(results(12));
    renderSearch();
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "http" } });
    await screen.findByRole("link", { name: "See all 23 results" });

    // The footer still counts the "http" matches until the new query settles, so a link here
    // would pair "23" with the wrong query.
    fireEvent.change(input, { target: { value: "http client" } });
    expect(screen.queryByRole("link", { name: /See all/i })).not.toBeInTheDocument();

    const seeAll = await screen.findByRole("link", { name: "See all 12 results" });
    expect(seeAll).toHaveAttribute("href", "/search?q=http+client");
  });

  it("does not offer the results page when every match fits in the dropdown", async () => {
    mockedSearch.mockResolvedValueOnce([makeResult()]);
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "kafka" } });
    await screen.findByRole("option", { name: /Kafka Receiver/i });

    expect(screen.queryByRole("link", { name: /See all/i })).not.toBeInTheDocument();
  });

  it("steps through results with arrow keys and activates with Enter", async () => {
    const onSelect = vi.fn();
    mockedSearch.mockResolvedValueOnce([
      makeResult({ title: "First", path: "/r/1" }),
      makeResult({ title: "Second", path: "/r/2" }),
      makeResult({ title: "Third", path: "/r/3" }),
    ]);
    renderSearch({ onSelect });

    const input = screen.getByRole("combobox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "any" } });
    await screen.findByRole("option", { name: /First/i });

    // Move highlight: 0 → 1 → 2, then press Enter to navigate to the third
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSelect).toHaveBeenCalledWith("/r/3");
  });

  it("does not activate previous results while a new query is pending", async () => {
    const onSelect = vi.fn();
    const oldResult = makeResult({ title: "Old query result", path: "/old" });
    mockedSearch.mockImplementation((query) =>
      query === "old" ? Promise.resolve([oldResult]) : new Promise(() => {})
    );

    renderSearch({ onSelect });

    const input = screen.getByRole("combobox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "old" } });
    const staleOption = await screen.findByRole("option", { name: /Old query result/i });

    fireEvent.change(input, { target: { value: "new" } });
    expect(staleOption).toHaveAttribute("aria-disabled", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(staleOption);
    expect(onSelect).not.toHaveBeenCalled();

    await waitFor(() => expect(mockedSearch).toHaveBeenCalledWith("new"));
    expect(staleOption).toHaveAttribute("aria-disabled", "true");
    expect(input).toHaveAttribute("aria-busy", "true");
  });

  it("shows an empty-state message when the engine returns no matches", async () => {
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz_nothing_matches" } });
    await waitFor(() =>
      expect(screen.getByText(/No matches for "zzz_nothing_matches"/i, VISIBLE)).toBeInTheDocument()
    );
  });

  it("shows an error state when the engine throws", async () => {
    mockedSearch.mockRejectedValueOnce(new Error("index unavailable"));
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "anything" } });
    await waitFor(() =>
      expect(screen.getByText(/Couldn't reach the search index/i, VISIBLE)).toBeInTheDocument()
    );
  });

  it("only wires aria-controls/aria-activedescendant while the listbox is rendered", async () => {
    mockedSearch.mockResolvedValueOnce([makeResult()]);
    renderSearch();
    const input = screen.getByRole("combobox");

    // Closed: no listbox in the DOM, so neither relationship attribute is set.
    expect(input).not.toHaveAttribute("aria-controls");
    expect(input).not.toHaveAttribute("aria-activedescendant");

    fireEvent.change(input, { target: { value: "kafka" } });
    const option = await screen.findByRole("option", { name: /Kafka Receiver/i });

    // Open with results: the listbox holds only options, and the combobox
    // points at it plus the active option.
    const listbox = screen.getByRole("listbox");
    expect(within(listbox).getAllByRole("option")).toHaveLength(1);
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input).toHaveAttribute("aria-controls", listbox.id);
    expect(input).toHaveAttribute("aria-activedescendant", option.id);
  });

  it("drops aria-controls/aria-activedescendant when an open search yields no matches", async () => {
    renderSearch();
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "zzz_nothing_matches" } });
    await waitFor(() =>
      expect(screen.getByText(/No matches for "zzz_nothing_matches"/i, VISIBLE)).toBeInTheDocument()
    );

    // Dropdown is open but there is no listbox to reference.
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(input).not.toHaveAttribute("aria-controls");
    expect(input).not.toHaveAttribute("aria-activedescendant");
  });

  it("announces each outcome by changing the text of one mounted status element", async () => {
    mockedSearch
      .mockResolvedValueOnce(
        Array.from({ length: 23 }, (_, i) =>
          makeResult({ title: `Result ${i + 1}`, path: `/r/${i + 1}` })
        )
      )
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("index unavailable"))
      .mockResolvedValueOnce([makeResult()]);
    renderSearch();
    const status = screen.getByRole("status");
    const input = screen.getByRole("combobox");
    expect(status).toBeEmptyDOMElement();

    fireEvent.change(input, { target: { value: "http" } });
    expect(status).toHaveTextContent(/^Searching…$/);
    await waitFor(() => expect(status).toHaveTextContent(/^Showing 10 of 23 matches$/));

    fireEvent.change(input, { target: { value: "zzz" } });
    expect(status).toHaveTextContent(/^Searching…$/);
    await waitFor(() => expect(status).toHaveTextContent(/^No matches for "zzz"\./));

    fireEvent.change(input, { target: { value: "jdbc" } });
    await waitFor(() => expect(status).toHaveTextContent(/^Couldn't reach the search index/));

    fireEvent.change(input, { target: { value: "kafka" } });
    await waitFor(() => expect(status).toHaveTextContent(/^1 match$/));

    fireEvent.keyDown(input, { key: "Escape" });
    expect(status).toBeEmptyDOMElement();
    expect(screen.getByRole("status")).toBe(status);
  });

  describe("focus", () => {
    async function openResults(props: Parameters<typeof GlobalSearch>[0] = {}) {
      mockedSearch.mockResolvedValue(
        Array.from({ length: 14 }, (_, i) =>
          makeResult({ title: `Result ${i + 1}`, path: `/r/${i + 1}` })
        )
      );
      const user = userEvent.setup();
      render(
        <MemoryRouter>
          <button type="button">Before</button>
          <GlobalSearch {...props} />
        </MemoryRouter>
      );
      const input = screen.getByRole("combobox");
      await user.type(input, "kafka");
      const seeAll = await screen.findByRole("link", { name: "See all 14 results" });
      return { user, input, seeAll };
    }

    it("tabs from the input to the results-page link, then to the first chip with the panel closed", async () => {
      const { user, input, seeAll } = await openResults();

      await user.tab();
      expect(seeAll).toHaveFocus();
      expect(screen.getByRole("listbox")).toBeInTheDocument();

      await user.tab();
      expect(screen.getByRole("link", { name: "kafka" })).toHaveFocus();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(input).toHaveAttribute("aria-expanded", "false");
    });

    it("keeps the results and their scrollable panel out of the Tab order", async () => {
      await openResults();

      const listbox = screen.getByRole("listbox");
      // jsdom has no layout, so it never adds the Tab stop that browsers give a scrollable panel.
      expect(listbox.parentElement).toHaveAttribute("tabindex", "-1");
      for (const option of within(listbox).getAllByRole("option")) {
        expect(option).toHaveAttribute("tabindex", "-1");
      }
    });

    it("closes the panel when Shift+Tab leaves the input", async () => {
      const { user } = await openResults();

      await user.tab({ shift: true });
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });

    it("keeps the panel open when the window loses focus", async () => {
      const { input } = await openResults();

      // Switching to another window blurs the input without a `relatedTarget`.
      fireEvent.blur(input);
      expect(screen.getByRole("listbox")).toBeInTheDocument();
    });

    it("closes the panel on Escape and keeps focus in the input", async () => {
      const { user, input } = await openResults();

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(input).toHaveFocus();
    });

    it("returns focus to the input when Escape is pressed on the results-page link", async () => {
      const { user, input, seeAll } = await openResults();

      await user.tab();
      expect(seeAll).toHaveFocus();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(input).toHaveFocus();
    });

    it("reopens the results on a click or Ctrl+K after Escape", async () => {
      const { user, input } = await openResults();

      await user.keyboard("{Escape}");
      await user.click(input);
      expect(await screen.findByRole("listbox")).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      await user.keyboard("{Control>}k{/Control}");
      expect(await screen.findByRole("listbox")).toBeInTheDocument();
    });

    it("closes the panel on a press next to the suggestion chips", async () => {
      const { user } = await openResults();

      await user.click(screen.getByText("Try:"));
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });

    it("moves through results with the arrow keys and opens one with Enter", async () => {
      const onSelect = vi.fn();
      const { user, input } = await openResults({ onSelect });

      await user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}");
      expect(input).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(onSelect).toHaveBeenCalledExactlyOnceWith("/r/2");
    });

    it("opens a result on a mouse click", async () => {
      const onSelect = vi.fn();
      const { user } = await openResults({ onSelect });

      await user.click(screen.getByRole("option", { name: /\bResult 3\b/ }));
      expect(onSelect).toHaveBeenCalledExactlyOnceWith("/r/3");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });
  });
});
