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
import { render, screen, within } from "@testing-library/react";
import i18n from "i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Announcement } from "@/features/java-agent/hooks/use-java-agent-announcements";
import type { DataState } from "@/hooks/data-state";
import { CollectorLandingV1 } from "./collector-landing";
import { JavaAgentLandingV1 } from "./java-agent-landing";
import type { EcosystemLandingData } from "./use-ecosystem-landing-data";

// Mock the data hook so the page renders deterministically without the data
// layer (loading / success / error states are driven by the mock return).
const useEcosystemLandingData = vi.fn<() => DataState<EcosystemLandingData>>();
vi.mock("./use-ecosystem-landing-data", () => ({
  useEcosystemLandingData: () => useEcosystemLandingData(),
}));

// Mock the announcements feed too, so no landing test depends on a network fetch.
const useJavaAgentAnnouncements = vi.fn<() => DataState<Announcement[]>>();
vi.mock("@/features/java-agent/hooks/use-java-agent-announcements", () => ({
  useJavaAgentAnnouncements: () => useJavaAgentAnnouncements(),
}));

function renderRouter(node: React.ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>);
}

function success(data: EcosystemLandingData): DataState<EcosystemLandingData> {
  return { data, loading: false, error: null };
}

const loadingState: DataState<EcosystemLandingData> = { data: null, loading: true, error: null };
const errorState: DataState<EcosystemLandingData> = {
  data: null,
  loading: false,
  error: new Error("boom"),
};

const announcement: Announcement = {
  id: "welcome",
  date: "2026-09-12",
  title: "Welcome to the Java Agent Explorer",
  body: "Announcements are now shown on the landing page.",
};

beforeEach(() => {
  // No announcements unless a test opts in.
  useJavaAgentAnnouncements.mockReturnValue({ data: [], loading: false, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  useEcosystemLandingData.mockReset();
  useJavaAgentAnnouncements.mockReset();
  vi.restoreAllMocks();
});

describe("Collector ecosystem landing", () => {
  it("renders live stage counts and release version on success", () => {
    useEcosystemLandingData.mockReturnValue(
      success({
        stageCounts: { receiver: 116, processor: 37, exporter: 52, connector: 16, extension: 47 },
        release: { version: "v0.154.0", deltas: { added: 1, changed: 7, deprecated: 4 } },
      })
    );
    renderRouter(<CollectorLandingV1 />);

    // Copy is resolved from the `collector` namespace, not a literal string.
    expect(
      screen.getByText(i18n.t("landingV1.hero.eyebrow", { ns: "collector" }))
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: /OpenTelemetry Collector/i })
    ).toBeInTheDocument();
    expect(screen.getByText("v0.154.0")).toBeInTheDocument();
    // Collector has live deltas, so the change strip is present.
    expect(screen.getByRole("list", { name: "Changes in this release" })).toBeInTheDocument();

    // Stage links expose their visible text in reading order.
    expect(screen.getByRole("link", { name: /^116 Receivers\b/ })).toHaveAttribute(
      "href",
      "/collector/components?type=receiver"
    );
    expect(screen.getByRole("link", { name: /^52 Exporters\b/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^47 Extensions\b/ })).toBeInTheDocument();
  });

  it("shows a loading skeleton while data is in flight", () => {
    useEcosystemLandingData.mockReturnValue(loadingState);
    renderRouter(<CollectorLandingV1 />);

    // Pipeline is replaced by the loading placeholder; no stage links yet.
    expect(screen.queryByRole("link", { name: /^\d+ Receivers\b/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Pipeline anatomy loading/i)).toBeInTheDocument();
  });

  it("hides counts, version, and deltas on error while keeping stage and changelog links", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    const { container } = renderRouter(<CollectorLandingV1 />);

    expect(screen.queryByText(/^v\d+\.\d+/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Changes in this release" })).not.toBeInTheDocument();
    expect(screen.getByText(/Release information is not yet available/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View changelog/i })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector-releases/releases"
    );

    expect(container.querySelectorAll(".td-pipeline-stage__count")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /^Receivers\b/ })).toHaveAttribute(
      "href",
      "/collector/components?type=receiver"
    );
    expect(screen.getByRole("link", { name: /^Processors\b/ })).toHaveAttribute(
      "href",
      "/collector/components?type=processor"
    );
    expect(screen.getByRole("link", { name: /^Exporters\b/ })).toHaveAttribute(
      "href",
      "/collector/components?type=exporter"
    );
    expect(screen.getByRole("link", { name: /^Connectors\b/ })).toHaveAttribute(
      "href",
      "/collector/components?type=connector"
    );
    expect(screen.getByRole("link", { name: /^Extensions\b/ })).toHaveAttribute(
      "href",
      "/collector/components?type=extension"
    );
    expect(console.error).toHaveBeenCalledWith(
      "Failed to load collector landing data:",
      errorState.error
    );
  });

  it("keeps the static lead when a total is present but the config has no total lead", () => {
    useEcosystemLandingData.mockReturnValue(
      success({
        stageCounts: { receiver: 116 },
        total: 268,
        release: { version: "v0.154.0", deltas: null },
      })
    );
    renderRouter(<CollectorLandingV1 />);

    expect(
      screen.getByText(i18n.t("landingV1.pipeline.lead", { ns: "collector" }))
    ).toBeInTheDocument();
    expect(screen.queryByText(/WithTotal/)).not.toBeInTheDocument();
  });

  it("renders breadcrumbs Explorer › Ecosystems › Collector", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    renderRouter(<CollectorLandingV1 />);
    const nav = screen.getByRole("navigation", { name: /breadcrumb/i });
    expect(nav).toHaveTextContent(/Explorer/);
    expect(nav).toHaveTextContent(/Ecosystems/);
    expect(nav).toHaveTextContent(/OpenTelemetry Collector/);
  });

  it("renders only the core vs. contrib and deprecated components quick entries", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    renderRouter(<CollectorLandingV1 />);
    const quickEntries = within(screen.getByRole("region", { name: "Quick entries" }));
    expect(
      quickEntries.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)
    ).toEqual(["Core vs. Contrib", "Deprecated components"]);
    expect(screen.getByRole("link", { name: /Deprecated components/i })).toHaveAttribute(
      "href",
      "/collector/components?version=deprecated"
    );
  });
});

