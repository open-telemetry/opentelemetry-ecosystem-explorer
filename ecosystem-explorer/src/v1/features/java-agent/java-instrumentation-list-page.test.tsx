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
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useInstrumentations, useVersions } from "@/hooks/use-javaagent-data";
import type { InstrumentationListEntry } from "@/types/javaagent";
import { JavaInstrumentationListPageV1 } from "./java-instrumentation-list-page";

vi.mock("@/hooks/use-javaagent-data", () => ({
  useVersions: vi.fn(),
  useInstrumentations: vi.fn(),
}));

const LIST = "/java-agent/instrumentation";

function entry(patch: Partial<InstrumentationListEntry> & { name: string }) {
  return {
    scope: { name: patch.name },
    has_spans: false,
    has_metrics: false,
    _is_custom: false,
    ...patch,
  } satisfies InstrumentationListEntry;
}

const INSTRUMENTATIONS = [
  entry({
    name: "http-client-4.0",
    display_name: "HTTP Client",
    description: "Traces outgoing requests with `http.route`.",
    has_javaagent: true,
    has_spans: true,
    semantic_conventions: ["HTTP_CLIENT_SPANS", "HTTP_CLIENT_METRICS"],
    features: ["CONTEXT_PROPAGATION"],
  }),
  entry({
    name: "jdbc",
    display_name: "JDBC",
    description: "Database calls.",
    has_standalone_library: true,
    has_metrics: true,
    has_events: true,
    semantic_conventions: ["DATABASE_CLIENT_SPANS"],
  }),
  entry({
    name: "kafka-2.6",
    display_name: "Kafka",
    description: "Kafka 2.6 clients.",
    has_javaagent: true,
    has_standalone_library: true,
    has_spans: true,
    has_metrics: true,
    semantic_conventions: ["MESSAGING_SPANS"],
    features: ["CONTEXT_PROPAGATION"],
  }),
  entry({
    name: "kafka-0.11",
    display_name: "Kafka",
    description: "Kafka 0.11 clients.",
    has_javaagent: true,
    has_spans: true,
    semantic_conventions: ["MESSAGING_SPANS"],
  }),
  entry({
    name: "redis-client-3.2",
    has_javaagent: true,
    features: ["CONTROLLER_SPANS"],
  }),
  entry({
    name: "jmx-metrics",
    display_name: "JMX Metrics",
    description: "Reads metrics from JMX.",
    has_javaagent: true,
    has_metrics: true,
    semantic_conventions: ["JVM_RUNTIME_METRICS"],
    _is_custom: true,
  }),
];

function manyEntries(count: number, patch: Partial<InstrumentationListEntry> = {}) {
  return Array.from({ length: count }, (_, i) =>
    entry({ name: `lib-${String(i).padStart(3, "0")}`, ...patch })
  );
}

function mockList(data: InstrumentationListEntry[]) {
  vi.mocked(useInstrumentations).mockImplementation((version) => ({
    data: version ? data : null,
    loading: false,
    error: null,
  }));
}

function LocationProbe() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="location">{decodeURIComponent(pathname + search)}</div>
      <button onClick={() => navigate(-1)}>Test back</button>
    </>
  );
}

