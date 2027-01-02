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

import { ChevronRight, Filter, Loader2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { Seo } from "@/components/seo/seo";
import { CopyButton } from "@/components/ui/copy-button";
import { YamlCodeBlock } from "@/features/java-agent/configuration/components/yaml-code-block";
import { formatDeclarativeYaml, getStabilityLabel } from "@/features/java-agent/utils/format";
import { loadGlobalConfigurations } from "@/lib/api/javaagent-data";
import type { Configuration } from "@/types/javaagent";
import { SubNav } from "@/v1/components/layout/sub-nav";
import { renderInlineMarkdown } from "@/v1/lib/render-inline-markdown";
import { Pagination } from "@/v1/components/list/controls";
import { FacetPanelShell } from "@/v1/components/list/facet-panel";
import { CheckboxFacet, SearchFacet, type FacetOption } from "@/v1/components/list/facets";

export type ConfigurationFormat = "system-property" | "declarative";
type ConfigStability = "stable" | "development";

interface GlobalConfiguration extends Configuration {
  instrumentations?: string[];
}

const PAGE_SIZE = 60;
const STABILITIES: readonly ConfigStability[] = ["stable", "development"];

function getConfigStability(config: Configuration): ConfigStability {
  return config.declarative_name && getStabilityLabel(config.declarative_name) === "development"
    ? "development"
    : "stable";
}

function parseMultiParam(raw: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
    )
  ).sort();
}

function parsePageParam(raw: string | null): number {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function matchesSearch(config: GlobalConfiguration, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    config.name.toLowerCase().includes(q) ||
    (config.description?.toLowerCase().includes(q) ?? false) ||
    (config.declarative_name?.toLowerCase().includes(q) ?? false) ||
    (config.instrumentations?.some((inst) => inst.toLowerCase().includes(q)) ?? false)
  );
}