describe("Java Agent ecosystem landing", () => {
  it("renders live category counts and version-only release on success", () => {
    useEcosystemLandingData.mockReturnValue(
      success({
        stageCounts: { http: 92, db: 13, messaging: 24, frameworks: 7, runtime: 3 },
        release: { version: "v2.28.1", deltas: null },
      })
    );
    renderRouter(<JavaAgentLandingV1 />);

    expect(screen.getByRole("link", { name: /^92 HTTP\b/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^13 Databases\b/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^7 Frameworks\b/ })).toBeInTheDocument();
    expect(screen.getByText("v2.28.1")).toBeInTheDocument();
    // Version-only: Java Agent has no stability data, so there is no delta strip.
    expect(screen.queryByRole("list", { name: "Changes in this release" })).not.toBeInTheDocument();
  });

  it("hides counts and version on error while keeping category and changelog links", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    const { container } = renderRouter(<JavaAgentLandingV1 />);

    expect(screen.queryByText(/^v\d+\.\d+/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Changes in this release" })).not.toBeInTheDocument();
    expect(screen.getByText(/Release information is not yet available/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View changelog/i })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases"
    );

    expect(container.querySelectorAll(".td-pipeline-stage__count")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /^HTTP\b/ })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation?search=http"
    );
    expect(screen.getByRole("link", { name: /^Databases\b/ })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation?search=db"
    );
    expect(screen.getByRole("link", { name: /^Messaging\b/ })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation?search=messaging"
    );
    expect(screen.getByRole("link", { name: /^Frameworks\b/ })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation?search=framework"
    );
    expect(screen.getByRole("link", { name: /^Runtime\b/ })).toHaveAttribute(
      "href",
      "/java-agent/instrumentation?search=runtime"
    );
    // No live total on error, so the static lead renders with no number.
    expect(
      screen.getByText(/^Java auto-instrumentations are grouped by category\./)
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Browse \d+ Java auto-instrumentation/)).not.toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith(
      "Failed to load java-agent landing data:",
      errorState.error
    );
  });

  it("shows the live total instrumentation count in the categories lead", () => {
    useEcosystemLandingData.mockReturnValue(
      success({
        stageCounts: { http: 92, db: 13, messaging: 24, frameworks: 7, runtime: 3 },
        total: 256,
        release: { version: "v2.28.1", deltas: null },
      })
    );
    renderRouter(<JavaAgentLandingV1 />);
    expect(
      screen.getByText(/^Browse 256 Java auto-instrumentations by category\./)
    ).toBeInTheDocument();
  });

  it("uses the singular lead when there is exactly one instrumentation", () => {
    useEcosystemLandingData.mockReturnValue(
      success({
        stageCounts: { http: 1 },
        total: 1,
        release: { version: "v2.28.1", deltas: null },
      })
    );
    renderRouter(<JavaAgentLandingV1 />);
    expect(
      screen.getByText(/^Browse 1 Java auto-instrumentation by category\./)
    ).toBeInTheDocument();
  });

  it("renders the six quick entries, with the docs links opening in a new tab", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    renderRouter(<JavaAgentLandingV1 />);

    const titles = screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent)
      .filter((text) =>
        [
          "Configuration builder",
          "Compare releases",
          "Supported libraries",
          "Configuration options",
          "Getting started",
          "Configuration reference",
        ].includes(text ?? "")
      );
    expect(titles).toHaveLength(6);

    // Configuration options is an in-app link: no new tab.
    const configuration = screen.getByRole("link", { name: /Configuration options/i });
    expect(configuration).toHaveAttribute("href", "/java-agent/configuration");
    expect(configuration).not.toHaveAttribute("target");

    const gettingStarted = screen.getByRole("link", { name: /Getting started/i });
    expect(gettingStarted).toHaveAttribute("href", "https://opentelemetry.io/docs/zero-code/java/");
    expect(gettingStarted).toHaveAttribute("target", "_blank");
    expect(gettingStarted).toHaveAttribute("rel", expect.stringContaining("noopener"));

    const reference = screen.getByRole("link", { name: /Configuration reference/i });
    expect(reference).toHaveAttribute(
      "href",
      "https://opentelemetry.io/docs/zero-code/java/agent/configuration/"
    );
    expect(reference).toHaveAttribute("target", "_blank");
    expect(reference).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });
});