function renderPage(search = "", history: string[] = []) {
  return render(
    <MemoryRouter initialEntries={[...history, LIST + search]}>
      <Routes>
        <Route path={LIST} element={<JavaInstrumentationListPageV1 />} />
        <Route path="*" element={<p>Another page</p>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

const location = () => screen.getByTestId("location").textContent;
const releaseSelect = () => screen.getByRole("combobox", { name: "Version" });

/** Raw names of the listed instrumentations in display order, members of closed groups included. */
function names(): string[] {
  return Array.from(document.querySelectorAll(".td-list-page__main a"))
    .map((link) => new URL((link as HTMLAnchorElement).href).pathname)
    .map((path) => path.slice(LIST.length + 1));
}

/** Each checkbox of a filter as its label followed by its count. */
function options(facet: string) {
  return within(screen.getByRole("group", { name: facet }))
    .getAllByRole("checkbox")
    .map((box) => box.closest("label")!.textContent);
}

const ALL = [
  "http-client-4.0",
  "jdbc",
  "kafka-0.11",
  "kafka-2.6",
  "redis-client-3.2",
  "jmx-metrics",
];

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(useVersions).mockReturnValue({
    data: {
      versions: [
        { version: "2.0.0", is_latest: true },
        { version: "1.9.0", is_latest: false },
      ],
    },
    loading: false,
    error: null,
  });
  mockList(INSTRUMENTATIONS);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("JavaInstrumentationListPageV1 release", () => {
  it.each(["", "?version=", "?version=latest"])("opens the latest release for %j", (search) => {
    renderPage(search && `${search}&search=kafka&telemetry=spans`);

    expect(useInstrumentations).toHaveBeenLastCalledWith("2.0.0");
    expect(releaseSelect()).toHaveValue("2.0.0");
    expect(location()).toBe(search ? `${LIST}?search=kafka&telemetry=spans` : LIST);
    expect(screen.getByRole("link", { name: /kafka-2\.6/ })).toHaveAttribute(
      "href",
      `${LIST}/kafka-2.6`
    );
  });

  it.each([
    ["1.9.0", "compact"],
    ["2.0.0", "table"],
  ])("keeps ?version=%s in the URL and on every detail link (%s)", (version, density) => {
    renderPage(`?version=${version}&density=${density}`);

    expect(useInstrumentations).toHaveBeenLastCalledWith(version);
    expect(releaseSelect()).toHaveValue(version);
    expect(location()).toBe(`${LIST}?version=${version}&density=${density}`);
    expect(names()).toEqual(ALL);
    for (const link of document.querySelectorAll(".td-list-page__main a")) {
      expect(link.getAttribute("href")).toMatch(new RegExp(`\\?version=${version}$`));
    }
  });

  it.each(["?version=latest", "?version=9.9.9"])("leaves %s out of the history", async (search) => {
    const user = userEvent.setup();
    renderPage(search, ["/before"]);

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(location()).toBe("/before");
  });

  it.each(["?version=latest", "?version=9.9.9"])(
    "keeps the search box in place when the releases arrive after %s opens",
    async (search) => {
      vi.mocked(useVersions).mockReturnValueOnce({ data: null, loading: true, error: null });
      const user = userEvent.setup();
      renderPage(search);

      const box = screen.getByRole("searchbox", { name: "Search" });
      await user.type(box, "kafka");
      await waitFor(() => expect(location()).not.toContain("version="));

      expect(location()).toContain("search=kafka");
      expect(box).toHaveFocus();
    }
  );

  it("falls back to the latest release for an unknown one and says so until dismissed", async () => {
    const user = userEvent.setup();
    renderPage("?type=library&version=9.9.9");

    expect(location()).toBe(`${LIST}?type=library&redirectedFrom=9.9.9`);
    expect(useInstrumentations).not.toHaveBeenCalledWith("9.9.9");
    const notice = 'Version "9.9.9" was not found. Showing the latest version (2.0.0) instead.';
    expect(screen.getByText(notice)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: /^Events/ }));
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(location()).toBe(`${LIST}?type=library&telemetry=events`);

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(screen.getByRole("checkbox", { name: /^Events/ })).not.toBeChecked();
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
  });

  it("switches release, keeping the filters and dropping the notice and the page", async () => {
    const user = userEvent.setup();
    renderPage("?search=kafka&redirectedFrom=9.9.9&page=1");
    expect(
      within(releaseSelect())
        .getAllByRole("option")
        .map((option) => option.textContent)
    ).toEqual(["2.0.0 (latest)", "1.9.0"]);

    await user.selectOptions(releaseSelect(), "1.9.0");
    expect(location()).toBe(`${LIST}?search=kafka&version=1.9.0`);

    await user.selectOptions(releaseSelect(), "2.0.0");
    expect(location()).toBe(`${LIST}?search=kafka`);

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(releaseSelect()).toHaveValue("1.9.0");
  });
});

describe("JavaInstrumentationListPageV1 filters", () => {
  it.each([
    ["search=KAFKA", ["kafka-0.11", "kafka-2.6"]],
    ["search=http-client", ["http-client-4.0"]],
    ["search=Redis Client", ["redis-client-3.2"]],
    ["search=database", ["jdbc"]],
    ["search=jdbc ", []],
    ["telemetry=spans", ["http-client-4.0", "kafka-0.11", "kafka-2.6"]],
    ["telemetry=metrics", ["jdbc", "kafka-2.6", "jmx-metrics"]],
    ["telemetry=events", ["jdbc"]],
    ["telemetry=spans,metrics", ["kafka-2.6"]],
    ["telemetry=logs", ALL],
    ["type=javaagent", ALL.filter((name) => name !== "jdbc")],
    ["type=library", ["jdbc", "kafka-2.6"]],
    ["type=javaagent,library", ["kafka-2.6"]],
    ["type=standalone", ALL],
    ["semantic=HTTP_CLIENT_SPANS", ["http-client-4.0"]],
    ["semantic=HTTP_CLIENT_SPANS,DATABASE_CLIENT_SPANS", ["http-client-4.0", "jdbc"]],
    [
      "features=CONTEXT_PROPAGATION,CONTROLLER_SPANS",
      ["http-client-4.0", "kafka-2.6", "redis-client-3.2"],
    ],
    ["semantic=MESSAGING_SPANS&features=CONTEXT_PROPAGATION", ["kafka-2.6"]],
    [
      "search=client&telemetry=spans&type=javaagent",
      ["http-client-4.0", "kafka-0.11", "kafka-2.6"],
    ],
  ])("applies ?%s", (query, expected) => {
    renderPage(`?${query}`);

    expect(names()).toEqual(expected);
    expect(
      screen.getByText(`Showing ${expected.length} of ${expected.length} (6 total)`)
    ).toBeInTheDocument();
  });

  it("offers the release's conventions and features by label, with what each would leave", () => {
    renderPage("?telemetry=metrics&semantic=DATABASE_CLIENT_SPANS");

    expect(options("Telemetry")).toEqual(["Spans0", "Metrics1", "Events1"]);
    expect(options("Type")).toEqual(["Java Agent0", "Standalone1"]);
    expect(options("Semantic Conventions")).toEqual([
      "Database Client Spans1",
      "HTTP Client Metrics0",
      "HTTP Client Spans0",
      "JVM_RUNTIME_METRICS1",
      "Messaging Spans1",
    ]);
    expect(options("Features")).toEqual(["Context Propagation0", "Controller Spans0"]);

    expect(screen.getByRole("checkbox", { name: /^Java Agent/ })).toHaveAccessibleDescription(
      /^Standard instrumentation that runs alongside/
    );
    expect(screen.getByRole("checkbox", { name: /^Standalone/ })).toHaveAccessibleDescription(
      /^Standalone libraries are installed manually/
    );
  });

  it("keeps every option of the release under a search, with counts within it", () => {
    renderPage("?search=kafka&telemetry=metrics");

    expect(options("Telemetry")).toEqual(["Spans1", "Metrics1", "Events0"]);
    expect(options("Semantic Conventions")).toHaveLength(5);
    expect(options("Features")).toHaveLength(2);
  });

  it.each([
    ["Spans", "telemetry=spans"],
    ["Metrics", "telemetry=metrics"],
    ["Events", "telemetry=events"],
    ["Java Agent", "type=javaagent"],
    ["Standalone", "type=library"],
    ["Messaging Spans", "semantic=MESSAGING_SPANS"],
    ["Context Propagation", "features=CONTEXT_PROPAGATION"],
  ])("writes the %s checkbox to the URL, and Back clears it", async (label, param) => {
    const user = userEvent.setup();
    renderPage("?page=1&other=kept");

    const box = () => screen.getByRole("checkbox", { name: new RegExp(`^${label}`) });
    await user.click(box());
    expect(location()).toBe(`${LIST}?other=kept&${param}`);
    expect(box()).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(box()).not.toBeChecked();
  });

  it("writes typing to the URL without a history entry per keystroke", async () => {
    const user = userEvent.setup();
    renderPage("?page=1", ["/before"]);

    await user.type(screen.getByRole("searchbox", { name: "Search" }), "kafka");
    await waitFor(() => expect(location()).toBe(`${LIST}?search=kafka`));
    expect(names()).toEqual(["kafka-0.11", "kafka-2.6"]);

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(location()).toBe("/before");
  });

  it("shows a chip per filter, raw values included, and removes them one by one", async () => {
    const user = userEvent.setup();
    renderPage(
      "?search=x&telemetry=spans&type=library&semantic=GONE,MESSAGING_SPANS&features=GONE&page=1"
    );
    const box = screen.getByPlaceholderText("Search instrumentations...");
    expect(box).toHaveValue("x");

    const chips = within(screen.getByLabelText("Active filters"));
    expect(chips.getAllByRole("button").map((chip) => chip.textContent)).toEqual([
      "Search: x",
      "Telemetry: Spans",
      "Type: Standalone",
      "Semantic Conventions: GONE",
      "Semantic Conventions: Messaging Spans",
      "Features: GONE",
      "Clear all",
    ]);

    await user.click(chips.getByRole("button", { name: /Search: x/ }));
    expect(box).toHaveValue("");
    expect(location()).not.toContain("page=");

    await user.click(chips.getByRole("button", { name: /Semantic Conventions: GONE/ }));
    expect(location()).toBe(
      `${LIST}?telemetry=spans&type=library&semantic=MESSAGING_SPANS&features=GONE`
    );
  });

  it.each(["Clear all", "Clear all filters"])(
    "%s keeps the release and density and cancels a pending search",
    (button) => {
      vi.useFakeTimers();
      try {
        renderPage(
          "?version=1.9.0&density=cards&page=1&telemetry=events&type=javaagent&semantic=GONE&features=GONE"
        );
        const search = () => screen.getByRole("searchbox", { name: "Search" });
        fireEvent.change(search(), { target: { value: "kafka" } });
        fireEvent.click(screen.getByRole("button", { name: button }));
        act(() => {
          vi.advanceTimersByTime(300);
        });

        expect(location()).toBe(`${LIST}?version=1.9.0&density=cards`);
        expect(search()).toHaveValue("");
        expect(screen.queryByLabelText("Active filters")).not.toBeInTheDocument();
        expect(names()).toEqual(ALL);
      } finally {
        vi.useRealTimers();
      }
    }
  );

  it("opens the filters as a drawer on a narrow screen and closes it with Escape", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      () =>
        ({
          matches: false,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList
    );
    const user = userEvent.setup();
    renderPage("?telemetry=spans&type=library");

    const toggle = screen.getByRole("button", { name: "Open filters, 2 active" });
    expect(toggle).toHaveTextContent("Filters 2");
    await user.click(toggle);
    const drawer = screen.getByRole("dialog", { name: "Filters" });
    expect(within(drawer).getByRole("checkbox", { name: /^Standalone/ })).toBeChecked();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("JavaInstrumentationListPageV1 entries", () => {
  it.each(["compact", "cards"])("shows each field and link in the %s view", (density) => {
    renderPage(
      `?density=${density}&semantic=HTTP_CLIENT_SPANS,MESSAGING_SPANS&features=CONTEXT_PROPAGATION`
    );

    const link = screen.getByRole("link", { name: /^HTTP Client/ });
    expect(link).toHaveAttribute("href", `${LIST}/http-client-4.0`);
    expect(within(link).getByText("http-client-4.0")).toBeInTheDocument();
    expect(within(link).getByText("http.route").tagName).toBe("CODE");
    expect(within(link).getByText("Agent")).toHaveAttribute(
      "title",
      expect.stringContaining("Java agent")
    );
    expect(within(link).getByText("Spans")).toHaveAttribute(
      "title",
      expect.stringContaining("span")
    );
    expect(within(link).queryByText("Library")).not.toBeInTheDocument();
    expect(within(link).queryByText("Metrics")).not.toBeInTheDocument();
    // What's picked in the filters stands out from the entry's other labels.
    expect(within(link).getByText("HTTP Client Spans")).toHaveClass("td-pill--info");
    expect(within(link).getByText("HTTP Client Metrics")).toHaveClass("td-pill--neutral");
    expect(within(link).getByText("Context Propagation")).toHaveClass("td-pill--info");
  });

  it.each(["compact", "cards"])(
    "folds a shared display name into one %s entry",
    async (density) => {
      const user = userEvent.setup();
      renderPage(`?density=${density}`);

      const group = screen.getByText("Kafka").closest("details")!;
      const summary = group.querySelector("summary")!;
      expect(group.open).toBe(false);
      expect(within(summary).getByText("2 versions")).toBeInTheDocument();
      expect(within(summary).getByText("Kafka 0.11 clients.")).toBeInTheDocument();
      for (const badge of ["Agent", "Library", "Spans", "Metrics"]) {
        expect(within(summary).getByText(badge)).toBeInTheDocument();
      }
      expect(within(summary).queryByText("Messaging Spans")).not.toBeInTheDocument();

      await user.click(summary);
      expect(group.open).toBe(true);
      const [older, newer] = within(group).getAllByRole("link");
      expect(older).toHaveAttribute("href", `${LIST}/kafka-0.11`);
      expect(within(older).getByText("Kafka 0.11 clients.")).toBeInTheDocument();
      expect(within(older).queryByText("Library")).not.toBeInTheDocument();
      expect(newer).toHaveAttribute("href", `${LIST}/kafka-2.6`);
      expect(within(newer).getByText("Library")).toBeInTheDocument();
      expect(within(newer).getByText("Messaging Spans")).toBeInTheDocument();
    }
  );

  it("gives every instrumentation its own table row", () => {
    renderPage("?density=table");

    const cells = (name: RegExp) =>
      within(screen.getByRole("row", { name }))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(
      screen
        .getAllByRole("columnheader")
        .slice(0, 5)
        .map((th) => th.textContent)
    ).toEqual(["Name", "Type", "Telemetry", "Semantic Conventions", "Features"]);
    expect(cells(/kafka-2\.6/)).toEqual([
      "Kafkakafka-2.6",
      "Agent, Library",
      "Spans, Metrics",
      "Messaging Spans",
      "Context Propagation",
    ]);
    expect(cells(/jdbc/)).toEqual([
      "JDBCjdbc",
      "Library",
      "Metrics, Events",
      "Database Client Spans",
      "—",
    ]);
    expect(cells(/redis-client/)).toEqual([
      "Redis Clientredis-client-3.2",
      "Agent",
      "—",
      "—",
      "Controller Spans",
    ]);
    expect(names()).toEqual(ALL);
  });

  it.each([
    ["compact", ".td-row"],
    ["cards", ".td-card"],
    ["table", ".td-table"],
  ])("lists custom ones last in the %s view", (density, view) => {
    renderPage(`?density=${density}`);

    const section = screen.getByRole("region", { name: "Custom Instrumentations" });
    expect(section.querySelector(view)).not.toBeNull();
    expect(within(section).getByText(/^Non-library instrumentations/)).toBeInTheDocument();
    expect(within(section).getByText("JVM_RUNTIME_METRICS")).toBeInTheDocument();
    expect(within(section).getAllByRole("link")).toHaveLength(1);
    expect(names().at(-1)).toBe("jmx-metrics");
  });

  it("pages at 60 entries, custom ones after the last library entry", async () => {
    const user = userEvent.setup();
    mockList([...manyEntries(61), ...manyEntries(1, { name: "annotations", _is_custom: true })]);
    renderPage("?version=1.9.0");

    expect(names()).toHaveLength(60);
    expect(screen.queryByRole("region", { name: "Custom Instrumentations" })).toBeNull();
    expect(screen.getByText("Showing 60 of 62 (62 total)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(location()).toBe(`${LIST}?version=1.9.0&page=2`);
    expect(names()).toEqual(["lib-060", "annotations"]);

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(names()).toHaveLength(60);

    await user.click(screen.getByRole("button", { name: "Next page" }));
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(location()).toBe(`${LIST}?version=1.9.0`);
  });

  it("opens the last page for a page past the end", () => {
    mockList(manyEntries(61));
    renderPage("?page=9");

    expect(names()).toEqual(["lib-060"]);
  });
});

describe("JavaInstrumentationListPageV1 density", () => {
  it("remembers a choice, keeps the page, and gives Back the earlier view", async () => {
    const user = userEvent.setup();
    mockList(manyEntries(61));
    renderPage("?page=2");
    expect(document.querySelector(".td-list--compact")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Table" }));
    expect(location()).toBe(`${LIST}?page=2&density=table`);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(window.localStorage.getItem("explorer:listDensity")).toBe("table");

    await user.click(screen.getByRole("button", { name: "Test back" }));
    expect(document.querySelector(".td-list--compact")).not.toBeNull();
  });

  it("opens in the remembered view unless the link names one, and can go back to compact", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("explorer:listDensity", "cards");
    renderPage();
    expect(document.querySelector(".td-list--cards")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Compact" }));
    expect(document.querySelector(".td-list--compact")).not.toBeNull();
    expect(location()).toBe(`${LIST}?density=compact`);

    cleanup();
    window.localStorage.setItem("explorer:listDensity", "cards");
    renderPage("?density=compact");
    expect(document.querySelector(".td-list--compact")).not.toBeNull();
  });

  it.each(["link", "saved choice"])("opens compact for an unknown density in the %s", (source) => {
    if (source === "saved choice") window.localStorage.setItem("explorer:listDensity", "grid");
    renderPage(source === "link" ? "?density=grid" : "");

    expect(document.querySelector(".td-list--compact")).not.toBeNull();
  });
});

describe("JavaInstrumentationListPageV1 states", () => {
  it("sets the page's title, breadcrumb and heading", () => {
    renderPage();

    expect(document.title).toContain("Java Agent Instrumentations");
    expect(
      screen.getByRole("heading", { level: 1, name: "Java Agent Instrumentations" })
    ).toBeInTheDocument();
    const crumbs = within(screen.getByRole("navigation", { name: /breadcrumb/i }));
    expect(crumbs.getByRole("link", { name: "Explorer" })).toHaveAttribute("href", "/");
    expect(crumbs.getByRole("link", { name: "Java Agent" })).toHaveAttribute("href", "/java-agent");
    expect(crumbs.getByText("Instrumentations")).toHaveAttribute("aria-current", "page");
  });

  it("shows loading until the releases are in", () => {
    vi.mocked(useVersions).mockReturnValue({ data: null, loading: true, error: null });
    renderPage("?version=9.9.9");

    expect(screen.getAllByText("Loading instrumentations...")).toHaveLength(2);
    expect(releaseSelect()).toBeDisabled();
    expect(useInstrumentations).toHaveBeenLastCalledWith("");
    expect(location()).toBe(`${LIST}?version=9.9.9`);
  });

  it("shows loading, not an empty list, until the release's list is in", () => {
    vi.mocked(useInstrumentations).mockReturnValue({ data: null, loading: true, error: null });
    renderPage();

    expect(screen.getAllByText("Loading instrumentations...")).toHaveLength(2);
    expect(
      screen.queryByText("No instrumentations found matching your filters.")
    ).not.toBeInTheDocument();
  });

  it.each([
    ["the releases", useVersions],
    ["the list", useInstrumentations],
  ])("shows an error when %s fail to load, without a count", (_, hook) => {
    vi.mocked(hook).mockReturnValue({ data: null, loading: false, error: new Error("offline") });
    renderPage();

    const alert = within(screen.getByRole("alert"));
    expect(alert.getByText("Error loading data")).toBeInTheDocument();
    expect(alert.queryByText("offline")).not.toBeInTheDocument();
    expect(alert.getByText("Please try refreshing the page.")).toBeInTheDocument();
    expect(screen.queryByText(/Showing \d/)).not.toBeInTheDocument();
    expect(screen.queryByText("Loading instrumentations...")).not.toBeInTheDocument();
  });

  it("shows an empty state that can clear the filters", async () => {
    const user = userEvent.setup();
    renderPage("?search=nothing-like-this");

    expect(
      screen.getByText("No instrumentations found matching your filters.")
    ).toBeInTheDocument();
    expect(screen.getByText("Try adjusting your search or filter criteria")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(names()).toEqual(ALL);
  });
});
