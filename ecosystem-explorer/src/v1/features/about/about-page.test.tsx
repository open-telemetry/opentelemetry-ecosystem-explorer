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
import userEvent from "@testing-library/user-event";
import i18n from "i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useEcosystemStats } from "@/hooks/use-ecosystem-stats";
import { useJavascriptIndex } from "@/hooks/use-javascript-data";
import { usePythonIndex } from "@/hooks/use-python-data";
import * as v1Preview from "@/lib/v1-preview";
import { pythonIndex } from "@/test/python-fixtures";
import type { JavascriptIndex } from "@/types/javascript";
import aboutEs from "../../../../public/locales/es/about.json";
import { AboutPageV1 } from "./about-page";

vi.mock("@/hooks/use-ecosystem-stats", () => ({ useEcosystemStats: vi.fn() }));
vi.mock("@/hooks/use-python-data", () => ({ usePythonIndex: vi.fn() }));
vi.mock("@/hooks/use-javascript-data", () => ({ useJavascriptIndex: vi.fn() }));

const REPO_URL = "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer";

const javascriptIndex: JavascriptIndex = {
  ecosystem: "javascript",
  packages: [
    {
      name: "instrumentation-express",
      npm_package: "@opentelemetry/instrumentation-express",
      description: "Express instrumentation.",
      in_auto_instrumentations_node: true,
      version: "0.74.0",
      releases: [{ version: "0.74.0", hash: "e8c" }],
    },
  ],
};

const loaded = <T,>(data: T) => ({ data, loading: false, error: null });
const failed = { data: null, loading: false, error: new Error("boom") };
const pending = { data: null, loading: true, error: null };

function renderAbout() {
  return render(
    <MemoryRouter initialEntries={["/about"]}>
      <AboutPageV1 />
    </MemoryRouter>
  );
}

describe("AboutPageV1", () => {
  beforeEach(() => {
    vi.mocked(useEcosystemStats).mockReturnValue(
      loaded({
        javaAgent: { version_count: 5, library_count: 263 },
        collector: { version_count: 1, component_count: 271 },
      })
    );
    vi.mocked(usePythonIndex).mockReturnValue(loaded(pythonIndex));
    vi.mocked(useJavascriptIndex).mockReturnValue(loaded(javascriptIndex));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    window.localStorage.clear();
    window.location.hash = "";
  });

  it("renders one h1 and the sections in order", () => {
    renderAbout();

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "About the Ecosystem Explorer"
    );
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "What it is",
      "Why it exists",
      "What you can explore",
      "Where the information comes from",
      "What's still ahead",
      "Get involved",
    ]);
  });

  it("links the in-page nav to every labelled section", () => {
    const { container } = renderAbout();

    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(nav).getAllByRole("link");
    const sections = [...container.querySelectorAll("section")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      sections.map((section) => `#${section.id}`)
    );
    for (const link of links) {
      expect(screen.getByRole("region", { name: link.textContent! })).toHaveAttribute(
        "id",
        link.getAttribute("href")!.slice(1)
      );
    }
  });

  it("scrolls to the section in the URL on a direct visit, but not on a later mount", async () => {
    // The page scrolls once per document load; a fresh module stands in for that.
    vi.resetModules();
    const { AboutPageV1: FreshAboutPage } = await import("./about-page");
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
    window.location.hash = "#ahead";
    const tree = (
      <MemoryRouter>
        <FreshAboutPage />
      </MemoryRouter>
    );
    const first = render(tree);

    expect(scrollIntoView.mock.instances).toEqual([document.getElementById("ahead")]);

    first.unmount();
    render(tree);

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("links to the explorer routes and shows the live counts", () => {
    renderAbout();

    const cards = [
      [/^Java Agent.*5 versions, 263 instrumentation libraries$/, "/java-agent"],
      [/^Collector.*1 version, 271 components$/, "/collector"],
      [/^Python.*3 packages$/, "/python/instrumentation"],
      [/^JavaScript.*1 package$/, "/javascript/instrumentation"],
      [/^Semantic Conventions.*Release timeline$/, "/semantic-conventions"],
    ] as const;
    for (const [name, href] of cards) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).not.toHaveAttribute("target");
    }
  });

  it("opens external links in a new tab", () => {
    renderAbout();

    const hrefs = {
      "conformance project": "https://github.com/open-telemetry/semantic-conventions-conformance",
      "OpenTelemetry Weaver": "https://github.com/open-telemetry/weaver",
      "Read the full post":
        "https://opentelemetry.io/blog/2026/exploring-instrumentation-ecosystem/",
      "Source code": REPO_URL,
      "Report a bug": `${REPO_URL}/issues/new?labels=bug`,
      "Request a feature": `${REPO_URL}/issues/new?labels=enhancement`,
      "Contributing guide": `${REPO_URL}/blob/main/CONTRIBUTING.md`,
      "#otel-ecosystem-explorer": "https://cloud-native.slack.com/archives/C09N6DDGSPQ",
    };
    for (const [name, href] of Object.entries(hrefs)) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it.each([
    ["loading", pending],
    ["failed", failed],
  ])("keeps the links, without numbers, when the counts are %s", (_state, state) => {
    vi.mocked(useEcosystemStats).mockReturnValue(state);
    vi.mocked(usePythonIndex).mockReturnValue(state);
    vi.mocked(useJavascriptIndex).mockReturnValue(state);
    const { container } = renderAbout();

    const cards = [
      [/^Java Agent.*Versions and instrumentation libraries$/, "/java-agent"],
      [/^Collector.*Versions and components$/, "/collector"],
      [/^Python.*Package catalogue$/, "/python/instrumentation"],
      [/^JavaScript.*Package catalogue$/, "/javascript/instrumentation"],
    ] as const;
    for (const [name, href] of cards) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    expect(container.textContent).not.toMatch(/\d/);
  });

  it("still shows the counts that loaded when another one fails", () => {
    vi.mocked(useEcosystemStats).mockReturnValue(failed);
    renderAbout();

    expect(screen.getByRole("link", { name: /^Python.*3 packages$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^JavaScript.*1 package$/ })).toBeInTheDocument();
  });

  it("sets the About metadata", async () => {
    renderAbout();
    await waitFor(() => expect(document.title).toMatch(/^About/));
  });

  it("renders in Spanish when the language is switched", async () => {
    i18n.addResourceBundle("es", "about", aboutEs, true, true);
    await i18n.changeLanguage("es");

    try {
      renderAbout();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Acerca del Ecosystem Explorer"
      );
      expect(screen.getByRole("link", { name: /^Python.*3 paquetes$/ })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  describe("V1 preview toggle", () => {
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

    it("reports the preview as not pressed when it is off", async () => {
      vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "");
      const setV1Preview = vi.spyOn(v1Preview, "setV1Preview").mockImplementation(() => {});
      renderAbout();

      const toggle = screen.getByRole("button", { name: "Preview the redesign" });
      expect(toggle).toHaveAttribute("aria-pressed", "false");
      await userEvent.click(toggle);

      expect(setV1Preview).toHaveBeenCalledWith(true);
    });

    it("is hidden on V1 builds", () => {
      vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "true");
      renderAbout();

      expect(screen.queryByRole("button", { name: "Preview the redesign" })).toBeNull();
    });
  });
});
