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
import { LambdaLayerNotice } from "@/features/collector/components/lambda-layer-notice";
import { LAMBDA_DISTRIBUTION, resolveLambdaLayer } from "@/lib/lambda-layer";
import { useMemo, useState } from "react";
import { useParams, useNavigate, Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Search,
  Loader2,
  ChevronRight,
  Box,
  Layers,
  Send,
  Plug,
  Workflow,
  ChevronDown,
  AlertCircle,
} from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { Seo } from "@/components/seo/seo";
import { BackButton } from "@/components/ui/back-button";
import { GlowBadge } from "@/components/ui/glow-badge";
import { DetailCard } from "@/components/ui/detail-card";
import { SignalBadge } from "@/components/ui/signal-badge";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import {
  useCollectorComponents,
  useCollectorDeprecations,
  useCollectorVersions,
} from "@/hooks/use-collector-data";
import { getPresentSignals, SIGNAL_ORDER, type CollectorSignal } from "./utils/signal-badge-info";
import { SIGNAL_STYLES, getSignalFilterClasses } from "./styles/signal-styles";
import type { DeprecatedIndexComponent, IndexComponent, Stability } from "@/types/collector";

type ComponentTypeFilter =
  | "all"
  | "receiver"
  | "processor"
  | "exporter"
  | "extension"
  | "connector";
type DistributionFilter = string;
type StabilityFilter = Stability | "all";

// Ranked most-to-least stable, matching the detail page's stability legend ordering.
const STABILITY_OPTIONS: Stability[] = [
  "stable",
  "beta",
  "alpha",
  "development",
  "deprecated",
  "unmaintained",
];

function getTypeFilter(value: string | null): ComponentTypeFilter {
  switch (value) {
    case "receiver":
    case "processor":
    case "exporter":
    case "extension":
    case "connector":
      return value;
    default:
      return "all";
  }
}

function getDistributionFilter(value: string | null): DistributionFilter {
  return value?.trim() || "all";
}

function getStabilityFilter(value: string | null): StabilityFilter {
  switch (value) {
    case "alpha":
    case "beta":
    case "stable":
    case "deprecated":
    case "unmaintained":
    case "development":
      return value;
    default:
      return "all";
  }
}

function getSignalFilter(values: string[]): Set<CollectorSignal> {
  const known: readonly string[] = SIGNAL_ORDER;
  return new Set(values.filter((v): v is CollectorSignal => known.includes(v)));
}

const getIcon = (type: string) => {
  switch (type) {
    case "receiver":
      return <Box className="h-4 w-4" aria-hidden="true" />;
    case "processor":
      return <Layers className="h-4 w-4" aria-hidden="true" />;
    case "exporter":
      return <Send className="h-4 w-4" aria-hidden="true" />;
    case "extension":
      return <Plug className="h-4 w-4" aria-hidden="true" />;
    case "connector":
      return <Workflow className="h-4 w-4" aria-hidden="true" />;
    default:
      return <Box className="h-4 w-4" aria-hidden="true" />;
  }
};

