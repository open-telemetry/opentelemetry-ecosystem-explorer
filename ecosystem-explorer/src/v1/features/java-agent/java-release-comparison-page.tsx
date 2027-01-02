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

/*
 * JavaReleaseComparisonPageV1 — V1 port of `/java-agent/releases` (#1618).
 *
 * Preserves full URL-state parity (`?from=`, `?to=`, `?status=`, `?telemetry=`,
 * `?tab=`) and in-app links to removed instrumentations (`?version=${fromVersion}`).
 * Uses V1 chrome (`SubNav`, `.td-box`, `.td-tabs`, `.td-table-wrap`, `.td-empty`)
 * and theme-aware diff tokens so totals, warnings, and badges clear WCAG AA in
 * both light and dark modes, and the metrics table scrolls cleanly inside its
 * wrapper at narrow viewports (#1612).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Loader2,
  Minus,
  Plus,
  RefreshCcw,
} from "lucide-react";
import { Seo } from "@/components/seo/seo";
import { Tooltip } from "@/components/ui/tooltip";
import { useVersions } from "@/hooks/use-javaagent-data";
import { useReleaseComparison } from "@/features/java-agent/hooks/use-release-comparison";
import type { InstrumentationDiff } from "@/features/java-agent/utils/release-diff";
import { DiffResultsSection } from "@/features/java-agent/components/telemetry-comparison/diff-results-section";
import type { ModuleChangeStatus } from "@/features/java-agent/components/release-comparison/module-status-filter";
import type { TelemetryType } from "@/features/java-agent/components/release-comparison/telemetry-filter";
import { SubNav } from "@/v1/components/layout/sub-nav";

const VALID_MODULE_STATUSES: ModuleChangeStatus[] = ["added", "changed", "removed"];
const VALID_TELEMETRY_TYPES: TelemetryType[] = ["spans", "metrics"];
const VALID_TABS = ["changes", "metrics"] as const;
type ComparisonTab = (typeof VALID_TABS)[number];

function parseStatusParam(value: string | null): ModuleChangeStatus | "" {
  if (value && (VALID_MODULE_STATUSES as string[]).includes(value)) {
    return value as ModuleChangeStatus;
  }
  return "";
}

function parseTabParam(value: string | null): ComparisonTab {
  if (value && (VALID_TABS as readonly string[]).includes(value)) {
    return value as ComparisonTab;
  }
  return "changes";
}

function parseTelemetryParam(value: string | null): Set<TelemetryType> {
  const result = new Set<TelemetryType>();
  if (!value) return result;
  value.split(",").forEach((v) => {
    if ((VALID_TELEMETRY_TYPES as string[]).includes(v)) {
      result.add(v as TelemetryType);
    }
  });
  return result;
}

function StatusIcon({ status }: { status: InstrumentationDiff["status"] }) {
  if (status === "added") {
    return <Plus className="h-4 w-4" aria-hidden="true" focusable="false" />;
  }
  if (status === "removed") {
    return <Minus className="h-4 w-4" aria-hidden="true" focusable="false" />;
  }
  if (status === "changed") {
    return <RefreshCcw className="h-4 w-4" aria-hidden="true" focusable="false" />;
  }
  return <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />;
}

interface ReleaseDiffCardV1Props {
  diff: InstrumentationDiff;
  fromVersion: string;
  toVersion: string;
}

function ReleaseDiffCardV1({ diff, fromVersion, toVersion }: ReleaseDiffCardV1Props) {
  const { t } = useTranslation("java-agent");
  const [isExpanded, setIsExpanded] = useState(false);

  const changedMetricsCount = diff.telemetryDiff.metrics.filter(
    (m) => m.status !== "unchanged"
  ).length;
  const changedSpansCount = diff.telemetryDiff.spans.filter((s) => s.status !== "unchanged").length;
  const hasTelemetryChanges = changedMetricsCount > 0 || changedSpansCount > 0;
  const configChangesCount =
    (diff.configDiff?.added.length ?? 0) +
    (diff.configDiff?.removed.length ?? 0) +
    (diff.configDiff?.changed.length ?? 0);

  // A removed module does not exist in the target release, so link to the source release where it exists.
  const detailVersion = diff.status === "removed" ? fromVersion : toVersion;

  const tooltipContent =
    diff.status === "added"
      ? t("diffCard.moduleAddedTooltip")
      : diff.status === "removed"
        ? t("diffCard.moduleRemovedTooltip")
        : t("diffCard.moduleChangedTooltip");

  return (
    <article className="td-jrc-card">
      <div className="td-jrc-card__header">
        <div className="td-jrc-card__identity">
          <Tooltip content={tooltipContent} side="top">
            <div className={`td-jrc-card__status-icon td-jrc-card__status-icon--${diff.status}`}>
              <StatusIcon status={diff.status} />
              <span className="sr-only">{tooltipContent}</span>
            </div>
          </Tooltip>
          <div className="td-jrc-card__names">
            <div className="td-jrc-card__title-row">
              <h3 className="td-jrc-card__name">{diff.displayName}</h3>
              <Link
                to={`/java-agent/instrumentation/${diff.id}?version=${detailVersion}`}
                className="td-jrc-card__link"
                aria-label={t("diffCard.viewInstrumentation")}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" focusable="false" />
              </Link>
            </div>
            <p className="td-jrc-card__id">{diff.id}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          aria-label={t("diffCard.expandAriaLabel", { name: diff.displayName })}
          className="td-jrc-card__expand"
        >
          <span className="td-jrc-card__badges">
            {changedMetricsCount > 0 && (
              <span className="td-jrc-pill td-jrc-pill--metrics">
                {t("diffCard.metricCount", { count: changedMetricsCount })}
              </span>
            )}
            {changedSpansCount > 0 && (
              <span className="td-jrc-pill td-jrc-pill--spans">
                {t("diffCard.spanCount", { count: changedSpansCount })}
              </span>
            )}
            {configChangesCount > 0 && (
              <span className="td-jrc-pill td-jrc-pill--config">
                {t("diffCard.configCount", { count: configChangesCount })}
              </span>
            )}
          </span>
          {isExpanded ? (
            <ChevronUp
              className="text-muted-foreground h-5 w-5"
              aria-hidden="true"
              focusable="false"
            />
          ) : (
            <ChevronDown
              className="text-muted-foreground h-5 w-5"
              aria-hidden="true"
              focusable="false"
            />
          )}
        </button>
      </div>

      {isExpanded && (
        <div className="td-jrc-card__body">
          {configChangesCount > 0 && (
            <section>
              <h4 className="td-jrc-config__heading">{t("diffCard.configurationChanges")}</h4>
              <div className="td-jrc-config__grid">
                {diff.configDiff?.added.map((name) => (
                  <div key={name} className="td-jrc-config__item td-jrc-config__item--added">
                    <Plus
                      className="td-jrc-config__icon td-jrc-config__icon--added"
                      aria-hidden="true"
                      focusable="false"
                    />
                    <span className="sr-only">{t("diffCard.status.added")}: </span>
                    <code className="td-jrc-config__code">{name}</code>
                  </div>
                ))}
                {diff.configDiff?.changed.map((name) => (
                  <div key={name} className="td-jrc-config__item td-jrc-config__item--changed">
                    <RefreshCcw
                      className="td-jrc-config__icon td-jrc-config__icon--changed"
                      aria-hidden="true"
                      focusable="false"
                    />
                    <span className="sr-only">{t("diffCard.status.changed")}: </span>
                    <code className="td-jrc-config__code">{name}</code>
                  </div>
                ))}
                {diff.configDiff?.removed.map((name) => (
                  <div key={name} className="td-jrc-config__item td-jrc-config__item--removed">
                    <Minus
                      className="td-jrc-config__icon td-jrc-config__icon--removed"
                      aria-hidden="true"
                      focusable="false"
                    />
                    <span className="sr-only">{t("diffCard.status.removed")}: </span>
                    <code className="td-jrc-config__code">{name}</code>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(hasTelemetryChanges || configChangesCount === 0) && (
            <DiffResultsSection diffResult={diff.telemetryDiff} />
          )}
        </div>
      )}
    </article>
  );
}

export function JavaReleaseComparisonPageV1() {
  const { t } = useTranslation("java-agent");
  const { t: td } = useTranslation("detail");
  const [searchParams, setSearchParams] = useSearchParams();
  const tabRefs = useRef<Record<ComparisonTab, HTMLButtonElement | null>>({
    changes: null,
    metrics: null,
  });

  const { data: versionsData, loading: versionsLoading } = useVersions();

  const versions = useMemo(() => versionsData?.versions ?? [], [versionsData]);
  const latestVersion = versions.find((v) => v.is_latest)?.version ?? "";
  const previousVersion = versions.length > 1 ? versions[1].version : "";

  const fromVersion = searchParams.get("from") || previousVersion;
  const toVersion = searchParams.get("to") || latestVersion;

  useEffect(() => {
    if (versions.length > 0 && (!searchParams.get("from") || !searchParams.get("to"))) {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (!params.has("from")) {
            params.set("from", fromVersion || versions[Math.min(1, versions.length - 1)].version);
          }
          if (!params.has("to")) {
            params.set("to", toVersion || versions[0].version);
          }
          return params;
        },
        { replace: true }
      );
    }
  }, [versions, fromVersion, toVersion, searchParams, setSearchParams]);

  const validVersionStrings = useMemo(() => versions.map((v) => v.version), [versions]);

  const {
    diff,
    loading: diffLoading,
    error,
  } = useReleaseComparison(fromVersion, toVersion, validVersionStrings);

  useEffect(() => {
    if (error) {
      console.error("Failed to load Java agent release comparison:", error);
    }
  }, [error]);

  const handleFromVersionChange = (version: string) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.set("from", version);
      params.set("to", toVersion);
      return params;
    });
  };

  const handleToVersionChange = (version: string) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.set("from", fromVersion);
      params.set("to", version);
      return params;
    });
  };

  const activeTab = useMemo(() => parseTabParam(searchParams.get("tab")), [searchParams]);

  const setActiveTab = (next: ComparisonTab) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === "changes") {
        params.delete("tab");
      } else {
        params.set("tab", next);
      }
      return params;
    });
  };

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % VALID_TABS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + VALID_TABS.length) % VALID_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = VALID_TABS.length - 1;
    else return;
    event.preventDefault();
    const nextTab = VALID_TABS[nextIndex];
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  const statusFilter = useMemo(() => parseStatusParam(searchParams.get("status")), [searchParams]);

  const handleStatusFilterChange = (next: ModuleChangeStatus | "") => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next) {
          params.set("status", next);
        } else {
          params.delete("status");
        }
        return params;
      },
      { replace: false }
    );
  };

  const telemetryFilter = useMemo(
    () => parseTelemetryParam(searchParams.get("telemetry")),
    [searchParams]
  );

  const handleTelemetryToggle = (type: TelemetryType) => {
    const next = new Set(telemetryFilter);
    if (next.has(type)) {
      next.delete(type);
    } else {
      next.add(type);
    }
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next.size > 0) {
          params.set("telemetry", [...next].join(","));
        } else {
          params.delete("telemetry");
        }
        return params;
      },
      { replace: false }
    );
  };

  const handleClearFilters = () => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete("status");
        params.delete("telemetry");
        return params;
      },
      { replace: false }
    );
  };

  const hasAnyChanges = useMemo(() => {
    if (!diff) return false;
    return diff.instrumentations.some((i) => i.status !== "unchanged");
  }, [diff]);

  const filteredInstrumentations = useMemo(() => {
    if (!diff) return [];
    return diff.instrumentations.filter((i) => {
      if (i.status === "unchanged") return false;
      if (statusFilter && i.status !== statusFilter) return false;
      if (
        telemetryFilter.has("spans") &&
        i.telemetryDiff.spans.filter((s) => s.status !== "unchanged").length === 0
      ) {
        return false;
      }
      if (
        telemetryFilter.has("metrics") &&
        i.telemetryDiff.metrics.filter((m) => m.status !== "unchanged").length === 0
      ) {
        return false;
      }
      return true;
    });
  }, [diff, statusFilter, telemetryFilter]);

  const isFilteredEmpty = hasAnyChanges && filteredInstrumentations.length === 0;

  const isInvalidComparison = useMemo(() => {
    if (!fromVersion || !toVersion || versions.length === 0) return false;
    const fromIndex = versions.findIndex((v) => v.version === fromVersion);
    const toIndex = versions.findIndex((v) => v.version === toVersion);
    if (fromIndex === -1 || toIndex === -1) return true;
    return fromIndex <= toIndex;
  }, [fromVersion, toVersion, versions]);

  const changelogVersions = useMemo(() => {
    if (isInvalidComparison || !versions.length) return [toVersion];
    const fromIndex = versions.findIndex((v) => v.version === fromVersion);
    const toIndex = versions.findIndex((v) => v.version === toVersion);
    if (fromIndex > toIndex) {
      return versions.slice(toIndex, fromIndex).map((v) => v.version);
    }
    return [toVersion];
  }, [fromVersion, toVersion, versions, isInvalidComparison]);

  const hasUnknownVersion =
    versions.findIndex((v) => v.version === fromVersion) === -1 ||
    versions.findIndex((v) => v.version === toVersion) === -1;

  return (
    <div className="td-jrc">
      <Seo />
      <SubNav
        crumbs={[
          { label: td("breadcrumbs.explorer"), href: "/" },
          { label: t("page.title"), href: "/java-agent" },
          { label: t("releaseComparison.title") },
        ]}
      />

      <div className="td-box td-jrc__box">
        <div className="td-box__container td-jrc__stack">
          <header className="td-jrc__header">
            <div className="td-jrc__heading-group">
              <h1 className="td-jrc__title">{t("releaseComparison.title")}</h1>
              <p className="td-jrc__description">{t("releaseComparison.description")}</p>
            </div>

            {changelogVersions.length <= 1 ? (
              changelogVersions[0] && (
                <a
                  href={`https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/tag/v${changelogVersions[0]}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="td-jrc__changelog-link"
                >
                  {t("releaseComparison.viewChangelog", { version: changelogVersions[0] })}
                  <ExternalLink className="h-4 w-4" aria-hidden="true" focusable="false" />
                </a>
              )
            ) : (
              <details className="td-jrc__changelog-details">
                <summary className="td-jrc__changelog-link">
                  {t("releaseComparison.viewChangelogs")}
                  <ChevronDown
                    className="td-jrc__changelog-chevron"
                    aria-hidden="true"
                    focusable="false"
                  />
                </summary>
                <div className="td-jrc__changelog-menu">
                  {changelogVersions.map((v) => (
                    <a
                      key={v}
                      href={`https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/tag/v${v}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="td-jrc__changelog-item"
                    >
                      {t("releaseComparison.release", { version: v })}
                    </a>
                  ))}
                </div>
              </details>
            )}
          </header>

          <section className="td-jrc-selector" aria-label={t("versionSelectorPanel.banner")}>
            <div className="td-jrc-selector__banner">
              <Info className="td-jrc-selector__banner-icon" aria-hidden="true" focusable="false" />
              <span>{t("versionSelectorPanel.banner")}</span>
            </div>

            <div className="td-jrc-selector__grid">
              <div className="td-jrc-selector__field">
                <label htmlFor="from-version-select" className="td-jrc-selector__label">
                  {t("releaseComparison.from")}
                </label>
                <select
                  id="from-version-select"
                  value={fromVersion}
                  onChange={(e) => handleFromVersionChange(e.target.value)}
                  className="td-jrc-selector__select"
                >
                  {versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.is_latest ? `${v.version} ${t("releaseComparison.latest")}` : v.version}
                    </option>
                  ))}
                </select>
              </div>

              <div className="td-jrc-selector__field">
                <label htmlFor="to-version-select" className="td-jrc-selector__label">
                  {t("releaseComparison.to")}
                </label>
                <select
                  id="to-version-select"
                  value={toVersion}
                  onChange={(e) => handleToVersionChange(e.target.value)}
                  className="td-jrc-selector__select"
                >
                  {versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.is_latest ? `${v.version} ${t("releaseComparison.latest")}` : v.version}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {isInvalidComparison && fromVersion !== toVersion && (
            <div role="alert" className="td-jrc-banner td-jrc-banner--warning">
              <AlertCircle className="td-jrc-banner__icon" aria-hidden="true" focusable="false" />
              <div className="td-jrc-banner__content">
                <p className="td-jrc-banner__title">{t("releaseComparison.invalidComparison")}</p>
                <p className="td-jrc-banner__text">
                  {hasUnknownVersion
                    ? t("releaseComparison.invalidComparisonDescOne")
                    : t("releaseComparison.invalidComparisonDescTwo")}
                </p>
              </div>
            </div>
          )}

          {fromVersion === toVersion && (
            <div className="td-empty" role="status">
              <p className="td-empty__lead">{t("releaseComparison.selectDifferent")}</p>
            </div>
          )}

          {(versionsLoading || diffLoading) &&
            fromVersion !== toVersion &&
            !isInvalidComparison && (
              <div className="td-jrc__loading" role="status" aria-live="polite">
                <Loader2
                  className="text-primary h-10 w-10 animate-spin"
                  aria-hidden="true"
                  focusable="false"
                />
                <p className="td-jrc__loading-title">{t("releaseComparison.comparingReleases")}</p>
                <p className="td-jrc__loading-sub">
                  {t("releaseComparison.analyzing", { fromVersion, toVersion })}
                </p>
              </div>
            )}

          {error && !isInvalidComparison && (
            <div role="alert" className="td-jrc-banner td-jrc-banner--error">
              <AlertCircle className="td-jrc-banner__icon" aria-hidden="true" focusable="false" />
              <div className="td-jrc-banner__content">
                <p className="td-jrc-banner__title">{t("releaseComparison.errorTitle")}</p>
                <p className="td-jrc-banner__text">{t("releaseComparison.errorDescription")}</p>
              </div>
            </div>
          )}

          {diff && fromVersion !== toVersion && !diffLoading && !isInvalidComparison && (
            <div className="td-jrc__stack">
              <section
                className="td-jrc-summary"
                aria-label={t("releaseComparison.changesSummary")}
              >
                <div className="td-jrc-summary__versions">
                  <div className="td-jrc-summary__version-col">
                    <p className="td-jrc-summary__overline">{t("releaseComparison.from")}</p>
                    <p className="td-jrc-summary__version">{fromVersion}</p>
                  </div>
                  <div className="td-jrc-summary__arrow" aria-hidden="true">
                    <ArrowRight className="h-5 w-5" focusable="false" />
                  </div>
                  <div className="td-jrc-summary__version-col">
                    <p className="td-jrc-summary__overline">{t("releaseComparison.to")}</p>
                    <p className="td-jrc-summary__version">{toVersion}</p>
                  </div>
                </div>

                <div className="td-jrc-summary__totals">
                  <div className="td-jrc-summary__stat">
                    <p className="td-jrc-summary__count td-jrc-summary__count--added">
                      {diff.totals.added}
                    </p>
                    <p className="td-jrc-summary__label">
                      {t("releaseComparison.instrumentationsAdded")}
                    </p>
                  </div>
                  <div className="td-jrc-summary__stat">
                    <p className="td-jrc-summary__count td-jrc-summary__count--changed">
                      {diff.totals.changed}
                    </p>
                    <p className="td-jrc-summary__label">
                      {t("releaseComparison.instrumentationsChanged")}
                    </p>
                  </div>
                  <div className="td-jrc-summary__stat">
                    <p className="td-jrc-summary__count td-jrc-summary__count--removed">
                      {diff.totals.removed}
                    </p>
                    <p className="td-jrc-summary__label">
                      {t("releaseComparison.instrumentationsRemoved")}
                    </p>
                  </div>
                </div>
              </section>

              <section className="td-tabs">
                <div
                  className="td-tabs__list"
                  role="tablist"
                  aria-label={t("releaseComparison.comparisonSections")}
                >
                  <button
                    ref={(el) => {
                      tabRefs.current.changes = el;
                    }}
                    type="button"
                    id="tab-changes"
                    role="tab"
                    aria-controls="panel-changes"
                    aria-selected={activeTab === "changes"}
                    tabIndex={activeTab === "changes" ? 0 : -1}
                    onClick={() => setActiveTab("changes")}
                    onKeyDown={(e) => handleTabKeyDown(e, 0)}
                    className={`td-tabs__btn ${activeTab === "changes" ? "td-tabs__btn--active" : ""}`}
                  >
                    {t("releaseComparison.changesSummary")}
                  </button>
                  <button
                    ref={(el) => {
                      tabRefs.current.metrics = el;
                    }}
                    type="button"
                    id="tab-metrics"
                    role="tab"
                    aria-controls="panel-metrics"
                    aria-selected={activeTab === "metrics"}
                    tabIndex={activeTab === "metrics" ? 0 : -1}
                    onClick={() => setActiveTab("metrics")}
                    onKeyDown={(e) => handleTabKeyDown(e, 1)}
                    className={`td-tabs__btn ${activeTab === "metrics" ? "td-tabs__btn--active" : ""}`}
                  >
                    {t("releaseComparison.allMetrics", { version: toVersion })}
                  </button>
                </div>

                {activeTab === "changes" && (
                  <div
                    id="panel-changes"
                    role="tabpanel"
                    aria-labelledby="tab-changes"
                    className="td-tabs__panel td-jrc-panel"
                  >
                    <div className="td-jrc-toolbar">
                      <h2 className="td-jrc-toolbar__title">
                        {t("releaseComparison.moduleChanges")}
                      </h2>
                      <div className="td-jrc-toolbar__controls">
                        {hasAnyChanges && (
                          <>
                            <div className="td-jrc-filter-group">
                              <span className="td-jrc-filter-group__label">
                                {t("filter.telemetry.label")}
                              </span>
                              <div className="td-jrc-toggle-group">
                                {VALID_TELEMETRY_TYPES.map((type) => {
                                  const active = telemetryFilter.has(type);
                                  return (
                                    <button
                                      key={type}
                                      type="button"
                                      onClick={() => handleTelemetryToggle(type)}
                                      aria-pressed={active}
                                      className={`td-jrc-toggle ${active ? "td-jrc-toggle--active" : ""}`}
                                    >
                                      {t(`filter.${type}`)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="td-sort">
                              <label htmlFor="jrc-status-filter" className="td-sort__label">
                                {t("filter.status.label")}
                              </label>
                              <select
                                id="jrc-status-filter"
                                value={statusFilter}
                                onChange={(e) =>
                                  handleStatusFilterChange(
                                    e.target.value as ModuleChangeStatus | ""
                                  )
                                }
                                className="td-sort__select"
                              >
                                <option value="">{t("filter.status.all")}</option>
                                {VALID_MODULE_STATUSES.map((status) => (
                                  <option key={status} value={status}>
                                    {t(`filter.status.${status}`)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        )}
                        <span className="td-jrc-count-pill">
                          {t("releaseComparison.modulesImpacted", {
                            count: filteredInstrumentations.length,
                          })}
                        </span>
                      </div>
                    </div>

                    {!hasAnyChanges ? (
                      <div className="td-empty" role="status">
                        <p className="td-empty__title">{t("releaseComparison.noChanges")}</p>
                        <p className="td-empty__lead">{t("releaseComparison.noChangesDesc")}</p>
                      </div>
                    ) : isFilteredEmpty ? (
                      <div className="td-empty" role="status">
                        <p className="td-empty__title">
                          {t("releaseComparison.noFilteredResults")}
                        </p>
                        <p className="td-empty__lead">
                          {t("releaseComparison.noFilteredResultsDesc")}
                        </p>
                        <button
                          type="button"
                          onClick={handleClearFilters}
                          className="td-btn td-btn--outline-regular"
                        >
                          {t("filter.reset")}
                        </button>
                      </div>
                    ) : (
                      <div className="td-jrc-cards">
                        {filteredInstrumentations.map((instr) => (
                          <ReleaseDiffCardV1
                            key={instr.id}
                            diff={instr}
                            fromVersion={fromVersion}
                            toVersion={toVersion}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "metrics" && (
                  <div
                    id="panel-metrics"
                    role="tabpanel"
                    aria-labelledby="tab-metrics"
                    className="td-tabs__panel td-jrc-panel"
                  >
                    <div className="td-jrc-toolbar">
                      <h2 className="td-jrc-toolbar__title">
                        {t("releaseComparison.aggregateMetrics")}
                      </h2>
                      <span className="td-jrc-count-pill">
                        {t("releaseComparison.totalMetrics", {
                          count: diff.aggregateMetrics.length,
                          version: toVersion,
                        })}
                      </span>
                    </div>

                    <div
                      className="td-table-wrap td-jrc-metrics-wrap"
                      role="region"
                      aria-label={t("releaseComparison.aggregateMetrics")}
                      tabIndex={0}
                    >
                      <table className="td-table td-jrc-metrics-table">
                        <thead>
                          <tr>
                            <th scope="col">{t("releaseComparison.metricName")}</th>
                            <th scope="col">{t("releaseComparison.metricDescription")}</th>
                            <th scope="col">{t("releaseComparison.emittedBy")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {diff.aggregateMetrics.map((metric) => (
                            <tr key={metric.name} className="td-table__row">
                              <td>
                                <code className="td-jrc-metrics-table__name">{metric.name}</code>
                              </td>
                              <td className="td-jrc-metrics-table__desc">{metric.description}</td>
                              <td>
                                <div className="td-jrc-metrics-table__emitters">
                                  {metric.emittedBy.map((instr) => (
                                    <span key={instr} className="td-jrc-pill td-jrc-pill--spans">
                                      {instr}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
