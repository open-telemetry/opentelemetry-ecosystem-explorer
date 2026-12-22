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
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import userEvent from "@testing-library/user-event";
import * as v1Preview from "@/lib/v1-preview";
import { pythonIndex } from "@/test/python-fixtures";
import { rubyIndex } from "@/test/ruby-fixtures";
import { AboutPage } from "./about-page";

const SAMPLE_JAVA_AGENT_STATS = { version_count: 5, library_count: 263 };
const SAMPLE_COLLECTOR_STATS = { version_count: 7, component_count: 271 };
const PYTHON_INDEX_URL = "/data/python/index.json";
const JAVASCRIPT_INDEX_URL = "/data/javascript/index.json";
const SAMPLE_DATA = {
  "/data/javaagent/ecosystem-stats.json": { ok: true, body: SAMPLE_JAVA_AGENT_STATS },
  "/data/collector/ecosystem-stats.json": { ok: true, body: SAMPLE_COLLECTOR_STATS },
  [PYTHON_INDEX_URL]: { ok: true, body: pythonIndex },
  "/data/ruby/index.json": { ok: true, body: rubyIndex },
  [JAVASCRIPT_INDEX_URL]: {
    ok: true,
    body: { ecosystem: "javascript", packages: [{ name: "instrumentation-express" }] },
  },
};

function stubFetch(byUrl: Record<string, { ok: boolean; status?: number; body?: unknown }>) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const response = byUrl[url];
      if (!response) throw new Error(`Unexpected fetch to ${url}`);
      return Promise.resolve({
        ok: response.ok,
        status: response.status ?? 200,
        json: async () => response.body,
      });
    })
  );
}

