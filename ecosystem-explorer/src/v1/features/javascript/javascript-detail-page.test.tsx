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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { DataState } from "@/hooks/data-state";
import type {
  JavascriptIndex,
  JavascriptPackage,
  JavascriptPackageConformance,
} from "@/types/javascript";
import detailEs from "../../../../public/locales/es/detail.json";
import javascriptEn from "../../../../public/locales/en/javascript.json";
import javascriptEs from "../../../../public/locales/es/javascript.json";
import { JavascriptDetailPageV1 } from "./javascript-detail-page";

const useJavascriptIndexMock = vi.fn<() => DataState<JavascriptIndex>>();
const useJavascriptPackageMock =
  vi.fn<(name: string, version: string | undefined) => DataState<JavascriptPackage>>();
let conformanceFixture: DataState<JavascriptPackageConformance>;

vi.mock("@/hooks/use-javascript-data", () => ({
  useJavascriptConformance: () => conformanceFixture,
  useJavascriptIndex: () => useJavascriptIndexMock(),
  useJavascriptPackage: (name: string, version?: string) => useJavascriptPackageMock(name, version),
}));

const INDEX: JavascriptIndex = {
  ecosystem: "javascript",
  packages: [
    {
      name: "browser-instrumentation",
      npm_package: "@opentelemetry/browser-instrumentation",
      description: "OpenTelemetry browser instrumentations.",
      in_auto_instrumentations_node: false,
      platform: "browser",
      module_names: ["console", "errors", "web-vitals"],
      version: "0.13.0",
      releases: [
        { version: "0.13.0", hash: "latesthash" },
        { version: "0.12.1", hash: "latesthash" },
        { version: "0.2.0", hash: "oldhash" },
      ],
    },
    {
      name: "instrumentation-express",
      npm_package: "@opentelemetry/instrumentation-express",
      description: "OpenTelemetry instrumentation for `express` http web application framework",
      in_auto_instrumentations_node: true,
      version: "0.74.0",
      releases: [
        { version: "0.74.0", hash: "e8c" },
        { version: "0.73.0", hash: "e8c" },
      ],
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
          source_url:
            "https://github.com/open-telemetry/opentelemetry-browser/tree/main/packages/instrumentation/src/navigation",
          reference_url: "https://github.com/open-telemetry/opentelemetry-browser/issues/238",
          note: "Successor for browser navigation instrumentation.",
        },
        {
          npm_package: "@opentelemetry/sdk-trace-web",
          source_url: "javascript:alert(1)",
          reference_url: "data:text/html,<script>alert(1)</script>",
          note: "Not catalogued here.",
        },
      ],
      version: "0.20.0",
      releases: [{ version: "0.20.0", hash: "68a" }],
    },
  ],
};

const EXPRESS: JavascriptPackage = {
  name: "instrumentation-express",
  npm_package: "@opentelemetry/instrumentation-express",
  description: "OpenTelemetry instrumentation for `express` http web application framework",
  repository: "open-telemetry/opentelemetry-js-contrib",
  source_path: "packages/instrumentation-express",
  node_engine: ">=22.15.0",
  in_auto_instrumentations_node: true,
  supported_versions: [{ package: "express", version_range: ">=4.0.0 <6", source: "README.md" }],
  tested_versions: [
    { package: "express", range: ">=4.16.2 <6", source: ".tav.yml", mode: "latest-minors" },
  ],
};

const module = (name: string) => ({
  name,
  import_path: `@opentelemetry/browser-instrumentation/experimental/${name}`,
  source_path: `packages/instrumentation/src/${name}`,
  scope_name: `@opentelemetry/browser-instrumentation/${name}`,
});

const BROWSER_LATEST: JavascriptPackage = {
  name: "browser-instrumentation",
  npm_package: "@opentelemetry/browser-instrumentation",
  description: "OpenTelemetry browser instrumentations.",
  repository: "open-telemetry/opentelemetry-browser",
  source_path: "packages/instrumentation",
  platform: "browser",
  modules: [module("console"), module("errors"), module("web-vitals")],
};