describe("Ecosystem landing announcements", () => {
  it("shows the Java Agent news band between the hero and the categories", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    useJavaAgentAnnouncements.mockReturnValue({
      data: [announcement],
      loading: false,
      error: null,
    });
    renderRouter(<JavaAgentLandingV1 />);

    const news = screen.getByRole("heading", { level: 2, name: "News & Announcements" });
    expect(screen.getByRole("heading", { level: 3, name: announcement.title })).toBeInTheDocument();

    const hero = screen.getByRole("heading", { level: 1, name: /OpenTelemetry Java Agent/i });
    const categories = screen.getByRole("heading", { name: "Instrumentation categories" });
    expect(hero.compareDocumentPosition(news) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      news.compareDocumentPosition(categories) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("leaves the Java Agent page unchanged when there are no announcements", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    renderRouter(<JavaAgentLandingV1 />);

    expect(screen.queryByRole("heading", { name: "News & Announcements" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Instrumentation categories" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Quick entries" })).toBeInTheDocument();
  });

  it("does not show or fetch announcements on the Collector landing", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    useJavaAgentAnnouncements.mockReturnValue({
      data: [announcement],
      loading: false,
      error: null,
    });
    renderRouter(<CollectorLandingV1 />);

    expect(screen.queryByRole("heading", { name: "News & Announcements" })).not.toBeInTheDocument();
    expect(screen.queryByText(announcement.title)).not.toBeInTheDocument();
    // Collector never opts in, so the Java Agent feed is not even requested.
    expect(useJavaAgentAnnouncements).not.toHaveBeenCalled();
  });
});

describe("Ecosystem landing i18n", () => {
  // Proves the per-ecosystem copy is namespace-resolved, not hardcoded: render
  // in Spanish and assert the translated hero lead appears.
  it("renders the Spanish lead when the language is switched", async () => {
    const javaAgentEs = await import("../../../../public/locales/es/java-agent.json");
    i18n.addResourceBundle("es", "java-agent", javaAgentEs.default, true, true);
    await i18n.changeLanguage("es");

    try {
      useEcosystemLandingData.mockReturnValue(errorState);
      renderRouter(<JavaAgentLandingV1 />);
      expect(
        screen.getByText(i18n.t("landingV1.hero.lead", { ns: "java-agent" }))
      ).toBeInTheDocument();
      expect(screen.getByText(/Auto-instrumentación · JVM/)).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it.each([
    {
      ns: "collector",
      Landing: CollectorLandingV1,
      name: "OpenTelemetry Collector",
      loading: "Cargando Anatomía del pipeline",
    },
    {
      ns: "java-agent",
      Landing: JavaAgentLandingV1,
      name: "OpenTelemetry Java Agent",
      loading: "Cargando Categorías de instrumentación",
    },
  ])(
    "renders the Spanish breadcrumbs and loading label on the $ns landing",
    async ({ ns, Landing, name, loading }) => {
      const landingEs = await import(`../../../../public/locales/es/${ns}.json`);
      const ecosystemEs = await import("../../../../public/locales/es/ecosystem.json");
      i18n.addResourceBundle("es", ns, landingEs.default, true, true);
      i18n.addResourceBundle("es", "ecosystem", ecosystemEs.default, true, true);
      await i18n.changeLanguage("es");

      try {
        useEcosystemLandingData.mockReturnValue(loadingState);
        renderRouter(<Landing />);

        const breadcrumb = screen.getByRole("navigation", { name: /breadcrumb/i });
        expect(breadcrumb).toHaveTextContent(`ExploradorEcosistemas${name}`);
        expect(screen.getByLabelText(loading)).toBeInTheDocument();
      } finally {
        await i18n.changeLanguage("en");
      }
    }
  );
});

describe("Ecosystem landing hero CTAs", () => {
  it("sizes every hero CTA like upstream's .btn-lg", () => {
    useEcosystemLandingData.mockReturnValue(errorState);
    const { container } = renderRouter(<CollectorLandingV1 />);
    const ctas = container.querySelectorAll(".td-cover-block .td-btn");
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) expect(cta).toHaveClass("td-btn--lg");
  });
});