function useGlobalConfigurations() {
  const { t } = useTranslation("java-agent");
  const [data, setData] = useState<GlobalConfiguration[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadGlobalConfigurations()
      .then((configs: unknown) => {
        if (!active) return;
        setData(configs as GlobalConfiguration[]);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        console.error("Failed to fetch configurations:", err);
        setError(t("configTabs.loadError"));
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  return { data, isLoading, error };
}

interface ConfigCardV1Props {
  config: GlobalConfiguration;
  format: ConfigurationFormat;
}

function ConfigCardV1({ config, format }: ConfigCardV1Props) {
  const { t } = useTranslation("java-agent");
  const stability = getConfigStability(config);
  const showDeclarative = format === "declarative" && Boolean(config.declarative_name);
  const yamlCode = config.declarative_name
    ? formatDeclarativeYaml(config.declarative_name, "<value>")
    : "";
  const copyText = showDeclarative ? yamlCode : config.name;

  const hasDefault = config.default !== undefined;
  const isEmptyDefault = config.default === "" || config.default === null;
  const defaultValue = isEmptyDefault
    ? t("configCard.emptyDefault")
    : typeof config.default === "boolean"
      ? config.default.toString()
      : String(config.default);

  return (
    <article className="td-jcfg-card">
      <div className="td-jcfg-card__top">
        <div className="td-jcfg-card__name-wrap" data-testid="config-name">
          {showDeclarative ? (
            <YamlCodeBlock code={yamlCode} className="td-jcfg-card__yaml" />
          ) : (
            <code className="td-jcfg-card__prop">{config.name}</code>
          )}
        </div>
        <div className="td-jcfg-card__actions">
          <span className="td-jcfg-card__badge">{config.type}</span>
          {stability === "development" && (
            <span className="td-jcfg-card__badge td-jcfg-card__badge--dev">
              {t("configList.facets.stability.development")}
            </span>
          )}
          <CopyButton text={copyText} trackingId={`config:${config.name}`} />
        </div>
      </div>

      {config.description?.trim() && (
        <p className="td-jcfg-card__desc">{renderInlineMarkdown(config.description)}</p>
      )}

      {hasDefault && (
        <div className="td-jcfg-card__meta-box">
          <span className="td-jcfg-card__meta-label">{t("configCard.default")}</span>
          <code className="td-jcfg-card__meta-code">{defaultValue}</code>
        </div>
      )}

      {config.examples && config.examples.length > 0 && (
        <div className="td-jcfg-card__examples">
          <span className="td-jcfg-card__examples-label">{t("configCard.examples")}</span>
          {config.examples.map((ex, i) => (
            <div key={i} className="td-jcfg-card__example-item">
              <code className="td-jcfg-card__meta-code">{ex}</code>
            </div>
          ))}
        </div>
      )}

      {config.instrumentations && config.instrumentations.length > 0 && (
        <div className="td-jcfg-card__usage">
          <details>
            <summary className="td-jcfg-card__usage-summary">
              <ChevronRight className="td-jcfg-card__usage-chevron" aria-hidden />
              <span>{t("configCard.usageCount", { count: config.instrumentations.length })}</span>
            </summary>
            <div className="td-jcfg-card__usage-list">
              {config.instrumentations.map((inst) => (
                <span key={inst} className="td-jcfg-card__usage-chip">
                  {inst}
                </span>
              ))}
            </div>
          </details>
        </div>
      )}
    </article>
  );
}

export function JavaConfigurationListPageV1() {
  const { t } = useTranslation(["java-agent", "list"]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchResetNonce, setSearchResetNonce] = useState(0);

  const formatParam = searchParams.get("format");
  const format: ConfigurationFormat =
    formatParam === "system-property" ? "system-property" : "declarative";
  const searchQuery = searchParams.get("search") ?? "";
  const selectedTypes = useMemo(() => parseMultiParam(searchParams.get("type")), [searchParams]);
  const selectedStabilities = useMemo(
    () =>
      parseMultiParam(searchParams.get("stability")).filter(
        (v): v is ConfigStability => v === "stable" || v === "development"
      ),
    [searchParams]
  );
  const page = parsePageParam(searchParams.get("page"));

  const { data: allConfigurations, isLoading, error } = useGlobalConfigurations();

  const allTypes = useMemo(() => {
    const types = new Set<string>();
    for (const cfg of allConfigurations) {
      if (cfg.type) types.add(cfg.type);
    }
    return Array.from(types).sort();
  }, [allConfigurations]);

  const updateParams = (
    updater: (next: URLSearchParams) => void,
    options?: { replace?: boolean }
  ) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      updater(next);
      return next;
    }, options);
  };

  const handleSearchChange = (value: string) => {
    updateParams(
      (next) => {
        if (value) next.set("search", value);
        else next.delete("search");
        next.delete("page");
      },
      { replace: true }
    );
  };

  const handleFormatChange = (value: ConfigurationFormat) => {
    updateParams((next) => {
      if (value === "declarative") next.delete("format");
      else next.set("format", value);
    });
  };

  const handleTypesChange = (types: string[]) => {
    updateParams((next) => {
      if (types.length > 0) next.set("type", types.join(","));
      else next.delete("type");
      next.delete("page");
    });
  };

  const handleStabilitiesChange = (stabilities: ConfigStability[]) => {
    updateParams((next) => {
      if (stabilities.length > 0) next.set("stability", stabilities.join(","));
      else next.delete("stability");
      next.delete("page");
    });
  };

  const handlePageChange = (nextPage: number) => {
    updateParams((next) => {
      if (nextPage <= 1) next.delete("page");
      else next.set("page", String(nextPage));
    });
  };

  const handleClearAll = () => {
    setSearchResetNonce((n) => n + 1);
    updateParams((next) => {
      next.delete("search");
      next.delete("type");
      next.delete("stability");
      next.delete("page");
    });
  };

  const trimmedQuery = searchQuery.trim();

  const filteredConfigs = useMemo(() => {
    return allConfigurations.filter((cfg) => {
      if (!matchesSearch(cfg, trimmedQuery)) return false;
      if (selectedTypes.length > 0 && !selectedTypes.includes(cfg.type)) return false;
      if (selectedStabilities.length > 0 && !selectedStabilities.includes(getConfigStability(cfg)))
        return false;
      return true;
    });
  }, [allConfigurations, trimmedQuery, selectedTypes, selectedStabilities]);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cfg of allConfigurations) {
      if (!matchesSearch(cfg, trimmedQuery)) continue;
      if (selectedStabilities.length > 0 && !selectedStabilities.includes(getConfigStability(cfg)))
        continue;
      counts[cfg.type] = (counts[cfg.type] ?? 0) + 1;
    }
    return counts;
  }, [allConfigurations, trimmedQuery, selectedStabilities]);

  const stabilityCounts = useMemo(() => {
    const counts: Record<ConfigStability, number> = { stable: 0, development: 0 };
    for (const cfg of allConfigurations) {
      if (!matchesSearch(cfg, trimmedQuery)) continue;
      if (selectedTypes.length > 0 && !selectedTypes.includes(cfg.type)) continue;
      counts[getConfigStability(cfg)] += 1;
    }
    return counts;
  }, [allConfigurations, trimmedQuery, selectedTypes]);

  const typeOptions: FacetOption<string>[] = useMemo(
    () =>
      allTypes.map((type) => ({
        value: type,
        label: type,
        count: typeCounts[type] ?? 0,
      })),
    [allTypes, typeCounts]
  );

  const stabilityOptions: FacetOption<ConfigStability>[] = useMemo(
    () =>
      STABILITIES.map((s) => ({
        value: s,
        label: t(`configList.facets.stability.${s}`),
        count: stabilityCounts[s],
      })),
    [stabilityCounts, t]
  );

  const totalPages = Math.max(1, Math.ceil(filteredConfigs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedConfigs = filteredConfigs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeFilterCount =
    (trimmedQuery ? 1 : 0) + selectedTypes.length + selectedStabilities.length;
  const hasActiveFilters = activeFilterCount > 0;

  return (
    <div className="td-list-page">
      <Seo />
      <SubNav
        crumbs={[
          { label: t("configList.crumbs.explorer"), href: "/" },
          { label: t("configList.crumbs.javaAgent"), href: "/java-agent" },
          { label: t("configList.crumbs.configuration") },
        ]}
      />

      <header className="td-list-page__header td-box td-box--light">
        <div className="td-box__container">
          <div className="td-list-page__heading">
            <h1 className="td-list-page__title">
              <span className="td-cover-block__title-accent">{t("configList.titlePrefix")}</span>{" "}
              {t("configList.titleSuffix")}
            </h1>
            <p className="td-jcfg-lead">{t("configList.description")}</p>
            <p className="td-list-page__count" aria-live="polite">
              {isLoading
                ? t("configList.results.loading")
                : error
                  ? t("configList.results.error")
                  : t("configList.results.found", { count: filteredConfigs.length })}
            </p>
          </div>

          <div className="td-list-page__controls">
            <button
              type="button"
              className="td-facet-toggle"
              onClick={() => setDrawerOpen(true)}
              aria-label={
                hasActiveFilters
                  ? t("facetToggle.openWithCountAriaLabel", {
                      ns: "list",
                      count: activeFilterCount,
                    })
                  : t("facetToggle.openAriaLabel", { ns: "list" })
              }
            >
              <Filter className="h-4 w-4" aria-hidden />
              <span>{t("facetToggle.label", { ns: "list" })}</span>{" "}
              {activeFilterCount > 0 && (
                <span className="td-facet-toggle__badge">{activeFilterCount}</span>
              )}
            </button>

            <div
              className="td-density"
              role="group"
              aria-label={t("configList.formatToggleAriaLabel")}
            >
              <button
                type="button"
                className={`td-density__btn ${format === "declarative" ? "td-density__btn--active" : ""}`}
                aria-pressed={format === "declarative"}
                onClick={() => handleFormatChange("declarative")}
              >
                {t("configTabs.declarativeConfiguration")}
              </button>
              <button
                type="button"
                className={`td-density__btn ${format === "system-property" ? "td-density__btn--active" : ""}`}
                aria-pressed={format === "system-property"}
                onClick={() => handleFormatChange("system-property")}
              >
                {t("configTabs.systemProperties")}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="td-box td-box--light td-list-page__body">
        <div className="td-list-page__layout">
          <div className="td-list-page__rail">
            <FacetPanelShell isOpen={drawerOpen} onClose={() => setDrawerOpen(false)}>
              <SearchFacet
                key={searchResetNonce}
                title={t("configList.search.ariaLabel")}
                placeholder={t("configList.search.placeholder")}
                value={searchQuery}
                onChange={handleSearchChange}
              />
              {typeOptions.length > 0 && (
                <CheckboxFacet
                  title={t("configList.facets.type.title")}
                  telemetryKey="type"
                  options={typeOptions}
                  selected={selectedTypes}
                  onChange={handleTypesChange}
                />
              )}
              <CheckboxFacet
                title={t("configList.facets.stability.title")}
                telemetryKey="stability"
                options={stabilityOptions}
                selected={selectedStabilities}
                onChange={handleStabilitiesChange}
              />
            </FacetPanelShell>
          </div>

          <div className="td-list-page__main">
            {hasActiveFilters && (
              <div className="td-chips" aria-label={t("chips.ariaLabel", { ns: "list" })}>
                {trimmedQuery && (
                  <button
                    type="button"
                    className="td-chip"
                    onClick={() => handleSearchChange("")}
                    aria-label={t("chips.removeAriaLabel", {
                      ns: "list",
                      label: t("chips.search", { ns: "list", value: searchQuery }),
                    })}
                  >
                    <span>{t("chips.search", { ns: "list", value: searchQuery })}</span>
                    <X className="td-chip__x" aria-hidden focusable="false" />
                  </button>
                )}
                {selectedTypes.map((type) => (
                  <button
                    key={`type:${type}`}
                    type="button"
                    className="td-chip"
                    onClick={() => handleTypesChange(selectedTypes.filter((v) => v !== type))}
                    aria-label={t("chips.removeAriaLabel", {
                      ns: "list",
                      label: t("chips.type", { ns: "list", value: type }),
                    })}
                  >
                    <span>{t("chips.type", { ns: "list", value: type })}</span>
                    <X className="td-chip__x" aria-hidden focusable="false" />
                  </button>
                ))}
                {selectedStabilities.map((stability) => {
                  const label = t("chips.stability", {
                    ns: "list",
                    value: t(`configList.facets.stability.${stability}`),
                  });
                  return (
                    <button
                      key={`stability:${stability}`}
                      type="button"
                      className="td-chip"
                      onClick={() =>
                        handleStabilitiesChange(selectedStabilities.filter((v) => v !== stability))
                      }
                      aria-label={t("chips.removeAriaLabel", { ns: "list", label })}
                    >
                      <span>{label}</span>
                      <X className="td-chip__x" aria-hidden focusable="false" />
                    </button>
                  );
                })}
                <button type="button" className="td-chip td-chip--clear" onClick={handleClearAll}>
                  {t("chips.clearAll", { ns: "list" })}
                </button>
              </div>
            )}

            {error && (
              <div role="alert" className="td-empty">
                <p className="td-empty__title">{t("configList.results.error")}</p>
                <p className="td-empty__lead">{error}</p>
              </div>
            )}

            {!error && isLoading && (
              <div className="td-list-loading" role="status" aria-live="polite">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                <span>{t("configList.loading")}</span>
              </div>
            )}

            {!error && !isLoading && filteredConfigs.length === 0 && (
              <div className="td-empty" role="status" aria-live="polite">
                <p className="td-empty__title">{t("configList.results.empty")}</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="td-btn td-btn--outline-regular"
                    onClick={handleClearAll}
                  >
                    {t("chips.clearAll", { ns: "list" })}
                  </button>
                )}
              </div>
            )}

            {!error && !isLoading && filteredConfigs.length > 0 && (
              <>
                <div className="td-jcfg-grid">
                  {pagedConfigs.map((config) => (
                    <ConfigCardV1 key={config.name} config={config} format={format} />
                  ))}
                </div>
                <Pagination page={safePage} totalPages={totalPages} onChange={handlePageChange} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