describe("AboutPage", () => {
  beforeEach(() => {
    stubFetch(SAMPLE_DATA);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function renderAboutPage(showJavascript = false) {
    render(
      <MemoryRouter>
        <AboutPage showJavascript={showJavascript} />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.queryAllByText(/^Loading /)).toHaveLength(0));
  }

  it("renders the page heading", async () => {
    await renderAboutPage();

    expect(screen.getByRole("heading", { name: "About", level: 1 })).toBeInTheDocument();
  });

  it("renders the Goals section", async () => {
    await renderAboutPage();

    expect(screen.getByRole("heading", { name: "Goals" })).toBeInTheDocument();
  });

  it("renders the Get Involved section with links", async () => {
    await renderAboutPage();

    expect(screen.getByRole("heading", { name: "Get Involved" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /source code/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /report a bug/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /request a feature/i })).toBeInTheDocument();
  });

  it("renders the Contributing section", async () => {
    await renderAboutPage();

    expect(screen.getByRole("heading", { name: "Contributing" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /contributing guide/i })).toBeInTheDocument();
  });

  it("underlines inline body links so they don't rely on color alone", async () => {
    await renderAboutPage();

    for (const name of ["OpenTelemetry", /contributing guide/i, "#otel-ecosystem-explorer"]) {
      expect(screen.getByRole("link", { name })).toHaveClass("underline");
    }
  });

  it("source code link points to the GitHub repo", async () => {
    await renderAboutPage();

    const link = screen.getByRole("link", { name: /source code/i });
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer"
    );
  });

  describe("Ecosystems section", () => {
    it("keeps the Python loading message in place when its count arrives", async () => {
      render(
        <MemoryRouter>
          <AboutPage />
        </MemoryRouter>
      );

      expect(screen.getByRole("heading", { name: "Ecosystems" })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Loading ecosystem stats");
      const status = screen.getByText(/Loading Python package count/);
      expect(status).toHaveAttribute("aria-live", "polite");
      expect(await screen.findByText("3 instrumentation packages")).toBe(status);
    });

    it("renders current ecosystem stats and links to the Python catalog and conventions reference", async () => {
      await renderAboutPage();

      expect(screen.getByText("5 Versions")).toBeInTheDocument();
      expect(screen.getByText("263 instrumentation libraries")).toBeInTheDocument();
      expect(screen.getByText("7 Versions")).toBeInTheDocument();
      expect(screen.getByText("271 Components")).toBeInTheDocument();
      const pythonHeading = screen.getByRole("heading", {
        name: "Python instrumentation",
        level: 3,
      });
      expect(within(pythonHeading).getByRole("link")).toHaveAttribute(
        "href",
        "/python/instrumentation"
      );
      expect(screen.getByText("3 instrumentation packages")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Semantic Conventions" })).toHaveAttribute(
        "href",
        "/semantic-conventions"
      );
      expect(
        screen.queryByRole("link", { name: /JavaScript instrumentation/ })
      ).not.toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalledWith(JAVASCRIPT_INDEX_URL);
    });

    it("shows the JavaScript catalog and package count when its route is available", async () => {
      await renderAboutPage(true);

      expect(screen.getByRole("link", { name: "JavaScript instrumentation" })).toHaveAttribute(
        "href",
        "/javascript/instrumentation"
      );
      expect(screen.getByText("1 instrumentation package")).toBeInTheDocument();
    });

    it("links to the Ruby components with a gem count", async () => {
      await renderAboutPage();

      expect(screen.getByRole("link", { name: "Ruby components" })).toHaveAttribute(
        "href",
        "/ruby/components"
      );
      expect(screen.getByText("3 gems")).toBeInTheDocument();
    });

    it("displays zero for a loaded but empty index", async () => {
      stubFetch({ ...SAMPLE_DATA, [PYTHON_INDEX_URL]: { ok: true, body: { packages: [] } } });
      await renderAboutPage();

      expect(screen.getByText("0 instrumentation packages")).toBeInTheDocument();
    });

    it("keeps the Python catalog link and existing stats when its index fails to load", async () => {
      stubFetch({ ...SAMPLE_DATA, [PYTHON_INDEX_URL]: { ok: false, status: 404 } });
      await renderAboutPage();

      expect(screen.getByText(/couldn't load the Python package count/)).toHaveAttribute(
        "aria-live",
        "polite"
      );
      expect(screen.getByRole("link", { name: "Python instrumentation" })).toBeInTheDocument();
      expect(screen.getByText("263 instrumentation libraries")).toBeInTheDocument();
      expect(screen.getByText("271 Components")).toBeInTheDocument();
    });

    it("renders an error state when a stats fetch fails", async () => {
      stubFetch({
        ...SAMPLE_DATA,
        "/data/collector/ecosystem-stats.json": { ok: false, status: 500 },
      });

      render(
        <MemoryRouter>
          <AboutPage />
        </MemoryRouter>
      );

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("couldn't load ecosystem stats")
      );
      expect(await screen.findByText("3 instrumentation packages")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Semantic Conventions" })).toBeInTheDocument();
    });
  });

  describe("V1 preview toggle", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      window.localStorage.clear();
    });

    function renderAbout() {
      render(
        <MemoryRouter>
          <AboutPage />
        </MemoryRouter>
      );
    }

    it("opts into the preview on builds without the V1 flag", async () => {
      vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "");
      const setV1Preview = vi.spyOn(v1Preview, "setV1Preview").mockImplementation(() => {});
      renderAbout();

      const toggle = screen.getByRole("button", { name: "Preview the redesign" });
      expect(toggle).toHaveAttribute("aria-pressed", "false");
      await userEvent.click(toggle);

      expect(setV1Preview).toHaveBeenCalledWith(true);
    });

    it("turns the preview off when it is on", async () => {
      vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "");
      window.localStorage.setItem("explorer-v1-preview", "on");
      const setV1Preview = vi.spyOn(v1Preview, "setV1Preview").mockImplementation(() => {});
      renderAbout();

      const toggle = screen.getByRole("button", { name: "Preview the redesign" });
      expect(toggle).toHaveAttribute("aria-pressed", "true");
      await userEvent.click(toggle);

      expect(setV1Preview).toHaveBeenCalledWith(false);
    });

    it("is hidden on V1 builds", () => {
      vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "true");
      renderAbout();

      expect(screen.queryByRole("button", { name: "Preview the redesign" })).toBeNull();
    });
  });
});
