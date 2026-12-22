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

/* Both apps must behave the same at the Ruby URLs, so they share one suite. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { LegacyApp } from "@/LegacyApp";
import { ThemeProvider } from "@/theme-context";
import { V1App } from "@/v1/V1App";
import { OTLP, RACK, SDK, gemsByName, rubyIndex } from "@/test/ruby-fixtures";

vi.mock("@/hooks/use-ruby-data", () => ({ useRubyIndex: vi.fn(), useRubyGem: vi.fn() }));

import { useRubyGem, useRubyIndex } from "@/hooks/use-ruby-data";

const mockIndex = useRubyIndex as ReturnType<typeof vi.fn>;
const mockGem = useRubyGem as ReturnType<typeof vi.fn>;

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <div data-testid="location">{pathname + search}</div>;
}
const location = () => screen.getByTestId("location").textContent;

beforeEach(() => {
  window.localStorage.clear();
  mockIndex.mockReturnValue({ data: rubyIndex, loading: false, error: null });
  mockGem.mockImplementation((name: string) => ({
    data: gemsByName[name] ?? null,
    loading: false,
    error: null,
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe.each([
  { app: "LegacyApp", App: LegacyApp },
  { app: "V1App", App: V1App },
])("Ruby pages in $app", ({ App }) => {
  async function open(path: string) {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
          <LocationProbe />
        </MemoryRouter>
      </ThemeProvider>
    );
    // A first visit imports its lazy page; flush the import and the suspended transition.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  const main = () => within(screen.getByRole("main"));
  const gemLinksShown = () =>
    main()
      .queryAllByRole("link")
      .map((link) => link.getAttribute("href"))
      .filter((href) => href?.startsWith("/ruby/components/"));

  it("lists every gem by name", async () => {
    await open("/ruby/components");

    expect(screen.getByRole("heading", { level: 1, name: "Ruby components" })).toBeInTheDocument();
    expect(screen.getByText("Showing 3 of 3 gems")).toBeInTheDocument();
    expect(gemLinksShown()).toEqual([OTLP, RACK, SDK].map((n) => `/ruby/components/${n}`));
  });

  it("redirects /ruby to the list", async () => {
    await open("/ruby");

    expect(location()).toBe("/ruby/components");
    expect(screen.getByText("Showing 3 of 3 gems")).toBeInTheDocument();
  });

  it("opens a type-filtered URL", async () => {
    await open("/ruby/components?type=sdk,exporter");

    expect(gemLinksShown()).toEqual([OTLP, SDK].map((n) => `/ruby/components/${n}`));
  });

  it("puts the search in the URL", async () => {
    await open("/ruby/components");

    await userEvent.type(screen.getByPlaceholderText("Search gems…"), "rack");

    await waitFor(() => expect(location()).toBe("/ruby/components?q=rack"));
    expect(gemLinksShown()).toEqual([`/ruby/components/${RACK}`]);
  });

  it("says when nothing matches and when the list fails to load", async () => {
    await open("/ruby/components?q=nothing");
    expect(screen.getByText("No gems match")).toBeInTheDocument();

    cleanup();
    mockIndex.mockReturnValue({ data: null, loading: false, error: new Error("down") });
    await open("/ruby/components");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load Ruby gems");
  });

  it("shows a gem with its links and install command", async () => {
    await open(`/ruby/components/${SDK}`);

    expect(mockGem).toHaveBeenLastCalledWith(SDK, "1.14.0");
    expect(screen.getByRole("heading", { level: 1, name: SDK })).toBeInTheDocument();
    expect(screen.getByText(">= 3.3")).toBeInTheDocument();
    expect(screen.getByText(`bundle add ${SDK}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute(
      "href",
      `https://github.com/open-telemetry/opentelemetry-ruby/tree/${SDK}/v1.14.0/sdk`
    );
    expect(screen.getByRole("link", { name: "API docs" })).toHaveAttribute(
      "href",
      `https://rubydoc.info/gems/${SDK}/1.14.0`
    );
    expect(document.title).toContain(SDK);
  });

  it("shows an older release and links back to the latest without a version", async () => {
    await open(`/ruby/components/${SDK}?version=1.13.0`);

    expect(mockGem).toHaveBeenLastCalledWith(SDK, "1.13.0");
    expect(screen.getByText(`bundle add ${SDK} --version "1.13.0"`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1.14.0" })).toHaveAttribute(
      "href",
      `/ruby/components/${SDK}`
    );
  });

  it("falls back to the latest release for an unknown version and says so", async () => {
    await open(`/ruby/components/${SDK}?version=9.9`);

    expect(mockGem).toHaveBeenLastCalledWith(SDK, "1.14.0");
    expect(
      screen.getByText("Version 9.9 was not found for this gem. Showing 1.14.0.")
    ).toBeInTheDocument();
  });

  it("handles a gem file with only a name", async () => {
    await open(`/ruby/components/${OTLP}`);

    expect(screen.getByText("Not specified")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Source" })).not.toBeInTheDocument();
  });

  it("says when a gem doesn't exist or fails to load", async () => {
    await open("/ruby/components/nope");
    expect(screen.getByRole("alert")).toHaveTextContent("Gem not found");

    cleanup();
    mockGem.mockReturnValue({ data: null, loading: false, error: new Error("down") });
    await open(`/ruby/components/${SDK}`);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this gem");
  });
});
