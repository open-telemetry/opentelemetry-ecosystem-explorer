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
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, it, expect, vi } from "vite-plus/test";
import i18n from "i18next";
import { V1App } from "@/v1/V1App";
import { ThemeProvider } from "@/theme-context";
import {
  useCollectorComponent,
  useCollectorComponents,
  useCollectorDeprecations,
  useCollectorVersions,
  useComponentVersions,
} from "@/hooks/use-collector-data";
import type { CollectorComponent, DeprecatedIndexComponent } from "@/types/collector";
import layoutEs from "../../public/locales/es/layout.json";

vi.mock("@/hooks/use-collector-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-collector-data")>()),
  useCollectorComponent: vi.fn(),
  useCollectorComponents: vi.fn(),
  useCollectorDeprecations: vi.fn(),
  useCollectorVersions: vi.fn(),
  useComponentVersions: vi.fn(),
}));

vi.mock("@/hooks/use-javascript-data", () => ({
  useJavascriptConformance: () => ({ data: null, loading: false, error: null }),
  useJavascriptIndex: () => ({
    data: {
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
    },
    loading: false,
    error: null,
  }),
  useJavascriptPackage: (name: string) =>
    name
      ? {
          data: { name, npm_package: "@opentelemetry/instrumentation-express" },
          loading: false,
          error: null,
        }
      : { data: null, loading: false, error: null },
}));

vi.mock("@/hooks/use-javaagent-data", async (importOriginal) => {
  // The same objects on every call, as the real hooks return them.
  const index = {
    versions: [
      { version: "2.0.0", is_latest: true },
      { version: "1.9.0", is_latest: false },
    ],
  };
  const list = [{ name: "jdbc", scope: { name: "jdbc" }, has_spans: true, has_metrics: false }];
  return {
    ...(await importOriginal<typeof import("@/hooks/use-javaagent-data")>()),
    useVersions: () => ({ data: index, loading: false, error: null }),
    useInstrumentations: () => ({ data: list, loading: false, error: null }),
  };
});

const receiver: CollectorComponent = {
  id: "core-otlpreceiver",
  name: "otlpreceiver",
  display_name: "OTLP Receiver",
  distribution: "core",
  ecosystem: "collector",
  type: "receiver",
  repository: "opentelemetry-collector",
};
const deprecatedReceiver: DeprecatedIndexComponent = {
  id: "contrib-jmxreceiver",
  name: "jmxreceiver",
  display_name: "JMX Receiver",
  distribution: "contrib",
  type: "receiver",
  component_hash: "abc123def456",
  last_version: "0.149.0",
  deprecated_in_version: "0.150.0",
};

function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div data-testid="location">{location.pathname + location.search + location.hash}</div>
      <button onClick={() => navigate(-1)}>Test back</button>
      <button onClick={() => navigate(1)}>Test forward</button>
    </>
  );
}

async function waitForRoute() {
  // A first visit imports its lazy page. Flush the import and the suspended
  // router transition before checking the destination or navigating again.
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}

async function renderCollectorRoute(path: string) {
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/about", path]}>
        <V1App />
        <NavigationProbe />
      </MemoryRouter>
    </ThemeProvider>
  );
  await waitForRoute();
}

describe("V1App", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders the v1 navbar", async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(await screen.findByLabelText("OpenTelemetry")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /primary/i })).toBeInTheDocument();
  });

  it("wraps content in a .v1-app scoping container", () => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(container.querySelector(".v1-app")).not.toBeNull();
  });

  it("reserves a full viewport height on the main shell to prevent loading CLS", () => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(container.querySelector(".v1-app > main")).toHaveClass("min-h-screen");
  });

  it("shows the route loading fallback in Spanish when the language is switched", async () => {
    i18n.addResourceBundle("es", "layout", layoutEs);
    await i18n.changeLanguage("es");

    try {
      // No other test in this file visits this route, so its lazy page is still loading here.
      render(
        <ThemeProvider>
          <MemoryRouter initialEntries={["/semantic-conventions"]}>
            <V1App />
          </MemoryRouter>
        </ThemeProvider>
      );

      const fallback = screen.getByRole("status");
      expect(fallback).toHaveTextContent("Cargando…");
      expect(fallback).toHaveTextContent("Esto puede tardar un momento");
      await waitForRoute();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  function renderRoute(path: string) {
    return render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
  }

  it.each(["/", "/about", "/about/"])("shows the CNCF band above the footer on %s", (path) => {
    const { container } = renderRoute(path);
    const band = container.querySelector(".v1-app > .td-cncf-callout");
    expect(band).not.toBeNull();
    expect(band?.nextElementSibling).toHaveClass("td-footer");
  });

  it.each(["/semantic-conventions", "/collector/components", "/this-page-does-not-exist"])(
    "shows the footer and no CNCF band on %s",
    (path) => {
      const { container } = renderRoute(path);
      expect(container.querySelector(".td-cncf-callout")).toBeNull();
      expect(container.querySelector(".v1-app > .td-footer")).not.toBeNull();
    }
  );

  it("serves the v1 About page at /about", async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/about"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
    await waitForRoute();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "About the Ecosystem Explorer",
      })
    ).toBeInTheDocument();
  });

  it("serves /javascript/instrumentation", async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/javascript/instrumentation"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
    await waitForRoute();
    expect(
      await screen.findByRole("heading", { name: /JavaScript Instrumentations/i })
    ).toBeInTheDocument();
  });

  it("opens an ecosystem from the navbar menu", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/about"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
    await waitForRoute();

    const navbar = within(screen.getByRole("navigation", { name: /primary/i }));
    await user.click(navbar.getByRole("button", { name: "Ecosystems" }));
    await user.click(navbar.getByRole("link", { name: "JavaScript" }));
    await waitForRoute();

    expect(
      await screen.findByRole("heading", { name: /JavaScript Instrumentations/i })
    ).toBeInTheDocument();
  });

  it("serves /javascript/instrumentation/:name", async () => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/javascript/instrumentation/instrumentation-express"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
    await waitForRoute();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "@opentelemetry/instrumentation-express",
      })
    ).toBeInTheDocument();
    // The app shell owns the only <main>; the detail page must not add another.
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });

  it.each([
    ["/java-agent/instrumentation", "/java-agent/instrumentation/jdbc"],
    ["/java-agent/instrumentation/latest", "/java-agent/instrumentation/jdbc"],
    ["/java-agent/instrumentation/1.9.0", "/java-agent/instrumentation/jdbc?version=1.9.0"],
  ])("serves the Java Agent instrumentation list at %s", async (path, detailHref) => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
    await waitForRoute();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Java Agent Instrumentations" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^JDBC/i })).toHaveAttribute("href", detailHref);
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });

  it("serves the Java Agent configuration builder at /java-agent/configuration/builder", async () => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={["/java-agent/configuration/builder"]}>
          <V1App />
        </MemoryRouter>
      </ThemeProvider>
    );
    await waitForRoute();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Configuration Builder" })
    ).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /breadcrumb/i })).toBeInTheDocument();
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });
});

