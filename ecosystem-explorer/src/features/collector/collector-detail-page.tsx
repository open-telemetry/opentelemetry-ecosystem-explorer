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
import { useState } from "react";
import { collectorReleaseContext } from "@/v1/lib/collector-release";
import { useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Info,
  ExternalLink,
  AlertCircle,
  AlertTriangle,
  Check,
  Activity,
  Gauge,
  BookOpen,
  Flag,
} from "lucide-react";
import { Loader } from "@/components/ui/loader";
import { GitHubIcon } from "@/components/icons/github-icon";
import { BackButton } from "@/components/ui/back-button";
import { useBackNavigation } from "@/hooks/use-back-navigation";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { SegmentedTabList } from "@/components/ui/segmented-tabs";
import { GlowBadge } from "@/components/ui/glow-badge";
import { DetailCard } from "@/components/ui/detail-card";
import { SectionHeader } from "@/components/ui/section-header";
import { PageContainer } from "@/components/layout/page-container";
import { Seo } from "@/components/seo/seo";
import { deriveCollectorMeta } from "@/lib/seo/derive";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import {
  useCollectorComponent,
  useCollectorDeprecations,
  useCollectorVersions,
} from "@/hooks/use-collector-data";
import { CollectorTelemetryTab } from "./components/collector-telemetry-tab";
import { CollectorFeatureGatesTab } from "./components/collector-feature-gates-tab";
import { CollectorReadmeTab } from "./components/collector-readme-tab";
import { TelemetryComparisonSection } from "./components/telemetry-comparison/telemetry-comparison-section";

// The parent path (/collector/components/:distribution) would match the /:version route, so the
// back fallback points at the list page directly.
const COLLECTOR_LIST_PATH = "/collector/components";

const getBadgeVariant = (level: string): "success" | "info" | "warning" | "muted" => {
  const lower = level.toLowerCase();
  if (lower === "stable") return "success";
  if (lower === "beta") return "info";
  if (
    lower === "alpha" ||
    lower === "development" ||
    lower === "deprecated" ||
    lower === "unmaintained"
  ) {
    return "warning";
  }
  return "muted";
};