function CollectorComponentsContent({ urlVersion }: { urlVersion?: string }) {
  const { t } = useTranslation("collector");
  const { t: tList } = useTranslation("list");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const versionQuery = searchParams.get("version");
  const typeQuery = searchParams.get("type");
  const distributionQuery = searchParams.get("distribution");
  const stabilityQuery = searchParams.get("stability");
  const signalsParam = searchParams.getAll("signal").join(",");
  // The redesigned list rewrites `search` to `q`, so read both when coming back from it.
  const urlSearch = searchParams.get("search") || searchParams.get("q") || "";
  const [searchQuery, setSearchQuery] = useState(urlSearch);

  const [syncedUrlSearch, setSyncedUrlSearch] = useState(urlSearch);
  if (syncedUrlSearch !== urlSearch) {
    setSyncedUrlSearch(urlSearch);
    setSearchQuery(urlSearch);
  }

  const typeFilter = useMemo(() => getTypeFilter(typeQuery), [typeQuery]);

  const distributionFilter = useMemo(
    () => getDistributionFilter(distributionQuery),
    [distributionQuery]
  );

  const stabilityFilter = useMemo(() => getStabilityFilter(stabilityQuery), [stabilityQuery]);

  const signalFilter = useMemo(
    () => getSignalFilter(signalsParam ? signalsParam.split(",") : []),
    [signalsParam]
  );

  const {
    data: versionData,
    loading: versionsLoading,
    error: versionsError,
  } = useCollectorVersions();

  const currentVersion = useMemo(() => {
    if (urlVersion) return urlVersion;
    if (versionQuery === "deprecated") return versionQuery;
    return "";
  }, [urlVersion, versionQuery]);
  const deprecatedView = currentVersion === "deprecated";

  const componentsQuery = useCollectorComponents(deprecatedView ? null : currentVersion);
  const deprecationsQuery = useCollectorDeprecations(deprecatedView);
  const components: (IndexComponent | DeprecatedIndexComponent)[] | null | undefined =
    deprecatedView ? deprecationsQuery.data?.components : componentsQuery.data;
  const componentsLoading = deprecatedView ? deprecationsQuery.loading : componentsQuery.loading;
  const componentsError = deprecatedView ? deprecationsQuery.error : componentsQuery.error;

  const allDistributions = useMemo(() => {
    if (!components) return ["core", "contrib"];
    const set = new Set<string>();
    for (const comp of components) {
      if (comp.distributions) {
        for (const d of comp.distributions) {
          if (d) set.add(d.toLowerCase());
        }
      } else if (comp.distribution) {
        set.add(comp.distribution.toLowerCase());
      }
    }
    set.add("core");
    set.add("contrib");
    return Array.from(set).sort();
  }, [components]);

  const availableVersions = useMemo(() => {
    if (!versionData?.versions) return [];
    if (distributionFilter === "all") return versionData.versions;
    // Keep a pinned version listed even if the distribution isn't in it, so the select shows the
    // release whose data is loaded rather than falling back to "Latest".
    return versionData.versions.filter(
      (v) =>
        !v.distributions ||
        v.distributions.includes(distributionFilter) ||
        v.version === currentVersion
    );
  }, [versionData, distributionFilter, currentVersion]);

  const selectedVersion = useMemo(() => {
    if (deprecatedView) return "deprecated";
    if (currentVersion && availableVersions.some((v) => v.version === currentVersion)) {
      return currentVersion;
    }
    return "";
  }, [deprecatedView, currentVersion, availableVersions]);

  const filteredComponents = useMemo(() => {
    if (!components) return [];

    return components.filter((comp) => {
      const matchesSearch =
        comp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        comp.display_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        comp.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType = typeFilter === "all" || comp.type === typeFilter;
      const compDistributions = comp.distributions ?? [comp.distribution];
      const matchesDistribution =
        distributionFilter === "all" || compDistributions.includes(distributionFilter);
      const matchesStability =
        stabilityFilter === "all" ||
        (deprecatedView ? stabilityFilter === "deprecated" : comp.stability === stabilityFilter);
      // AND semantics, matching the Java Agent telemetry filter: a component matches only if it
      // supports every currently-selected signal.
      const presentSignals = getPresentSignals(comp);
      const matchesSignal =
        signalFilter.size === 0 ||
        Array.from(signalFilter).every((s) => presentSignals.includes(s));
      return (
        matchesSearch && matchesType && matchesDistribution && matchesStability && matchesSignal
      );
    });
  }, [
    components,
    deprecatedView,
    distributionFilter,
    searchQuery,
    typeFilter,
    stabilityFilter,
    signalFilter,
  ]);

  const lambdaLayer =
    distributionFilter === LAMBDA_DISTRIBUTION && !deprecatedView
      ? resolveLambdaLayer(versionData, currentVersion)
      : null;

  const handleVersionChange = (val: string) => {
    const params = new URLSearchParams(searchParams);
    if (val === "deprecated") {
      params.set("version", val);
    } else {
      params.delete("version");
    }
    void navigate({
      pathname:
        val === "deprecated" || !val ? "/collector/components" : `/collector/components/${val}`,
      search: params.size > 0 ? `?${params.toString()}` : "",
    });
  };

  const handleTypeFilterChange = (newType: string) => {
    const params = new URLSearchParams(searchParams);
    if (newType === "all") {
      params.delete("type");
    } else {
      params.set("type", newType);
    }
    setSearchParams(params);
  };

  const getDetailLink = (component: { distribution: string; name: string }) => {
    const params = new URLSearchParams(searchParams);
    if (deprecatedView) {
      params.set("version", "deprecated");
    } else if (currentVersion) {
      params.set("version", currentVersion);
    } else {
      params.delete("version");
    }

    return {
      pathname: `/collector/components/${component.distribution}/${component.name}`,
      search: params.size > 0 ? `?${params.toString()}` : "",
    };
  };

  const handleDistributionFilterChange = (newDistribution: string) => {
    const params = new URLSearchParams(searchParams);
    if (newDistribution === "all") {
      params.delete("distribution");
      if (currentVersion !== "deprecated") {
        params.delete("version");
      }
      if (urlVersion) {
        void navigate({
          pathname: "/collector/components",
          search: params.size > 0 ? `?${params.toString()}` : "",
        });
        return;
      }
    } else {
      params.set("distribution", newDistribution);
      if (currentVersion && currentVersion !== "deprecated") {
        const hasVersion = versionData?.versions.some(
          (v) =>
            v.version === currentVersion &&
            (!v.distributions || v.distributions.includes(newDistribution))
        );
        if (!hasVersion) {
          params.delete("version");
          if (urlVersion) {
            void navigate({
              pathname: "/collector/components",
              search: params.size > 0 ? `?${params.toString()}` : "",
            });
            return;
          }
        }
      }
    }
    setSearchParams(params);
  };

  const handleStabilityFilterChange = (newStability: string) => {
    const params = new URLSearchParams(searchParams);
    if (newStability === "all") {
      params.delete("stability");
    } else {
      params.set("stability", newStability);
    }
    setSearchParams(params);
  };

  const handleSignalFilterToggle = (signal: CollectorSignal) => {
    const params = new URLSearchParams(searchParams);
    const current = getSignalFilter(params.getAll("signal"));
    if (current.has(signal)) {
      current.delete(signal);
    } else {
      current.add(signal);
    }
    params.delete("signal");
    for (const s of SIGNAL_ORDER) {
      if (current.has(s)) {
        params.append("signal", s);
      }
    }
    setSearchParams(params);
  };

  return (
    <>
      {/* Pin canonical to the version-less list so /collector/components/:version variants dedupe. */}
      <Seo pathname="/collector/components" />
      <div className="border-border/60 bg-surface-card shadow-surface relative overflow-hidden rounded-xl border p-6">
        <div className="bg-gradient-radial from-secondary/5 via-primary/2 absolute inset-0 to-transparent opacity-50" />

        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end">
          <div className="flex-1 space-y-2">
            <label htmlFor="search" className="text-muted-foreground text-sm font-medium">
              {t("filters.search.label")}
            </label>
            <div className="relative">
              <Search
                className="text-muted-foreground/60 absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="search"
                type="text"
                placeholder={t("filters.search.placeholder")}
                className="border-border/60 bg-background/80 focus:border-primary/50 focus:ring-primary/20 w-full rounded-lg border py-2.5 pr-4 pl-10 text-sm backdrop-blur-sm transition-all duration-200 focus:ring-2 focus:outline-none"
                value={searchQuery}
                onChange={(e) => {
                  const value = e.target.value;
                  setSearchQuery(value);
                  setSearchParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.delete("q");
                      if (value) {
                        next.set("search", value);
                      } else {
                        next.delete("search");
                      }
                      return next;
                    },
                    { replace: true }
                  );
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <div className="space-y-2">
              <label htmlFor="type-filter" className="text-muted-foreground text-sm font-medium">
                {t("filters.type.label")}
              </label>
              <div className="relative">
                <select
                  id="type-filter"
                  value={typeFilter}
                  onChange={(e) => handleTypeFilterChange(e.target.value)}
                  className="border-border/60 bg-background/80 focus:border-primary/50 focus:ring-primary/20 w-[160px] cursor-pointer appearance-none rounded-lg border py-2.5 pr-10 pl-3 text-sm font-medium backdrop-blur-sm transition-all duration-200 focus:ring-2 focus:outline-none"
                >
                  <option value="all">{t("filters.type.all")}</option>
                  <option value="receiver">{t("filters.type.receiver")}</option>
                  <option value="processor">{t("filters.type.processor")}</option>
                  <option value="exporter">{t("filters.type.exporter")}</option>
                  <option value="extension">{t("filters.type.extension")}</option>
                  <option value="connector">{t("filters.type.connector")}</option>
                </select>
                <ChevronDown
                  className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="stability-filter"
                className="text-muted-foreground text-sm font-medium"
              >
                {t("filters.stability.label")}
              </label>
              <div className="relative">
                <select
                  id="stability-filter"
                  value={stabilityFilter}
                  onChange={(e) => handleStabilityFilterChange(e.target.value)}
                  className="border-border/60 bg-background/80 focus:border-primary/50 focus:ring-primary/20 w-[160px] cursor-pointer appearance-none rounded-lg border py-2.5 pr-10 pl-3 text-sm font-medium backdrop-blur-sm transition-all duration-200 focus:ring-2 focus:outline-none"
                >
                  <option value="all">{t("filters.stability.all")}</option>
                  {STABILITY_OPTIONS.map((level) => (
                    <option key={level} value={level}>
                      {t(`filters.stability.${level}`)}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>
            </div>

            {(distributionFilter !== "all" || deprecatedView || Boolean(urlVersion)) && (
              <div className="space-y-2">
                <label
                  htmlFor="version-select"
                  className="text-muted-foreground text-sm font-medium"
                >
                  {t("filters.version.label")}
                </label>
                <div className="relative">
                  <select
                    id="version-select"
                    value={selectedVersion}
                    onChange={(e) => handleVersionChange(e.target.value)}
                    disabled={versionsLoading}
                    className="border-border/60 bg-background/80 focus:border-primary/50 focus:ring-primary/20 w-[160px] cursor-pointer appearance-none rounded-lg border py-2.5 pr-10 pl-3 text-sm font-medium backdrop-blur-sm transition-all duration-200 focus:ring-2 focus:outline-none disabled:opacity-50"
                  >
                    {/* Gated on the version list: before it resolves there is no "" option to match,
                        and a select falls back to displaying its first option when the value matches
                        none — so an ungated option here labels the loading state "Deprecated". */}
                    {versionData && (
                      <option value="deprecated">{t("filters.version.deprecated")}</option>
                    )}
                    {versionData && <option value="">{t("filters.version.latestOption")}</option>}
                    {availableVersions.map((v) => {
                      const isLatestForDist =
                        distributionFilter !== "all" &&
                        versionData?.distributions?.[distributionFilter]
                          ? v.version === versionData.distributions[distributionFilter].latest
                          : v.is_latest;
                      return (
                        <option key={v.version} value={v.version}>
                          v{v.version} {isLatestForDist ? t("filters.version.latest") : ""}
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown
                    className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                    aria-hidden="true"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label
                htmlFor="distribution-filter"
                className="text-muted-foreground text-sm font-medium"
              >
                {t("filters.distribution.label")}
              </label>
              <div className="relative">
                <select
                  id="distribution-filter"
                  value={distributionFilter}
                  onChange={(e) => handleDistributionFilterChange(e.target.value)}
                  className="border-border/60 bg-background/80 focus:border-primary/50 focus:ring-primary/20 w-[160px] cursor-pointer appearance-none rounded-lg border py-2.5 pr-10 pl-3 text-sm font-medium backdrop-blur-sm transition-all duration-200 focus:ring-2 focus:outline-none"
                >
                  <option value="all">{t("filters.distribution.all")}</option>
                  {allDistributions.map((dist) => (
                    <option key={dist} value={dist}>
                      {t(`filters.distribution.${dist}`, {
                        defaultValue: dist.charAt(0).toUpperCase() + dist.slice(1),
                      })}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-6 space-y-3">
          <div className="text-muted-foreground text-sm font-medium">
            {t("filters.signal.label")}
          </div>
          <div className="flex flex-wrap gap-2">
            {SIGNAL_ORDER.map((signal) => (
              <button
                key={signal}
                type="button"
                onClick={() => handleSignalFilterToggle(signal)}
                aria-pressed={signalFilter.has(signal)}
                className={`rounded-lg border-2 px-4 py-2 text-sm font-medium transition-all duration-200 ${getSignalFilterClasses(
                  signal,
                  signalFilter.has(signal)
                )}`}
              >
                {t(`card.badges.${signal}.label`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {lambdaLayer && <LambdaLayerNotice layer={lambdaLayer} />}

      {componentsError || versionsError ? (
        <div className="flex flex-col items-center justify-center space-y-4 py-32 text-center text-red-500">
          <AlertCircle className="mx-auto h-12 w-12 opacity-50" aria-hidden="true" />
          <h3 className="text-xl font-semibold">{t("states.error.title")}</h3>
          <p className="text-muted-foreground">{t("states.error.description")}</p>
        </div>
      ) : componentsLoading ||
        versionsLoading ||
        components === null ||
        components === undefined ? (
        <div className="flex flex-col items-center justify-center space-y-4 py-32">
          <div className="inline-flex animate-pulse rounded-full p-4 shadow-[0_0_60px_hsl(var(--primary-hsl)/0.2)]">
            <Loader2 className="text-primary h-10 w-10 animate-spin" aria-hidden="true" />
          </div>
          <p className="text-muted-foreground text-sm font-medium">{t("states.loading")}</p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="border-border/40 flex items-center justify-between border-b pb-4">
            <div className="text-muted-foreground text-sm font-medium">
              {t("results.showingCount", { count: filteredComponents.length })}
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredComponents.length > 0 ? (
              filteredComponents.map((comp) => (
                <Link
                  key={comp.id}
                  to={getDetailLink(comp)}
                  className="group focus-visible:ring-primary block rounded-xl outline-none focus-visible:ring-2"
                >
                  <DetailCard
                    withHoverEffect
                    className="border-border/50 group-hover:border-primary/30 h-full transition-colors"
                  >
                    <div className="flex h-full flex-col space-y-4">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="bg-primary/10 text-primary flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110">
                            {getIcon(comp.type)}
                          </div>
                          <div className="space-y-1">
                            <GlowBadge
                              variant="muted"
                              className="text-[10px] font-bold tracking-widest uppercase"
                            >
                              {comp.type}
                            </GlowBadge>
                          </div>
                        </div>
                        <ChevronRight
                          className="text-muted-foreground/40 h-5 w-5 opacity-0 transition-all duration-300 group-hover:translate-x-1 group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="group-hover:text-primary text-lg leading-tight font-bold transition-colors">
                          {comp.display_name || comp.name}
                        </h3>
                        <div className="flex items-center gap-2">
                          <code className="text-muted-foreground bg-muted/50 rounded px-1.5 py-0.5 font-mono text-[11px]">
                            {comp.name}
                          </code>
                          <span className="text-muted-foreground/60 text-[10px] font-medium tracking-tighter uppercase">
                            {comp.distribution}
                          </span>
                        </div>
                      </div>

                      <p className="text-muted-foreground/80 line-clamp-3 flex-1 text-sm leading-relaxed">
                        {comp.description
                          ? renderWithInlineCode(comp.description)
                          : t("card.defaultDescription")}
                      </p>

                      <div className="border-border/10 flex flex-wrap items-center gap-2 border-t pt-2">
                        {(deprecatedView || comp.stability) && (
                          <GlowBadge
                            variant={
                              deprecatedView
                                ? "warning"
                                : comp.stability === "stable"
                                  ? "success"
                                  : "info"
                            }
                            className="px-2 py-0 text-[9px]"
                          >
                            {deprecatedView ? t("filters.stability.deprecated") : comp.stability}
                          </GlowBadge>
                        )}
                        {deprecatedView && "deprecated_in_version" in comp && (
                          <span className="text-muted-foreground text-xs">
                            {tList("deprecated.removedIn", {
                              version: comp.deprecated_in_version,
                            })}
                          </span>
                        )}
                        {getPresentSignals(comp).map((signal) => (
                          <SignalBadge
                            key={signal}
                            label={t(`card.badges.${signal}.label`)}
                            tooltip={t(`card.badges.${signal}.tooltip`)}
                            ariaLabel={t(`card.badges.${signal}.ariaLabel`)}
                            active={false}
                            styles={SIGNAL_STYLES[signal]}
                            size="compact"
                          />
                        ))}
                      </div>
                    </div>
                  </DetailCard>
                </Link>
              ))
            ) : (
              <div className="border-border/40 col-span-full rounded-2xl border-2 border-dashed py-32 text-center">
                <div className="bg-muted/10 mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full">
                  <Search className="text-muted-foreground/30 h-8 w-8" aria-hidden="true" />
                </div>
                <h3 className="text-foreground text-xl font-semibold">{t("card.empty.title")}</h3>
                <p className="text-muted-foreground mx-auto mt-2 max-w-xs">
                  {t("card.empty.description")}
                </p>
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setSearchParams(new URLSearchParams());
                  }}
                  className="text-primary mt-6 text-sm font-semibold hover:underline"
                >
                  {t("card.empty.clearFilters")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function CollectorComponentsPage() {
  const { t } = useTranslation("collector");
  const { version: urlVersion } = useParams<{ version: string }>();

  return (
    <PageContainer>
      <div className="space-y-8">
        <BackButton />
        <header className="space-y-4">
          <h1 className="text-foreground text-4xl font-bold tracking-tight sm:text-5xl">
            {t("header.title")}{" "}
            <span className="text-gradient-brand">{t("header.titleAccent")}</span>
          </h1>
          <p className="text-muted-foreground max-w-2xl text-lg leading-relaxed">
            {t("header.description")}
          </p>
        </header>

        <CollectorComponentsContent urlVersion={urlVersion} />
      </div>
    </PageContainer>
  );
}

export default CollectorComponentsPage;
