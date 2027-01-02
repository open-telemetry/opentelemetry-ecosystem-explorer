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
 * JavaInstrumentationDetailPageV1 — V1 three-pane detail page for a Java Agent
 * instrumentation (`/java-agent/instrumentation/:param`):
 *   - Left rail: SiblingNavigator (instrumentations in the selected release)
 *     + OnPageAnchors for switching tabs.
 *   - Centre: detail header (status pill, version selector, source/library
 *     actions), V1 tab bar (`?tab=` persisted in URL) with Details, Telemetry
 *     (current + version comparison), Configuration, and Standalone Library.
 *   - Right rail: VersionTimeline linking across Java Agent releases.
 *
 * V1App already wraps every route in `<main>`, so the centre column is a `<div>`.
 */

import {
  Activity,
  AlertCircle,
  Check,
  Code,
  ExternalLink,
  HelpCircle,
  Loader2,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Seo } from "@/components/seo/seo";
import { Tooltip } from "@/components/ui/tooltip";
import { InstrumentationConfigurationTab } from "@/features/java-agent/components/instrumentation-configuration-tab";
import { StandaloneLibraryTab } from "@/features/java-agent/components/standalone-library-tab";
import { TelemetryComparisonSection } from "@/features/java-agent/components/telemetry-comparison/telemetry-comparison-section";
import { TelemetrySection } from "@/features/java-agent/components/telemetry-section";
import {
  getFeatureInfo,
  getInstrumentationDisplayName,
  getSemanticConventionInfo,
} from "@/features/java-agent/utils/format";
import { buildSourceUrl, isSafeUrl } from "@/features/java-agent/utils/url";
import {
  useInstrumentation,
  useInstrumentations,
  useInstrumentationVersions,
  useVersions,
} from "@/hooks/use-javaagent-data";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import { DEFAULT_TITLE } from "@/lib/seo/constants";
import { deriveInstrumentationMeta } from "@/lib/seo/derive";
import {
  OnPageAnchors,
  SiblingNavigator,
  type OnPageAnchor,
  type SiblingItem,
} from "@/v1/components/detail/sibling-navigator";
import { VersionTimeline } from "@/v1/components/detail/version-timeline";
import { GitHubIcon } from "@/v1/components/icons/github-icon";
import { SubNav } from "@/v1/components/layout/sub-nav";

const DETAIL_TABS = ["details", "telemetry", "configuration", "standalone-library"] as const;
type DetailTab = (typeof DETAIL_TABS)[number];

function parseTabParam(value: string | null): DetailTab {
  if (value && (DETAIL_TABS as readonly string[]).includes(value)) {
    return value as DetailTab;
  }
  return "details";
}

function StatusBox({ children }: { children: ReactNode }) {
  return (
    <div className="td-box td-box--light">
      <div className="td-box__container">{children}</div>
    </div>
  );
}