const BROWSER_OLD: JavascriptPackage = {
  ...BROWSER_LATEST,
  modules: [module("web-vitals")],
};

const NAVIGATION: JavascriptPackage = {
  name: "instrumentation-browser-navigation",
  npm_package: "@opentelemetry/instrumentation-browser-navigation",
  repository: "open-telemetry/opentelemetry-js-contrib",
  source_path: "packages/instrumentation-browser-navigation",
  node_engine: ">=22.15.0",
  platform: "browser",
  in_auto_instrumentations_node: false,
  supported_versions: [],
  tested_versions: [],
};

const CONFORMANCE: JavascriptPackageConformance = {
  name: "browser-instrumentation",
  npm_package: "@opentelemetry/browser-instrumentation",
  package_version: null,
  source: {
    repository: "open-telemetry/semantic-conventions-conformance",
    revision: "8ab2635b4dfbf3470016f2a4fcb85c35f7630565",
    report_path: "docs/data/conformance.json",
    digest: "sha256:abc",
    schema_version: 1,
  },
  registry: { repository: "open-telemetry/semantic-conventions", ref: "v1.45.0", dir: "model" },
  target: {
    id: "browser/js/chrome/opentelemetry-browser-instrumentation",
    path: "scenarios/browser/js/chrome/opentelemetry-browser-instrumentation",
    domain: "browser",
    language: "js",
    instrumented_library: "chrome",
    runner: "http-conformance",
    scenario_classes: ["console", "errors", "web_vitals"],
    summary: {
      findings: 1,
      required: { declared: 4, emitted: 4 },
      recommended: { declared: 4, emitted: 3 },
    },
    signals: [
      {
        name: "exception",
        type: "event",
        coverage: { recommended: { declared: 2, emitted: 1 } },
        emitted: ["exception.message", "exception.type"],
        missing: ["exception.escaped"],
      },
    ],
    findings: [
      {
        id: "missing_event",
        signal_type: "log",
        signal_name: "browser.console",
        message: "Event 'browser.console' does not exist in the registry.",
      },
    ],
  },
};

const PACKAGES: Record<string, JavascriptPackage> = {
  "instrumentation-express@0.74.0": EXPRESS,
  "instrumentation-express@0.73.0": EXPRESS,
  "browser-instrumentation@0.13.0": BROWSER_LATEST,
  "browser-instrumentation@0.12.1": BROWSER_LATEST,
  "browser-instrumentation@0.2.0": BROWSER_OLD,
  "instrumentation-browser-navigation@0.20.0": NAVIGATION,
};

function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="location">{`${location.pathname}${location.search}`}</div>
      <div data-testid="state">{JSON.stringify(location.state ?? null)}</div>
      <button type="button" onClick={() => void navigate(-1)}>
        probe-back
      </button>
    </>
  );
}

function renderDetail(
  initialEntry: string | { pathname: string; search?: string; state?: unknown }
) {
  // V1App renders every route inside its own <main>; mirror that so the test
  // catches a nested landmark.
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <main>
        <Routes>
          <Route path="/javascript/instrumentation" element={<p>list page</p>} />
          <Route path="/javascript/instrumentation/:name" element={<JavascriptDetailPageV1 />} />
        </Routes>
      </main>
      <LocationProbe />
    </MemoryRouter>
  );
}

function canonicalHref() {
  return document.head.querySelector('link[rel="canonical"]')?.getAttribute("href");
}