export function CollectorDetailPage() {
  const { t } = useTranslation("collector");
  const { distribution, name } = useParams<{ distribution: string; name: string }>();

  const [searchParams] = useSearchParams();
  const goBack = useBackNavigation(COLLECTOR_LIST_PATH);
  const { data: versionData, error: versionsError } = useCollectorVersions();

  const rawVersion = searchParams.get("version");
  const deprecatedView = rawVersion === "deprecated";
  const deprecationsQuery = useCollectorDeprecations(deprecatedView);
  const deprecatedEntry = deprecationsQuery.data?.components.find(
    (entry) => entry.distribution === distribution && entry.name === name
  );
  const version = deprecatedView
    ? (deprecatedEntry?.last_version ?? "")
    : rawVersion ||
      (distribution && versionData?.distributions?.[distribution]?.latest) ||
      versionData?.versions.find((v) => v.is_latest)?.version ||
      "";

  // Once the versions fetch has settled with an error, stop waiting for a
  // version to resolve — `version` will never become non-empty otherwise,
  // which would leave this stuck on the loading state forever.
  const versionLoading = deprecatedView ? deprecationsQuery.loading : !version && !versionsError;
  const {
    data: component,
    loading,
    error: componentError,
  } = useCollectorComponent(distribution ?? "", name ?? "", version);
  const error = componentError ?? (deprecatedView ? deprecationsQuery.error : null);
  const [activeTab, setActiveTab] = useState("details");
  const [showInternalTelemetryComparison, setShowInternalTelemetryComparison] = useState(false);

  const getStabilityLabel = (level: string) =>
    t(`detail.stabilityLabels.${level.toLowerCase()}`, { defaultValue: level });

  const getDistributionInfo = (distroName: string) => {
    const lower = distroName.toLowerCase();
    if (lower.includes("contrib")) {
      return {
        name: t("detail.distributions.contrib.name"),
        desc: t("detail.distributions.contrib.desc"),
        cmdLabel: "# Docker",
        cmd: "docker pull otel/opentelemetry-collector-contrib:latest",
        url: "https://github.com/open-telemetry/opentelemetry-collector-contrib",
      };
    }
    if (lower.includes("core")) {
      return {
        name: t("detail.distributions.core.name"),
        desc: t("detail.distributions.core.desc"),
        cmdLabel: "# Docker",
        cmd: "docker pull otel/opentelemetry-collector:latest",
        url: "https://github.com/open-telemetry/opentelemetry-collector",
      };
    }
    if (lower === "k8s") {
      return {
        name: t("detail.distributions.k8s.name"),
        desc: t("detail.distributions.k8s.desc"),
        cmdLabel: "# Docker",
        cmd: "docker pull otel/opentelemetry-collector-k8s:latest",
        url: "https://github.com/open-telemetry/opentelemetry-collector-releases/tree/main/distributions/otelcol-k8s",
      };
    }
    if (lower === "otlp") {
      return {
        name: t("detail.distributions.otlp.name"),
        desc: t("detail.distributions.otlp.desc"),
        cmdLabel: "# Docker",
        cmd: "docker pull otel/opentelemetry-collector-otlp:latest",
        url: "https://github.com/open-telemetry/opentelemetry-collector-releases/tree/main/distributions/otelcol-otlp",
      };
    }
    if (lower === "prometheus") {
      return {
        name: t("detail.distributions.prometheus.name"),
        desc: t("detail.distributions.prometheus.desc"),
        cmdLabel: "# Docker",
        cmd: "docker pull otel/opentelemetry-collector-prometheus:latest",
        url: "https://github.com/open-telemetry/opentelemetry-collector-releases/tree/main/distributions/otelcol-prometheus",
      };
    }
    if (lower === "ebpf-profiler") {
      return {
        name: t("detail.distributions.ebpf-profiler.name"),
        desc: t("detail.distributions.ebpf-profiler.desc"),
        cmdLabel: "# Docker",
        cmd: "docker pull otel/opentelemetry-collector-ebpf-profiler:latest",
        url: "https://github.com/open-telemetry/opentelemetry-collector-releases/tree/main/distributions/otelcol-ebpf-profiler",
      };
    }
    return {
      name: distroName,
      desc: t("detail.distributions.generic.desc"),
      cmdLabel: null,
      cmd: null,
      url: "https://opentelemetry.io/docs/collector/installation/",
    };
  };

  if (loading || versionLoading) {
    return (
      <PageContainer>
        <Loader label={t("detail.loading.title")} />
      </PageContainer>
    );
  }

  if (error || (!version && versionsError) || !component) {
    return (
      <PageContainer>
        <BackButton fallbackTo={COLLECTOR_LIST_PATH} />
        <div className="mt-3">
          <DetailCard className="border-red-500/50 bg-red-500/5">
            <div className="flex gap-4">
              <AlertCircle
                className="h-6 w-6 flex-shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              <div className="flex-1 space-y-2">
                <h3 className="font-semibold text-red-600 dark:text-red-400">
                  {t("detail.error.title")}
                </h3>
                <p className="text-sm text-red-600/90 dark:text-red-400/90">
                  {(error ?? versionsError)?.message || t("detail.error.fallback")}
                </p>
                <button
                  onClick={goBack}
                  className="text-sm font-medium text-red-600 hover:underline dark:text-red-400"
                >
                  {t("detail.error.goBack")}
                </button>
              </div>
            </div>
          </DetailCard>
        </div>
      </PageContainer>
    );
  }

  const dynamicSignals = component.status?.stability
    ? Array.from(new Set(Object.values(component.status.stability).flat() as string[]))
    : [];

  const getSignalStability = (signalName: string) => {
    if (!component.status?.stability) return null;
    for (const [level, signals] of Object.entries(component.status.stability)) {
      if ((signals as string[]).includes(signalName)) return level;
    }
    return null;
  };

  const activeStabilityLevels = component.status?.stability
    ? Object.keys(component.status.stability)
    : [];

  const sourceHref = collectorReleaseContext({ searchParams }).sourceHref(component, version);
  const sourceLinks = component.module
    ? Object.entries(component.source_urls ?? {}).sort(([a], [b]) => a.localeCompare(b))
    : sourceHref
      ? [["", sourceHref]]
      : [];

  const typeDesc = t(`detail.typeDescriptions.${component.type}`, { defaultValue: "" });

  const seo = deriveCollectorMeta({
    id: `${component.distribution}-${component.name}`,
    name: component.name,
    distribution: component.distribution,
    display_name: component.display_name,
    description: component.description,
    type: component.type,
  });

  return (
    <PageContainer>
      <Seo title={seo.title} description={seo.description} />
      <BackButton fallbackTo={COLLECTOR_LIST_PATH} />
      {component.metadata_available === false && (
        <DetailCard>
          <p>{t("detail.metadataUnavailable")}</p>
          <ul>
            {Object.entries(component.module_versions ?? {}).map(([dist, moduleVersion]) => (
              <li key={dist}>
                {dist}: {moduleVersion}
              </li>
            ))}
          </ul>
        </DetailCard>
      )}

      <div className="mt-3 space-y-6">
        {deprecatedEntry && (
          <DetailCard className="border-[hsl(var(--color-error-hsl)/0.3)] bg-[hsl(var(--color-error-hsl)/0.1)]">
            <div className="flex gap-4" role="note">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-[hsl(var(--color-error-hsl))]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">{t("deprecated.title")}</p>
                <p className="text-muted-foreground mt-1 text-sm">
                  {t("deprecated.lead", {
                    lastVersion: deprecatedEntry.last_version,
                    removedVersion: deprecatedEntry.deprecated_in_version,
                  })}
                </p>
              </div>
            </div>
          </DetailCard>
        )}
        <header className="border-border/60 bg-card/80 relative overflow-hidden rounded-lg border p-8">
          <div className="bg-gradient-radial from-otel-blue/5 via-otel-orange/2 absolute inset-0 to-transparent opacity-50" />

          <div className="absolute inset-0 opacity-5">
            <div className="h-full w-full bg-[linear-gradient(hsl(var(--border-hsl))_1px,transparent_1px),linear-gradient(90deg,hsl(var(--border-hsl))_1px,transparent_1px)] bg-[size:32px_32px]" />
          </div>

          <div className="relative z-10 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-3">
                <div className="flex items-center gap-2">
                  <GlowBadge variant="info" className="text-xs tracking-wider uppercase">
                    {component.type}
                  </GlowBadge>
                  <GlowBadge variant="muted" className="text-xs tracking-wider uppercase">
                    {component.distribution}
                  </GlowBadge>
                  {deprecatedView && (
                    <GlowBadge variant="error" className="text-xs tracking-wider uppercase">
                      {t("filters.stability.deprecated")}
                    </GlowBadge>
                  )}
                </div>
                <h1 className="text-3xl leading-tight font-bold md:text-4xl">
                  <span className="from-otel-orange to-otel-blue bg-gradient-to-r bg-clip-text text-transparent">
                    {component.display_name || component.name}
                  </span>
                </h1>
                <p className="text-sm">
                  <code className="bg-muted text-foreground/80 rounded px-2 py-1">
                    {component.name}
                  </code>
                </p>
              </div>
            </div>

            {component.description && (
              <p className="text-muted-foreground max-w-4xl text-base leading-relaxed">
                {renderWithInlineCode(component.description)}
              </p>
            )}
          </div>
        </header>

        <div className="border-border/60 bg-card/80 relative overflow-hidden rounded-lg border">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="relative z-10">
            <div className="px-6 pt-4">
              <SegmentedTabList
                value={activeTab}
                tabs={[
                  {
                    value: "details",
                    label: t("detail.tabs.details"),
                    icon: <Info className="h-4 w-4" aria-hidden="true" />,
                  },
                  {
                    value: "status",
                    label: t("detail.tabs.stability"),
                    icon: <Check className="h-4 w-4" aria-hidden="true" />,
                  },
                  ...(component.metrics && Object.keys(component.metrics).length > 0
                    ? [
                        {
                          value: "telemetry",
                          label: t("detail.tabs.telemetry"),
                          icon: <Activity className="h-4 w-4" aria-hidden="true" />,
                        },
                      ]
                    : []),
                  ...(component.telemetry?.metrics &&
                  Object.keys(component.telemetry.metrics).length > 0
                    ? [
                        {
                          value: "internal-telemetry",
                          label: t("detail.tabs.internalTelemetry"),
                          icon: <Gauge className="h-4 w-4" aria-hidden="true" />,
                        },
                      ]
                    : []),
                  ...(component.feature_gates && component.feature_gates.length > 0
                    ? [
                        {
                          value: "feature-gates",
                          label: t("detail.tabs.featureGates"),
                          icon: <Flag className="h-4 w-4" aria-hidden="true" />,
                        },
                      ]
                    : []),
                  ...(component.markdown_hash
                    ? [
                        {
                          value: "readme",
                          label: t("detail.tabs.readme"),
                          icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
                        },
                      ]
                    : []),
                ]}
              />
            </div>

            <TabsContent value="details" className="mt-0 p-6">
              <div className="space-y-10">
                <div className="grid gap-6 md:grid-cols-2">
                  <DetailCard withGrid>
                    <div className="space-y-4">
                      <h2 className="border-border/50 mb-4 border-b pb-2 text-lg font-semibold">
                        {t("detail.sections.componentInfo")}
                      </h2>
                      <div>
                        <h4 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                          {t("detail.labels.type")}
                        </h4>
                        <div className="mt-1 flex items-start gap-2 text-sm">
                          <Check
                            className="text-secondary mt-0.5 h-4 w-4 flex-shrink-0"
                            aria-hidden="true"
                          />
                          <div>
                            <span className="font-medium capitalize">{component.type}</span>
                            {typeDesc && (
                              <p className="text-muted-foreground mt-0.5 text-xs">{typeDesc}</p>
                            )}
                          </div>
                        </div>
                      </div>
                      <div>
                        <h4 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                          {t("detail.labels.version")}
                        </h4>
                        <p className="mt-1 text-sm font-medium">{version}</p>
                      </div>
                      <div>
                        <h4 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                          {t("detail.labels.sourceRepository")}
                        </h4>
                        <p
                          className={`mt-1 text-sm font-medium ${component.module ? "break-all" : "capitalize"}`}
                        >
                          {component.module ?? component.distribution}
                        </p>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                          {t("detail.labels.sourceRepositoryHint")}
                        </p>
                      </div>
                    </div>
                  </DetailCard>

                  <DetailCard>
                    <div className="space-y-4">
                      <h2 className="border-border/50 mb-4 border-b pb-2 text-lg font-semibold">
                        {t("detail.sections.linksResources")}
                      </h2>
                      {sourceLinks.map(([moduleVersion, href]) => (
                        <a
                          key={href}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="border-border/50 hover:bg-muted/50 group flex items-center gap-3 rounded-lg border p-3 transition-colors"
                        >
                          {href.startsWith("https://github.com/") ? (
                            <GitHubIcon className="text-secondary h-5 w-5 transition-transform group-hover:scale-110" />
                          ) : (
                            <ExternalLink className="text-secondary h-5 w-5" aria-hidden />
                          )}
                          <div>
                            <p className="text-sm font-medium">
                              {t("detail.links.sourceCode")}
                              {moduleVersion ? ` (${moduleVersion})` : ""}
                            </p>
                            <p className="text-muted-foreground text-xs">
                              {t(
                                href.startsWith("https://github.com/")
                                  ? "detail.links.viewOnGithub"
                                  : "detail.links.viewModuleSource"
                              )}
                            </p>
                          </div>
                          <ExternalLink className="text-muted-foreground ml-auto h-4 w-4" />
                        </a>
                      ))}
                    </div>
                  </DetailCard>
                </div>

                {component.status?.distributions && component.status.distributions.length > 0 ? (
                  <div className="space-y-6">
                    <div>
                      <SectionHeader>{t("detail.sections.distributionAvailability")}</SectionHeader>
                      <p className="text-muted-foreground mt-2 text-sm">
                        {t("detail.distributions.packaged")}
                      </p>
                    </div>

                    <div className="grid gap-6 md:grid-cols-2">
                      {component.status.distributions.map((dist) => {
                        const distInfo = getDistributionInfo(dist);
                        return (
                          <div
                            key={dist}
                            className="border-border/60 bg-card flex flex-col justify-between rounded-lg border p-5 shadow-sm"
                          >
                            <div>
                              <h3 className="mb-2 text-lg font-bold capitalize">{distInfo.name}</h3>
                              <p className="text-muted-foreground mb-4 text-sm">{distInfo.desc}</p>
                            </div>

                            <div className="mt-auto space-y-3">
                              {distInfo.cmd && (
                                <div className="bg-muted text-foreground overflow-x-auto rounded-md p-3 font-mono text-xs">
                                  <span className="text-muted-foreground">{distInfo.cmdLabel}</span>
                                  <br />
                                  {distInfo.cmd}
                                </div>
                              )}
                              {distInfo.url && (
                                <a
                                  href={distInfo.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
                                >
                                  {t("detail.links.viewDocumentation")}{" "}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <SectionHeader>{t("detail.sections.distributionAvailability")}</SectionHeader>
                    <div className="border-border/60 bg-card flex items-center justify-center rounded-lg border p-8 shadow-sm">
                      <p className="text-muted-foreground text-sm">
                        {t("detail.distributions.noInfo")}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="status" className="mt-0 p-6">
              {component.status ? (
                <div className="space-y-10">
                  <div className="space-y-6">
                    <SectionHeader>{t("detail.sections.stabilityLevels")}</SectionHeader>
                    <div className="border-border/60 bg-card overflow-x-auto rounded-lg border shadow-sm">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-muted/30">
                          <tr>
                            {dynamicSignals.map((signal) => (
                              <th
                                key={signal}
                                scope="col"
                                className="border-border/60 text-muted-foreground border-b p-4 font-semibold capitalize"
                              >
                                {signal.replace(/_/g, " ")}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="divide-border/30 divide-x">
                            {dynamicSignals.map((signal) => {
                              const level = getSignalStability(signal);
                              return (
                                <td key={signal} className="p-4 align-top">
                                  {level ? (
                                    <GlowBadge
                                      variant={getBadgeVariant(level)}
                                      className="text-xs capitalize"
                                    >
                                      {getStabilityLabel(level)}
                                    </GlowBadge>
                                  ) : (
                                    <span className="text-muted-foreground/50 font-mono">-</span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {activeStabilityLevels.length > 0 && (
                    <div className="space-y-4">
                      <h4 className="text-lg font-semibold">
                        {t("detail.sections.stabilityLegend")}
                      </h4>
                      <div className="grid gap-4 md:grid-cols-2">
                        {activeStabilityLevels.map((level) => {
                          const desc = t(`detail.stabilityDescriptions.${level.toLowerCase()}`, {
                            defaultValue: "",
                          });
                          if (!desc) return null;
                          return (
                            <div
                              key={level}
                              className="border-border/50 bg-card hover:bg-muted/20 rounded-lg border p-4 shadow-sm transition-colors"
                            >
                              <GlowBadge
                                variant={getBadgeVariant(level)}
                                className="w-fit text-xs capitalize"
                              >
                                {getStabilityLabel(level)}
                              </GlowBadge>
                              <p className="text-muted-foreground mt-2 text-sm">{desc}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center">
                  <AlertCircle className="text-muted-foreground/30 mx-auto h-12 w-12" />
                  <p className="text-muted-foreground mt-4">{t("detail.noStability")}</p>
                </div>
              )}
            </TabsContent>

            {component.metrics && Object.keys(component.metrics).length > 0 && (
              <TabsContent value="telemetry" className="mt-0 p-6">
                <CollectorTelemetryTab
                  metrics={component.metrics}
                  attributes={component.attributes}
                  resourceAttributes={component.resource_attributes}
                />
              </TabsContent>
            )}

            {component.telemetry?.metrics &&
              Object.keys(component.telemetry.metrics).length > 0 && (
                <TabsContent value="internal-telemetry" className="mt-0 p-6">
                  <div className="space-y-8">
                    <div className="flex justify-center">
                      <div
                        className="border-border inline-flex w-full rounded-lg border bg-transparent p-1 sm:w-auto"
                        role="group"
                      >
                        <button
                          type="button"
                          onClick={() => setShowInternalTelemetryComparison(false)}
                          aria-pressed={!showInternalTelemetryComparison}
                          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-300 ease-in-out sm:flex-none ${
                            !showInternalTelemetryComparison
                              ? "bg-card text-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {t("detail.view.current")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowInternalTelemetryComparison(true)}
                          aria-pressed={showInternalTelemetryComparison}
                          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-300 ease-in-out sm:flex-none ${
                            showInternalTelemetryComparison
                              ? "bg-card text-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {t("detail.view.comparison")}
                        </button>
                      </div>
                    </div>

                    {!showInternalTelemetryComparison ? (
                      <CollectorTelemetryTab
                        metrics={component.telemetry.metrics}
                        attributes={component.attributes}
                        resourceAttributes={component.resource_attributes}
                      />
                    ) : versionData ? (
                      <TelemetryComparisonSection
                        distribution={component.distribution}
                        name={component.name}
                        versions={versionData.versions}
                        currentVersion={version}
                      />
                    ) : versionsError ? (
                      <div className="flex min-h-[200px] items-center justify-center">
                        <div className="max-w-2xl rounded-lg border border-red-500/30 bg-red-500/10 p-6">
                          <div className="flex items-start gap-3">
                            <AlertCircle
                              className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-600 dark:text-red-400"
                              aria-hidden="true"
                            />
                            <div className="space-y-1">
                              <p className="font-medium text-red-700 dark:text-red-400">
                                {t("detail.view.comparisonUnavailable.title")}
                              </p>
                              <p className="text-sm text-red-700 dark:text-red-400">
                                {t("detail.view.comparisonUnavailable.message")}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex min-h-[300px] items-center justify-center">
                        <Loader size="sm" label={t("detail.loading.title")} />
                      </div>
                    )}
                  </div>
                </TabsContent>
              )}

            {component.feature_gates && component.feature_gates.length > 0 && (
              <TabsContent value="feature-gates" className="mt-0 p-6">
                <CollectorFeatureGatesTab
                  key={`${component.id}-${version}`}
                  featureGates={component.feature_gates}
                />
              </TabsContent>
            )}

            {component.markdown_hash && (
              <TabsContent value="readme" className="mt-0 p-4 sm:p-6">
                <CollectorReadmeTab name={component.name} markdownHash={component.markdown_hash} />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </div>
    </PageContainer>
  );
}