describe("Collector release navigation through V1App routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(useCollectorVersions).mockReturnValue({
      data: {
        versions: [
          { version: "0.150.0", is_latest: true },
          { version: "0.149.0", is_latest: false },
        ],
      },
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponents).mockReturnValue({
      data: [receiver],
      loading: false,
      error: null,
    });
    vi.mocked(useCollectorComponent).mockImplementation((distribution, name, version) => ({
      data: {
        ...receiver,
        distribution,
        name,
        display_name: name === "jmxreceiver" ? "JMX Receiver" : "OTLP Receiver",
        description: `Snapshot ${version}`,
      },
      loading: false,
      error: null,
    }));
    vi.mocked(useCollectorDeprecations).mockReturnValue({
      data: { ecosystem: "collector", components: [deprecatedReceiver] },
      loading: false,
      error: null,
    });
    vi.mocked(useComponentVersions).mockReturnValue({
      data: ["0.150.0", "0.149.0"],
      loading: false,
      error: null,
    });
  });

  it.each([
    "/collector/components/0.149.0?type=receiver&q=OTLP&density=table",
    "/collector/components?version=0.149.0&type=receiver&q=OTLP&density=table",
    "/collector/components/0.150.0?version=0.149.0&type=receiver&q=OTLP&density=table",
    "/collector/components/0.149.0?version=&type=receiver&q=OTLP&density=table",
  ])("preserves release and filters from %s through row, detail, source and Back", async (path) => {
    const user = userEvent.setup();
    await renderCollectorRoute(path);
    const row = await screen.findByRole("link", { name: /OTLP Receiver/ });
    const listLocation = screen.getByTestId("location").textContent!;
    const canonical = new URL(listLocation, "https://example.test");
    expect(canonical.pathname).toBe("/collector/components");
    expect(canonical.searchParams.get("version")).toBe("0.149.0");
    expect(canonical.searchParams.get("type")).toBe("receiver");
    expect(canonical.searchParams.get("q")).toBe("OTLP");
    expect(canonical.searchParams.get("density")).toBe("table");
    expect(row).toHaveAttribute("href", "/collector/components/core/otlpreceiver?version=0.149.0");
    await user.click(row);
    await waitForRoute();
    expect(await screen.findByRole("heading", { name: "OTLP Receiver" })).toBeInTheDocument();
    expect(screen.getByText("Snapshot 0.149.0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector/tree/v0.149.0/receiver/otlpreceiver"
    );
    await user.click(screen.getByRole("button", { name: "Test back" }));
    await waitForRoute();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(listLocation));
    await user.click(screen.getByRole("button", { name: "Test back" }));
    await waitForRoute();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/about"));
    await user.click(screen.getByRole("button", { name: "Test forward" }));
    await waitForRoute();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(listLocation));
  });

  it.each(["/collector/components", "/collector/components?version="])(
    "keeps the implicit latest view at main from %s",
    async (path) => {
      const user = userEvent.setup();
      await renderCollectorRoute(path);
      const row = await screen.findByRole("link", { name: /OTLP Receiver/ });
      expect(row).toHaveAttribute("href", "/collector/components/core/otlpreceiver");
      await user.click(row);
      await waitForRoute();
      expect(await screen.findByText("Snapshot 0.150.0")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute(
        "href",
        "https://github.com/open-telemetry/opentelemetry-collector/tree/main/receiver/otlpreceiver"
      );
    }
  );

  it.each(["/collector/components/deprecated", "/collector/components?version=deprecated"])(
    "keeps deprecated last-release semantics from %s",
    async (path) => {
      const user = userEvent.setup();
      await renderCollectorRoute(path);
      const row = await screen.findByRole("link", { name: /JMX Receiver/ });
      expect(row).toHaveAttribute(
        "href",
        "/collector/components/contrib/jmxreceiver?version=deprecated"
      );
      await user.click(row);
      await waitForRoute();
      expect(await screen.findByText("Snapshot 0.149.0")).toBeInTheDocument();
      expect(screen.getByRole("note")).toHaveTextContent(/0\.149\.0.*0\.150\.0/);
      expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute(
        "href",
        "https://github.com/open-telemetry/opentelemetry-collector/tree/v0.149.0/receiver/jmxreceiver"
      );
    }
  );
});