describe("JavascriptDetailPageV1", () => {
  beforeEach(() => {
    useJavascriptIndexMock.mockReturnValue({ data: INDEX, loading: false, error: null });
    useJavascriptPackageMock.mockImplementation((name, version) => {
      if (!name) return { data: null, loading: false, error: null };
      const data = PACKAGES[`${name}@${version}`];
      return data
        ? { data, loading: false, error: null }
        : { data: null, loading: false, error: new Error(`no release ${version}`) };
    });
    conformanceFixture = { data: CONFORMANCE, loading: false, error: null };
  });

  afterEach(async () => {
    vi.clearAllMocks();
    if (i18n.language !== "en") {
      await i18n.changeLanguage("en");
    }
  });

  it("renders a Node package overview, links and version tables", async () => {
    const { container } = renderDetail("/javascript/instrumentation/instrumentation-express");

    expect(
      screen.getByRole("heading", { level: 1, name: "@opentelemetry/instrumentation-express" })
    ).toBeInTheDocument();
    expect(useJavascriptPackageMock).toHaveBeenLastCalledWith("instrumentation-express", "0.74.0");

    const overview = screen.getByRole("region", { name: "Overview" });
    expect(within(overview).getByText(">=22.15.0")).toBeInTheDocument();
    expect(
      within(overview).getByText("Included in @opentelemetry/auto-instrumentations-node")
    ).toBeInTheDocument();
    expect(
      within(overview).getByRole("link", { name: "open-telemetry/opentelemetry-js-contrib" })
    ).toHaveAttribute("href", "https://github.com/open-telemetry/opentelemetry-js-contrib");
    expect(
      within(overview).getByRole("link", { name: "packages/instrumentation-express" })
    ).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-js-contrib/tree/main/packages/instrumentation-express"
    );
    expect(screen.getByRole("link", { name: "npm" })).toHaveAttribute(
      "href",
      "https://www.npmjs.com/package/@opentelemetry/instrumentation-express/v/0.74.0"
    );

    const supported = screen.getByRole("region", { name: "Supported versions" });
    expect(within(supported).getByText(">=4.0.0 <6")).toBeInTheDocument();
    expect(within(supported).getByRole("link", { name: "README.md" })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-express/README.md"
    );
    const tested = screen.getByRole("region", { name: "Tested versions" });
    expect(within(tested).getByText(">=4.16.2 <6")).toBeInTheDocument();
    expect(within(tested).getByText("latest-minors")).toBeInTheDocument();

    expect(screen.queryByRole("region", { name: "Bundled modules" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Browser conformance" })).not.toBeInTheDocument();
    expect(screen.queryByText(/is unmeasured/)).not.toBeInTheDocument();

    // One <main> (from the app shell), never a nested one.
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(container.querySelector("main main")).toBeNull();

    await waitFor(() =>
      expect(document.title).toBe(
        "@opentelemetry/instrumentation-express — OpenTelemetry JavaScript"
      )
    );
    expect(canonicalHref()).toBe(
      "https://explorer.opentelemetry.io/javascript/instrumentation/instrumentation-express"
    );
    expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
      "content",
      "OpenTelemetry instrumentation for express http web application framework"
    );
  });

  it.each([
    ["", "0.74.0"],
    ["?version=0.73.0", "0.73.0"],
  ])("shows an npm install command pinned to the release on screen (%s)", (search, version) => {
    renderDetail(`/javascript/instrumentation/instrumentation-express${search}`);

    const install = screen.getByRole("region", { name: "Install" });
    expect(
      within(install).getByText(`npm install @opentelemetry/instrumentation-express@${version}`)
    ).toBeInTheDocument();
    expect(within(install).getByRole("button", { name: "Copy command" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Install" })).toHaveAttribute("href", "#install");
  });

  it("leaves out the install section for a package that is not on npm", () => {
    const name = "instrumentation-express";
    useJavascriptIndexMock.mockReturnValue({
      data: {
        ...INDEX,
        packages: INDEX.packages.map((p) => (p.name === name ? { ...p, npm_package: "" } : p)),
      },
      loading: false,
      error: null,
    });
    useJavascriptPackageMock.mockReturnValue({
      data: { ...EXPRESS, npm_package: "" },
      loading: false,
      error: null,
    });
    renderDetail(`/javascript/instrumentation/${name}`);

    expect(screen.getByRole("region", { name: "Overview" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Install" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Install" })).not.toBeInTheDocument();
  });

  it("renders bundled browser modules and the unversioned conformance summary", () => {
    renderDetail("/javascript/instrumentation/browser-instrumentation");

    const modules = screen.getByRole("region", { name: "Bundled modules" });
    expect(
      within(modules).getByText("This release bundles 3 instrumentation modules.")
    ).toBeVisible();
    const rows = within(modules).getAllByRole("row");
    expect(rows).toHaveLength(4); // header + 3 modules
    expect(
      within(modules).getByText("@opentelemetry/browser-instrumentation/experimental/web-vitals")
    ).toBeInTheDocument();
    expect(
      within(modules).getByText("@opentelemetry/browser-instrumentation/web-vitals")
    ).toBeInTheDocument();
    expect(
      within(modules).getByRole("link", { name: "packages/instrumentation/src/errors" })
    ).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-browser/tree/main/packages/instrumentation/src/errors"
    );

    const conformance = screen.getByRole("region", { name: "Browser conformance" });
    expect(within(conformance).getByText("unversioned · scenario-level")).toBeInTheDocument();
    expect(within(conformance).getByRole("note")).toHaveTextContent(
      "It is not tied to a package release"
    );
    expect(
      within(conformance).getByText("browser/js/chrome/opentelemetry-browser-instrumentation")
    ).toBeInTheDocument();
    expect(within(conformance).getByText("web_vitals")).toBeInTheDocument();
    expect(within(conformance).getByRole("link", { name: "v1.45.0" })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/semantic-conventions/tree/v1.45.0/model"
    );
    expect(
      within(conformance).getByText("Not recorded by the conformance report")
    ).toBeInTheDocument();
    const required = within(conformance).getByRole("rowheader", { name: "Required" });
    expect(required.closest("tr")).toHaveTextContent("Required44");
    expect(within(conformance).getByText("exception.escaped")).toBeInTheDocument();
    expect(within(conformance).getByText("Show 1 finding")).toBeInTheDocument();

    expect(screen.getByRole("navigation", { name: "On this page" })).toHaveTextContent(
      "Bundled modules"
    );
  });

  it("switches releases through ?version= without losing the list filters", async () => {
    const user = userEvent.setup();
    renderDetail({
      pathname: "/javascript/instrumentation/browser-instrumentation",
      state: { javascriptListSearch: "?platform=browser&q=vitals" },
    });

    const listCrumb = () => screen.getByRole("link", { name: "JavaScript instrumentations" });
    expect(listCrumb()).toHaveAttribute(
      "href",
      "/javascript/instrumentation?platform=browser&q=vitals"
    );

    await user.selectOptions(screen.getByRole("combobox", { name: "Release" }), "0.2.0");

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/javascript/instrumentation/browser-instrumentation?version=0.2.0"
    );
    expect(useJavascriptPackageMock).toHaveBeenLastCalledWith("browser-instrumentation", "0.2.0");
    expect(screen.getByText("This release bundles 1 instrumentation module.")).toBeInTheDocument();
    expect(
      screen.getByText("You are viewing release 0.2.0. The latest release is 0.13.0.", {
        exact: false,
      })
    ).toBeInTheDocument();
    // Conformance is unversioned, so it is still shown and still keyed by name only.
    expect(screen.getByRole("region", { name: "Browser conformance" })).toBeInTheDocument();
    // The list filters survive the switch.
    expect(listCrumb()).toHaveAttribute(
      "href",
      "/javascript/instrumentation?platform=browser&q=vitals"
    );

    // Timeline links switch too, and returning to the latest drops ?version.
    const timeline = screen.getByRole("region", { name: "Version history" });
    await user.click(within(timeline).getByRole("link", { name: "0.13.0" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/javascript\/instrumentation\/browser-instrumentation$/
    );
    expect(screen.getByTestId("state")).toHaveTextContent(
      '{"javascriptListSearch":"?platform=browser&q=vitals"}'
    );

    // Back returns to the previously viewed release.
    await user.click(screen.getByRole("button", { name: "probe-back" }));
    expect(screen.getByTestId("location")).toHaveTextContent("?version=0.2.0");
    expect(screen.getByRole("combobox", { name: "Release" })).toHaveValue("0.2.0");
  });

  it.each(["Attribute coverage", "Signals"])(
    "lets keyboard users scroll the %s conformance table",
    (name) => {
      renderDetail("/javascript/instrumentation/browser-instrumentation");
      expect(screen.getByRole("region", { name })).toHaveAttribute("tabindex", "0");
    }
  );

  it("marks releases that share the latest package file in the timeline", () => {
    renderDetail("/javascript/instrumentation/browser-instrumentation");
    const timeline = screen.getByRole("region", { name: "Version history" });
    expect(within(timeline).getByText("Latest release")).toBeInTheDocument();
    expect(within(timeline).getByText("Same metadata as latest")).toBeInTheDocument();
    expect(within(timeline).getByRole("link", { name: "0.2.0" })).toHaveAttribute(
      "href",
      "/javascript/instrumentation/browser-instrumentation?version=0.2.0"
    );
  });

  it("renders a clear not-found state for an unknown package", async () => {
    const { container } = renderDetail("/javascript/instrumentation/nope-xyz");
    expect(screen.getByRole("heading", { level: 1, name: "Package not found" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "There is no JavaScript package named “nope-xyz” in the catalogue."
    );
    expect(screen.getByRole("link", { name: "Browse JavaScript packages" })).toHaveAttribute(
      "href",
      "/javascript/instrumentation"
    );
    expect(useJavascriptPackageMock).toHaveBeenLastCalledWith("", undefined);
    expect(container.querySelector("main main")).toBeNull();
    await waitFor(() =>
      expect(document.title).toBe("Page not found — OpenTelemetry Ecosystem Explorer")
    );
  });

  it("renders a release not-found state with a link to the latest release", async () => {
    const user = userEvent.setup();
    renderDetail("/javascript/instrumentation/instrumentation-express?version=9.9.9");
    expect(screen.getByRole("heading", { level: 1, name: "Release not found" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "@opentelemetry/instrumentation-express has no release 9.9.9 in the catalogue."
    );
    expect(useJavascriptPackageMock).toHaveBeenLastCalledWith("", undefined);
    await waitFor(() =>
      expect(document.title).toBe(
        "@opentelemetry/instrumentation-express — OpenTelemetry JavaScript"
      )
    );

    await user.click(screen.getByRole("link", { name: "View the latest release (0.74.0)" }));
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/javascript\/instrumentation\/instrumentation-express$/
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "@opentelemetry/instrumentation-express" })
    ).toBeInTheDocument();
  });

  it("renders loading and error states with page metadata", async () => {
    useJavascriptIndexMock.mockReturnValue({ data: null, loading: true, error: null });
    const { unmount } = renderDetail("/javascript/instrumentation/instrumentation-express");
    expect(screen.getByRole("status")).toHaveTextContent("Loading package…");
    await waitFor(() => expect(document.title).toBe("OpenTelemetry Ecosystem Explorer"));
    unmount();

    useJavascriptIndexMock.mockReturnValue({
      data: null,
      loading: false,
      error: new Error("network down"),
    });
    const second = renderDetail("/javascript/instrumentation/instrumentation-express");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this package");
    expect(screen.getByRole("alert")).toHaveTextContent(javascriptEn.detail.error.lead);
    expect(screen.getByRole("alert")).not.toHaveTextContent("network down");
    second.unmount();

    // Index loaded, release file still loading: header and rails stay, content waits.
    useJavascriptIndexMock.mockReturnValue({ data: INDEX, loading: false, error: null });
    useJavascriptPackageMock.mockReturnValue({ data: null, loading: true, error: null });
    const third = renderDetail("/javascript/instrumentation/instrumentation-express");
    expect(
      screen.getByRole("heading", { level: 1, name: "@opentelemetry/instrumentation-express" })
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading package…");
    await waitFor(() =>
      expect(document.title).toBe(
        "@opentelemetry/instrumentation-express — OpenTelemetry JavaScript"
      )
    );
    third.unmount();

    i18n.addResourceBundle("es", "javascript", javascriptEs, true, true);
    await i18n.changeLanguage("es");
    useJavascriptPackageMock.mockReturnValue({
      data: null,
      loading: false,
      error: new Error("bad hash"),
    });
    renderDetail("/javascript/instrumentation/instrumentation-express");
    expect(screen.getByRole("alert")).toHaveTextContent(javascriptEs.detail.error.lead);
    expect(screen.getByRole("alert")).not.toHaveTextContent("bad hash");
  });

  it("shows conformance loading and error states inside the section only", () => {
    conformanceFixture = { data: null, loading: true, error: null };
    const { unmount } = renderDetail("/javascript/instrumentation/browser-instrumentation");
    const section = screen.getByRole("region", { name: "Browser conformance" });
    expect(within(section).getByRole("status")).toHaveTextContent("Loading conformance coverage…");
    expect(screen.getByRole("region", { name: "Bundled modules" })).toBeInTheDocument();
    unmount();

    conformanceFixture = { data: null, loading: false, error: new Error("offline") };
    renderDetail("/javascript/instrumentation/browser-instrumentation");
    expect(
      within(screen.getByRole("region", { name: "Browser conformance" })).getByRole("alert")
    ).toHaveTextContent("Couldn't load conformance coverage.");
  });

  it("renders findings with no signal name", async () => {
    conformanceFixture = {
      data: {
        ...CONFORMANCE,
        target: {
          ...CONFORMANCE.target,
          summary: { findings: 3 },
          findings: [
            { id: "missing_event", signal_type: "log", message: "Missing log name." },
            { id: "unknown_resource", signal_type: "resource", message: "Unknown resource." },
            { id: "missing_attribute", message: "Missing attribute." },
          ],
        },
      },
      loading: false,
      error: null,
    };
    const user = userEvent.setup();
    renderDetail("/javascript/instrumentation/browser-instrumentation");
    const section = screen.getByRole("region", { name: "Browser conformance" });
    await user.click(within(section).getByText("Show 3 findings"));
    expect(within(section).getByText("Missing attribute.")).toBeVisible();
    expect(within(section).getByText("Missing log name.")).toBeVisible();
    expect(within(section).getByText("Unknown resource.")).toBeVisible();
    expect(within(section).queryByText("undefined", { exact: false })).not.toBeInTheDocument();
  });

  it("labels missing coverage without a perpetual loading state", () => {
    conformanceFixture = { data: null, loading: false, error: null };
    renderDetail("/javascript/instrumentation/browser-instrumentation");
    const section = screen.getByRole("region", { name: "Browser conformance" });
    expect(
      within(section).getByText("No scenario report is available for this package.")
    ).toBeVisible();
    expect(within(section).getByText("Release 0.13.0 is unmeasured.")).toBeVisible();
    expect(within(section).queryByRole("status")).not.toBeInTheDocument();
  });

  it("does not infer a measured release from a version string and report revision", async () => {
    conformanceFixture = {
      data: { ...CONFORMANCE, package_version: "0.13.0" },
      loading: false,
      error: null,
    };
    const user = userEvent.setup();
    renderDetail("/javascript/instrumentation/browser-instrumentation?version=0.12.1");
    const section = screen.getByRole("region", { name: "Browser conformance" });
    expect(within(section).getByRole("note")).toHaveTextContent("Release 0.12.1 is unmeasured.");
    expect(
      within(section).getByRole("link", { name: CONFORMANCE.source.repository })
    ).toHaveAttribute(
      "href",
      `https://github.com/${CONFORMANCE.source.repository}/blob/${CONFORMANCE.source.revision}/${CONFORMANCE.source.report_path}`
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "Release" }), "0.13.0");
    expect(within(section).getByRole("note")).toHaveTextContent("Release 0.13.0 is unmeasured.");
    expect(within(section).getByText("unversioned · scenario-level")).toBeVisible();
  });

  it("does not count a matching number when the report link is unpinned", () => {
    conformanceFixture = {
      data: {
        ...CONFORMANCE,
        package_version: "0.13.0",
        source: { ...CONFORMANCE.source, revision: "main" },
      },
      loading: false,
      error: null,
    };
    renderDetail("/javascript/instrumentation/browser-instrumentation");
    expect(
      within(screen.getByRole("region", { name: "Browser conformance" })).getByRole("note")
    ).toHaveTextContent("Release 0.13.0 is unmeasured.");
  });

  it("links catalogued related packages internally and drops unsafe URLs", () => {
    renderDetail("/javascript/instrumentation/instrumentation-browser-navigation");

    const related = screen.getByRole("region", { name: "Related packages" });
    expect(
      within(related).getByRole("link", { name: "@opentelemetry/browser-instrumentation" })
    ).toHaveAttribute("href", "/javascript/instrumentation/browser-instrumentation");
    expect(
      within(related).getByRole("link", { name: "@opentelemetry/sdk-trace-web" })
    ).toHaveAttribute("href", "https://www.npmjs.com/package/@opentelemetry/sdk-trace-web");
    expect(within(related).getAllByRole("link", { name: "Reference" })).toHaveLength(1);
    expect(within(related).getAllByRole("link", { name: "Source" })).toHaveLength(1);
    for (const link of within(related).getAllByRole("link")) {
      expect(link.getAttribute("href")).toMatch(/^(https:\/\/|\/javascript\/)/);
    }
    expect(within(related).getByText("Not catalogued here.")).toBeInTheDocument();

    expect(screen.getByText("This release lists no supported version ranges.")).toBeInTheDocument();
    expect(screen.getByText("This release lists no tested version ranges.")).toBeInTheDocument();
  });

  it("renders Spanish translations when the language switches to es", async () => {
    i18n.addResourceBundle("es", "javascript", javascriptEs, true, true);
    i18n.addResourceBundle("es", "detail", detailEs, true, true);
    await i18n.changeLanguage("es");

    renderDetail("/javascript/instrumentation/browser-instrumentation?version=0.2.0");
    expect(screen.getByRole("region", { name: "Resumen" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Módulos incluidos" })).toBeInTheDocument();
    const conformance = screen.getByRole("region", { name: "Conformidad en navegador" });
    expect(within(conformance).getByText("sin versión · por escenario")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Versión" })).toHaveValue("0.2.0");
    expect(screen.getByRole("option", { name: "0.13.0 (última)" })).toBeInTheDocument();
    expect(
      screen.getByText("Estás viendo la versión 0.2.0. La última versión es 0.13.0.", {
        exact: false,
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Historial de versiones" })).toBeInTheDocument();
  });

  it("keeps English and Spanish detail strings in step", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k))
        : [prefix];
    expect(keys(javascriptEs.detail).sort()).toEqual(keys(javascriptEn.detail).sort());
  });

  it("renders the main content and right rail before the sibling list in DOM order", () => {
    const { container } = renderDetail("/javascript/instrumentation/browser-instrumentation");
    const layout = container.querySelector(".td-detail__layout");
    expect(Array.from(layout?.children ?? [], (el) => el.className)).toEqual([
      "td-detail__main",
      "td-detail__rail-right",
      "td-detail__rail-left",
    ]);
  });
});