export function JavaInstrumentationDetailPageV1() {
  const { t } = useTranslation("java-agent");
  const { param } = useParams<{ param: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const releaseSelectId = useId();
  const releaseErrorId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tabPanelRef = useRef<HTMLDivElement | null>(null);

  const [showComparison, setShowComparison] = useState(false);
  const tab = parseTabParam(searchParams.get("tab"));

  const { data: versionsData, loading: versionsLoading, error: versionsError } = useVersions();
  const latestVersion = versionsData?.versions.find((v) => v.is_latest)?.version;
  const version = searchParams.get("version") || latestVersion;
  const isVersionValid =
    version === "latest" ||
    !versionsData ||
    versionsData.versions.some((v) => v.version === version);

  const shouldFetchInstrumentation = version !== "latest" && isVersionValid;
  const {
    data: instrumentation,
    loading: instrumentationLoading,
    error,
  } = useInstrumentation(
    shouldFetchInstrumentation ? (param ?? "") : "",
    shouldFetchInstrumentation ? (version ?? "") : ""
  );

  // Sibling list for the left rail; best-effort so a slow or failed list never blocks detail.
  const { data: siblingEntries } = useInstrumentations(
    shouldFetchInstrumentation && version ? version : ""
  );

  // Per-instrumentation release presence so the timeline and release selector
  // only link to versions that actually contain this instrumentation.
  const { data: instrumentationVersions, error: instrumentationVersionsError } =
    useInstrumentationVersions(shouldFetchInstrumentation ? (param ?? "") : "");

  const loading =
    versionsLoading || instrumentationLoading || (version === "latest" && !versionsError);

  useEffect(() => {
    if (version === "latest" && versionsData && latestVersion && param) {
      void navigate(
        `/java-agent/instrumentation/${param}${tab !== "details" ? `?tab=${tab}` : ""}`,
        { replace: true }
      );
    }
  }, [version, param, versionsData, navigate, latestVersion, tab]);

  const listHref =
    isVersionValid && version && version !== "latest" && version !== latestVersion
      ? `/java-agent/instrumentation?version=${encodeURIComponent(version)}`
      : "/java-agent/instrumentation";

  const crumbs = (last: string) => [
    { label: t("detail.v1.crumbs.explorer"), href: "/" },
    { label: t("detail.v1.crumbs.javaAgent"), href: "/java-agent" },
    { label: t("detail.v1.crumbs.instrumentations"), href: listHref },
    { label: last },
  ];

  const buildVersionHref = (targetVersion: string) => {
    const query = new URLSearchParams();
    if (targetVersion !== latestVersion) query.set("version", targetVersion);
    if (tab !== "details") query.set("tab", tab);
    const queryString = query.toString();
    return `/java-agent/instrumentation/${param ?? ""}${queryString ? `?${queryString}` : ""}`;
  };

  const handleVersionChange = (newVersion: string) => {
    void navigate(buildVersionHref(newVersion));
  };

  const handleTabChange = (value: DetailTab) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === "details") {
        next.delete("tab");
      } else {
        next.set("tab", value);
      }
      return next;
    });
  };

  const siblings: SiblingItem[] = useMemo(() => {
    const suffix =
      version && version !== "latest" && version !== latestVersion
        ? `?version=${encodeURIComponent(version)}`
        : "";
    return (siblingEntries ?? [])
      .map((entry) => ({
        id: entry.name,
        name: entry.name,
        displayName: getInstrumentationDisplayName(entry),
        href: `/java-agent/instrumentation/${entry.name}${suffix}`,
      }))
      .sort(
        (a, b) =>
          a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }) ||
          a.name.localeCompare(b.name)
      );
  }, [siblingEntries, version, latestVersion]);

  useEffect(() => {
    if (versionsError) {
      console.error("Failed to load Java agent versions:", versionsError);
    }
  }, [versionsError]);

  useEffect(() => {
    if (error) {
      console.error("Failed to load Java agent instrumentation:", error);
    }
  }, [error]);

  if (loading) {
    return (
      <div className="td-detail td-java-detail">
        <Seo />
        <SubNav crumbs={crumbs(param ?? "")} />
        <div className="td-detail__loading" role="status" aria-live="polite">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden focusable="false" />
          <span>{t("detail.loading.title")}</span>
        </div>
      </div>
    );
  }

  if (versionsError) {
    return (
      <div className="td-detail td-java-detail">
        <Seo />
        <SubNav crumbs={crumbs(param ?? "")} />
        <StatusBox>
          <div className="td-empty" role="alert">
            <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
            <h1 className="td-empty__title">{t("detail.error.versionsError")}</h1>
            <p className="td-empty__lead">{t("detail.error.description")}</p>
            <Link className="td-btn td-btn--outline-dark" to="/java-agent/instrumentation">
              {t("detail.error.backToList")}
            </Link>
          </div>
        </StatusBox>
      </div>
    );
  }

  if (!isVersionValid && versionsData) {
    return (
      <div className="td-detail td-java-detail">
        <Seo />
        <SubNav crumbs={crumbs(param ?? "")} />
        <StatusBox>
          <div className="td-empty" role="alert">
            <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
            <h1 className="td-empty__title">{t("detail.error.versionNotFound")}</h1>
            <p className="td-empty__lead">
              {t("detail.error.versionDoesNotExistDetail", { version })}
            </p>
            {latestVersion && param && (
              <Link
                className="td-btn td-btn--outline-dark"
                to={`/java-agent/instrumentation/${param}?version=${encodeURIComponent(latestVersion)}`}
              >
                {t("detail.error.viewLatest", { name: param, latestVersion })}
              </Link>
            )}
          </div>
        </StatusBox>
      </div>
    );
  }

  if (error || !instrumentation) {
    return (
      <div className="td-detail td-java-detail">
        <Seo title={`Page not found — ${DEFAULT_TITLE}`} />
        <SubNav crumbs={crumbs(param ?? "")} />
        <StatusBox>
          <div className="td-empty" role="alert">
            <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
            <h1 className="td-empty__title">{t("detail.error.title")}</h1>
            <p className="td-empty__lead">
              {error ? t("detail.error.description") : t("detail.error.notFound")}
            </p>
            <Link className="td-btn td-btn--outline-dark" to={listHref}>
              {t("detail.error.backToList")}
            </Link>
          </div>
        </StatusBox>
      </div>
    );
  }

  const sourcePath = instrumentation.source_path;
  const sourceUrl = sourcePath ? buildSourceUrl(sourcePath) : null;
  const libraryLink =
    instrumentation.library_link && isSafeUrl(instrumentation.library_link)
      ? instrumentation.library_link
      : null;
  const displayName = getInstrumentationDisplayName(instrumentation);
  const showRawName =
    Boolean(instrumentation.display_name) && instrumentation.display_name !== instrumentation.name;
  const seo = deriveInstrumentationMeta(instrumentation);

  const hasStandaloneLibraryTab = Boolean(
    instrumentation.has_standalone_library && instrumentation.markdown_hash
  );
  // Derived from the URL on every render; an unavailable tab falls back without rewriting the URL.
  const activeTab: DetailTab =
    tab === "standalone-library" && !hasStandaloneLibraryTab ? "details" : tab;

  const visibleTabs: { id: DetailTab; label: string }[] = [
    { id: "details", label: t("detail.tabs.details") },
    { id: "telemetry", label: t("detail.tabs.telemetry") },
    { id: "configuration", label: t("detail.tabs.configuration") },
    ...(hasStandaloneLibraryTab
      ? [{ id: "standalone-library" as const, label: t("detail.tabs.standaloneLibrary") }]
      : []),
  ];

  const anchors: OnPageAnchor<DetailTab>[] = visibleTabs.map((item) => ({
    id: item.id,
    label: item.label,
    tab: item.id,
  }));

  const hasSpans = instrumentation.telemetry?.some((entry) => (entry.spans?.length ?? 0) > 0);
  const hasMetrics = instrumentation.telemetry?.some((entry) => (entry.metrics?.length ?? 0) > 0);
  const hasEvents = instrumentation.telemetry?.some((entry) => (entry.events?.length ?? 0) > 0);

  // Only include releases that contain this instrumentation; fall back to the
  // currently viewed release while per-version availability is loading or unavailable.
  const availableVersions =
    instrumentationVersions && instrumentationVersions.length > 0
      ? instrumentationVersions
      : version && version !== "latest"
        ? [version]
        : [];

  const timeline = availableVersions.map((v) => ({
    version: v,
    summary: v === latestVersion ? t("detail.v1.latestBadge") : undefined,
  }));

  function handleTabKeyDown(event: React.KeyboardEvent, index: number) {
    let nextIndex: number;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % visibleTabs.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + visibleTabs.length) % visibleTabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = visibleTabs.length - 1;
    else return;
    event.preventDefault();
    const nextTab = visibleTabs[nextIndex].id;
    handleTabChange(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  function handleRailSelectTab(next: DetailTab) {
    handleTabChange(parseTabParam(next));
    requestAnimationFrame(() => {
      const panel = tabPanelRef.current;
      if (!panel) return;
      const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView?.({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
      panel.focus({ preventScroll: true });
    });
  }

  return (
    <div className="td-detail td-java-detail">
      <Seo title={seo.title} description={seo.description} />
      <SubNav crumbs={crumbs(displayName)} />

      <div className="td-detail__layout td-java-detail__layout td-box td-box--light">
        <aside
          className="td-detail__rail-left td-java-detail__rail-left"
          aria-label={t("detail.v1.railLabel")}
        >
          <SiblingNavigator
            title={t("detail.v1.siblingsTitle")}
            items={siblings}
            activeId={instrumentation.name}
          />
          <OnPageAnchors anchors={anchors} activeId={activeTab} onSelectTab={handleRailSelectTab} />
        </aside>

        <div className="td-detail__main td-java-detail__main">
          <header className="td-detail-header">
            <span aria-hidden className="td-detail-header__stripe td-java-detail-header__stripe" />
            <div className="td-java-detail-header__eyebrow">
              <span>{t("detail.v1.eyebrow")}</span>
              {version && version !== "latest" && (
                <>
                  <span className="td-detail-header__dot" aria-hidden>
                    ·
                  </span>
                  <span>{version}</span>
                </>
              )}
            </div>
            <div className="td-detail-header__title-row">
              <h1 className="td-detail-header__title td-java-detail-header__title">
                {displayName}
              </h1>
              <span
                className={
                  instrumentation.disabled_by_default
                    ? "td-pill td-pill--warning"
                    : "td-pill td-pill--stable"
                }
              >
                {instrumentation.disabled_by_default
                  ? t("detail.badges.disabledByDefault")
                  : t("detail.badges.enabledByDefault")}
              </span>
            </div>
            {showRawName && (
              <code className="td-detail-header__slug td-java-detail-header__slug">
                {instrumentation.name}
              </code>
            )}
            {instrumentation.description && (
              <p className="td-detail-header__description">
                {renderWithInlineCode(instrumentation.description)}
              </p>
            )}
            <div className="td-detail-header__signals">
              {instrumentation.has_javaagent && (
                <span className="td-pill td-pill--info">{t("badges.agent.label")}</span>
              )}
              {instrumentation.has_standalone_library && (
                <span className="td-pill td-pill--neutral">{t("badges.library.label")}</span>
              )}
              {hasSpans && (
                <span className="td-detail-header__signal">{t("badges.spans.label")}</span>
              )}
              {hasMetrics && (
                <span className="td-detail-header__signal">{t("badges.metrics.label")}</span>
              )}
              {hasEvents && (
                <span className="td-detail-header__signal">{t("badges.events.label")}</span>
              )}
            </div>
            <div className="td-java-detail-header__controls">
              {availableVersions.length > 0 && version && version !== "latest" && (
                <div className="td-java-detail-release">
                  <label htmlFor={releaseSelectId} className="td-java-detail-release__label">
                    {t("detail.v1.releaseLabel")}
                  </label>
                  <select
                    id={releaseSelectId}
                    className="td-facet__select td-java-detail-release__select"
                    value={version}
                    aria-describedby={instrumentationVersionsError ? releaseErrorId : undefined}
                    onChange={(e) => handleVersionChange(e.target.value)}
                  >
                    {availableVersions.map((v) => (
                      <option key={v} value={v}>
                        {v === latestVersion ? t("detail.v1.latestOption", { version: v }) : v}
                      </option>
                    ))}
                  </select>
                  {instrumentationVersionsError && (
                    <p id={releaseErrorId} className="td-java-detail-release__note" role="status">
                      {t("detail.v1.versionsLoadError")}
                    </p>
                  )}
                </div>
              )}
              {(sourceUrl || libraryLink) && (
                <div className="td-detail-header__actions td-java-detail-header__actions">
                  {sourceUrl && (
                    <a
                      className="td-btn td-btn--outline-dark"
                      href={sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <GitHubIcon className="h-4 w-4" />
                      {t("detail.v1.sourceAction")}
                    </a>
                  )}
                  {libraryLink && (
                    <a
                      className="td-btn td-btn--outline-dark"
                      href={libraryLink}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden focusable="false" />
                      {t("detail.v1.libraryAction")}
                    </a>
                  )}
                </div>
              )}
            </div>
          </header>

          <section id="content" className="td-tabs">
            <div role="tablist" aria-label={t("detail.v1.tabsAriaLabel")} className="td-tabs__list">
              {visibleTabs.map((item, index) => (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[item.id] = el;
                  }}
                  role="tab"
                  type="button"
                  id={`td-tab-${item.id}`}
                  aria-selected={activeTab === item.id}
                  aria-controls={`td-panel-${item.id}`}
                  tabIndex={activeTab === item.id ? 0 : -1}
                  className={`td-tabs__btn ${activeTab === item.id ? "td-tabs__btn--active" : ""}`}
                  onClick={() => handleTabChange(item.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div
              ref={tabPanelRef}
              role="tabpanel"
              id={`td-panel-${activeTab}`}
              aria-labelledby={`td-tab-${activeTab}`}
              tabIndex={0}
              className="td-tabs__panel"
            >
              {activeTab === "details" && (
                <div className="td-java-detail-sections">
                  {((instrumentation.features && instrumentation.features.length > 0) ||
                    (instrumentation.semantic_conventions &&
                      instrumentation.semantic_conventions.length > 0)) && (
                    <section aria-labelledby="java-capabilities" className="td-detail-section">
                      <h2 id="java-capabilities" className="td-detail-section__title">
                        {t("detail.sections.capabilities")}
                      </h2>
                      {instrumentation.features && instrumentation.features.length > 0 && (
                        <div className="td-java-detail-card">
                          <h3 className="td-java-detail-card__label">
                            {t("detail.fields.features")}
                          </h3>
                          <ul className="td-java-detail-features">
                            {instrumentation.features.map((feature) => {
                              const info = getFeatureInfo(feature);
                              return (
                                <li key={feature} className="td-java-detail-features__item">
                                  <Check
                                    className="td-java-detail-features__icon"
                                    aria-hidden="true"
                                  />
                                  <div>
                                    <span className="td-java-detail-features__name">
                                      {info ? info.label : feature}
                                    </span>
                                    {info && (
                                      <p className="td-java-detail-features__desc">
                                        {info.description}
                                      </p>
                                    )}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      {instrumentation.semantic_conventions &&
                        instrumentation.semantic_conventions.length > 0 && (
                          <div className="td-java-detail-card">
                            <h3 className="td-java-detail-card__label">
                              {t("detail.fields.semanticConventions")}
                            </h3>
                            <div className="td-java-detail-tags">
                              {instrumentation.semantic_conventions.map((convention) => {
                                const info = getSemanticConventionInfo(convention);
                                if (info) {
                                  return (
                                    <a
                                      key={convention}
                                      href={info.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="td-java-detail-semconv"
                                    >
                                      {info.label}
                                      <ExternalLink
                                        className="h-3.5 w-3.5"
                                        aria-hidden
                                        focusable="false"
                                      />
                                    </a>
                                  );
                                }
                                return (
                                  <span key={convention} className="td-java-detail-tag">
                                    {convention}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </section>
                  )}

                  {(instrumentation.minimum_java_version ||
                    (instrumentation.javaagent_target_versions &&
                      instrumentation.javaagent_target_versions.length > 0)) && (
                    <section aria-labelledby="java-requirements" className="td-detail-section">
                      <h2 id="java-requirements" className="td-detail-section__title">
                        {t("detail.sections.requirements")}
                      </h2>
                      {instrumentation.minimum_java_version && (
                        <div className="td-java-detail-card">
                          <h3 className="td-java-detail-card__label">
                            {t("detail.fields.minimumJavaVersion")}
                          </h3>
                          <p className="m-0 text-base font-semibold">
                            {instrumentation.minimum_java_version}
                          </p>
                        </div>
                      )}

                      {instrumentation.javaagent_target_versions &&
                        instrumentation.javaagent_target_versions.length > 0 && (
                          <div className="td-java-detail-card">
                            <h3 className="td-java-detail-card__label">
                              {t("detail.fields.targetVersions")}
                              <Tooltip content={t("detail.tooltips.targetVersions")}>
                                <button
                                  type="button"
                                  aria-label={t("detail.tooltips.moreInfoAriaLabel", {
                                    field: t("detail.fields.targetVersions"),
                                  })}
                                  className="focus:ring-ring inline-flex cursor-help rounded-full opacity-75 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-1 focus:outline-none"
                                >
                                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </Tooltip>
                            </h3>
                            <div className="td-java-detail-tags">
                              {instrumentation.javaagent_target_versions.map((targetVersion) => (
                                <span key={targetVersion} className="td-java-detail-tag">
                                  {targetVersion}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                    </section>
                  )}

                  {instrumentation.scope && (
                    <section aria-labelledby="java-scope" className="td-detail-section">
                      <h2
                        id="java-scope"
                        className="td-detail-section__title flex items-center gap-2"
                      >
                        {t("detail.sections.scope")}
                        <Tooltip content={t("detail.tooltips.scope")}>
                          <button
                            type="button"
                            aria-label={t("detail.tooltips.moreInfoAriaLabel", {
                              field: t("detail.sections.scope"),
                            })}
                            className="focus:ring-ring inline-flex cursor-help rounded-full opacity-75 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-1 focus:outline-none"
                          >
                            <HelpCircle className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </Tooltip>
                      </h2>
                      <div className="td-java-detail-card">
                        <dl className="td-detail-facts">
                          <dt>{t("detail.fields.scopeName")}</dt>
                          <dd>
                            <code className="td-java-detail-code">
                              {instrumentation.scope.name}
                            </code>
                          </dd>
                          {instrumentation.scope.schema_url && (
                            <>
                              <dt>{t("detail.fields.schemaUrl")}</dt>
                              <dd>
                                <code className="td-java-detail-code">
                                  {instrumentation.scope.schema_url}
                                </code>
                              </dd>
                            </>
                          )}
                        </dl>
                      </div>
                    </section>
                  )}

                  {(libraryLink || (sourceUrl && sourcePath)) && (
                    <section aria-labelledby="java-links" className="td-detail-section">
                      <h2 id="java-links" className="td-detail-section__title">
                        {t("detail.sections.links")}
                      </h2>
                      <div className="td-java-detail-links">
                        {libraryLink && (
                          <div className="td-java-detail-card">
                            <h3 className="td-java-detail-card__label">
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              {t("detail.fields.libraryLink")}
                            </h3>
                            <a
                              href={libraryLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="td-java-detail-link"
                            >
                              {libraryLink}
                            </a>
                          </div>
                        )}
                        {sourceUrl && sourcePath && (
                          <div className="td-java-detail-card">
                            <h3 className="td-java-detail-card__label">
                              <Code className="h-3.5 w-3.5" aria-hidden="true" />
                              {t("detail.fields.sourcePath")}
                            </h3>
                            <a
                              href={sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="td-java-detail-link"
                            >
                              {sourcePath}
                            </a>
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {activeTab === "telemetry" &&
                (instrumentation.telemetry && instrumentation.telemetry.length > 0 ? (
                  <div className="td-java-detail-sections">
                    <div className="flex justify-center">
                      <div className="td-java-detail-switcher" role="group">
                        <button
                          type="button"
                          onClick={() => setShowComparison(false)}
                          aria-pressed={!showComparison}
                          className={`td-java-detail-switcher__btn ${
                            !showComparison ? "td-java-detail-switcher__btn--active" : ""
                          }`}
                        >
                          {t("detail.view.current")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowComparison(true)}
                          aria-pressed={showComparison}
                          className={`td-java-detail-switcher__btn ${
                            showComparison ? "td-java-detail-switcher__btn--active" : ""
                          }`}
                        >
                          {t("detail.view.comparison")}
                        </button>
                      </div>
                    </div>

                    {!showComparison ? (
                      <TelemetrySection telemetry={instrumentation.telemetry} />
                    ) : (
                      versionsData && (
                        <TelemetryComparisonSection
                          instrumentationName={param ?? ""}
                          versions={versionsData.versions}
                          currentVersion={version ?? ""}
                        />
                      )
                    )}
                  </div>
                ) : (
                  <div className="td-empty" role="status">
                    <Activity className="h-6 w-6" aria-hidden focusable="false" />
                    <p className="td-empty__lead">{t("detail.telemetry.empty")}</p>
                  </div>
                ))}

              {activeTab === "configuration" && (
                <InstrumentationConfigurationTab
                  configurations={instrumentation.configurations ?? []}
                />
              )}

              {activeTab === "standalone-library" &&
                hasStandaloneLibraryTab &&
                instrumentation.markdown_hash && (
                  <StandaloneLibraryTab
                    name={instrumentation.name}
                    markdownHash={instrumentation.markdown_hash}
                  />
                )}
            </div>
          </section>
        </div>

        <aside
          className="td-detail__rail-right td-java-detail__rail-right"
          aria-label={t("detail.v1.rightRailLabel")}
        >
          {timeline.length > 0 && version && version !== "latest" && (
            <VersionTimeline
              versions={timeline}
              currentVersion={version}
              buildHref={buildVersionHref}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
