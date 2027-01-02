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
 * JavascriptDetailPageV1 — one JavaScript instrumentation package, built only
 * from what the javascript database has:
 *   - `index.json` for the package list, its releases and current `related` and
 *     `conformance` pointers;
 *   - the content-addressed package file of the selected release;
 *   - the unversioned scenario-level conformance file, when the package has one.
 *
 * `?version=` selects a release; no value means the latest. Switching releases
 * only changes `version` and keeps the router state that remembers the list
 * filters, so the breadcrumb still returns to the filtered list. A version that
 * is not a release of the package gets its own not-found state.
 *
 * V1App already wraps every route in `<main>`, so the centre column is a `<div>`.
 */

import { AlertCircle, AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import { useId, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Seo } from "@/components/seo/seo";
import {
  useJavascriptConformance,
  useJavascriptIndex,
  useJavascriptPackage,
} from "@/hooks/use-javascript-data";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import { DEFAULT_TITLE } from "@/lib/seo/constants";
import { deriveJavascriptMeta, javascriptDetailPath } from "@/lib/seo/derive";
import type { DataState } from "@/hooks/data-state";
import type {
  JavascriptIndex,
  JavascriptIndexPackage,
  JavascriptPackage,
  JavascriptPackageConformance,
} from "@/types/javascript";
import { BreakableText } from "@/v1/components/detail/breakable-text";
import { InstallSection } from "@/v1/components/detail/install-section";
import {
  OnPageAnchors,
  SiblingNavigator,
  type OnPageAnchor,
  type SiblingItem,
} from "@/v1/components/detail/sibling-navigator";
import { VersionTimeline } from "@/v1/components/detail/version-timeline";
import {
  ConformanceSection,
  ModulesSection,
  OverviewSection,
  RelatedSection,
  SupportedVersionsSection,
  TestedVersionsSection,
} from "@/v1/components/javascript/javascript-detail-sections";
import { SubNav } from "@/v1/components/layout/sub-nav";
import {
  githubPathUrl,
  javascriptListHref,
  javascriptReleaseHref,
  npmReleaseUrl,
  resolveRelease,
} from "@/v1/lib/javascript-detail";
import { packageDisplayTitle } from "@/v1/lib/javascript-filters";
import { GitHubIcon } from "@/v1/components/icons/github-icon";

function StatusBox({ children }: { children: ReactNode }) {
  return (
    <div className="td-box td-box--light">
      <div className="td-box__container">{children}</div>
    </div>
  );
}

export function JavascriptDetailPageV1() {
  const { t } = useTranslation("javascript");
  const { name = "" } = useParams<{ name: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const releaseSelectId = useId();

  const listHref = javascriptListHref(location.state);
  const crumbs = (last: string) => [
    { label: t("list.crumbs.explorer"), href: "/" },
    { label: t("detail.crumbs.list"), href: listHref },
    { label: last },
  ];

  const indexQ = useJavascriptIndex();
  const index = indexQ.data;
  const entry = useMemo(() => index?.packages.find((p) => p.name === name), [index, name]);
  const requestedVersion = searchParams.get("version");
  const release = useMemo(
    () => (entry ? resolveRelease(entry, requestedVersion) : null),
    [entry, requestedVersion]
  );
  const found = release?.status === "found" ? release : null;

  const releaseQ = useJavascriptPackage(found ? name : "", found?.version);
  const conformance = useJavascriptConformance(found ? name : "", index);

  const siblings: SiblingItem[] = useMemo(
    () =>
      (index?.packages ?? [])
        .map((p) => ({
          id: p.name,
          name: p.name,
          displayName: packageDisplayTitle(p),
          href: javascriptDetailPath(p),
        }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [index]
  );

  if (indexQ.error) {
    return (
      <div className="td-detail td-js-detail">
        <Seo />
        <SubNav crumbs={crumbs(name)} />
        <StatusBox>
          <div className="td-empty" role="alert">
            <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
            <p className="td-empty__title">{t("detail.error.title")}</p>
            <p className="td-empty__lead">{t("detail.error.lead")}</p>
          </div>
        </StatusBox>
      </div>
    );
  }

  if (indexQ.loading || !index) {
    return (
      <div className="td-detail td-js-detail">
        <Seo />
        <SubNav crumbs={crumbs(name)} />
        <div className="td-detail__loading" role="status" aria-live="polite">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden focusable="false" />
          <span>{t("detail.loading")}</span>
        </div>
      </div>
    );
  }

  if (!entry || !release) {
    // Same title the edge serves for a path missing from the route manifest.
    return (
      <div className="td-detail td-js-detail">
        <Seo title={`Page not found — ${DEFAULT_TITLE}`} />
        <SubNav crumbs={crumbs(name)} />
        <StatusBox>
          <div className="td-empty" role="alert">
            <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
            <h1 className="td-empty__title">{t("detail.notFound.title")}</h1>
            <p className="td-empty__lead">{t("detail.notFound.lead", { name })}</p>
            <Link className="td-btn td-btn--outline-dark" to={listHref}>
              {t("detail.notFound.cta")}
            </Link>
          </div>
        </StatusBox>
      </div>
    );
  }

  const seo = deriveJavascriptMeta(entry);
  const title = packageDisplayTitle(entry);
  const latestVersion = entry.releases[0].version;

  if (release.status === "unknown") {
    return (
      <div className="td-detail td-js-detail">
        <Seo title={seo.title} description={seo.description} />
        <SubNav crumbs={crumbs(title)} />
        <StatusBox>
          <div className="td-empty" role="alert">
            <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
            <h1 className="td-empty__title">{t("detail.releaseNotFound.title")}</h1>
            <p className="td-empty__lead">
              {t("detail.releaseNotFound.lead", { name: title, version: release.requested })}
            </p>
            <Link
              className="td-btn td-btn--outline-dark"
              to={javascriptReleaseHref(entry.name, latestVersion, latestVersion, location.search)}
              state={location.state}
            >
              {t("detail.releaseNotFound.cta", { version: latestVersion })}
            </Link>
          </div>
        </StatusBox>
      </div>
    );
  }

  const releaseHref = (version: string) =>
    javascriptReleaseHref(entry.name, version, latestVersion, location.search);

  function selectRelease(version: string) {
    // Push, not replace: Back and Forward step through the releases viewed.
    void navigate(releaseHref(version), { state: location.state });
  }

  const pkg = releaseQ.data;
  const description = pkg?.description?.trim() || entry.description?.trim() || null;
  const isBrowser = (pkg?.platform ?? entry.platform) === "browser";
  const npmPackage = pkg?.npm_package?.trim() || entry.npm_package?.trim() || null;
  const npmHref = npmReleaseUrl(npmPackage, release.version);
  // Pinned to the release on screen, so the command installs exactly what this page describes.
  const installCommand = npmPackage ? `npm install ${npmPackage}@${release.version}` : null;
  const sourceHref = pkg ? githubPathUrl(pkg.repository, pkg.source_path) : null;
  const modules = pkg?.modules ?? [];
  const related = entry.related ?? [];

  const latestHash = entry.releases[0].hash;
  const timeline = entry.releases.map((r, i) => ({
    version: r.version,
    summary:
      i === 0
        ? t("detail.releases.latest")
        : r.hash === latestHash
          ? t("detail.releases.sameAsLatest")
          : undefined,
  }));

  const anchors: OnPageAnchor[] = pkg
    ? [
        { id: "overview", label: t("detail.anchors.overview") },
        ...(installCommand ? [{ id: "install", label: t("detail.anchors.install") }] : []),
        ...(related.length > 0 ? [{ id: "related", label: t("detail.anchors.related") }] : []),
        ...(pkg.supported_versions
          ? [{ id: "supported", label: t("detail.anchors.supported") }]
          : []),
        ...(pkg.tested_versions ? [{ id: "tested", label: t("detail.anchors.tested") }] : []),
        ...(modules.length > 0 ? [{ id: "modules", label: t("detail.anchors.modules") }] : []),
        ...(isBrowser ? [{ id: "conformance", label: t("detail.anchors.conformance") }] : []),
      ]
    : [];

  return (
    <div className="td-detail td-js-detail">
      <Seo title={seo.title} description={seo.description} />
      <SubNav crumbs={crumbs(title)} />

      <div className="td-detail__layout td-js-detail__layout td-box td-box--light">
        <aside
          className="td-detail__rail-left td-js-detail__rail-left"
          aria-label={t("detail.railLabel")}
        >
          <SiblingNavigator
            title={t("detail.siblingsTitle")}
            items={siblings}
            activeId={entry.name}
          />
          <OnPageAnchors anchors={anchors} />
        </aside>

        <div className="td-detail__main td-js-detail__main">
          <header className="td-detail-header td-js-detail-header">
            <span
              aria-hidden
              className={`td-detail-header__stripe td-js-detail-header__stripe ${
                isBrowser ? "td-js-detail-header__stripe--browser" : ""
              }`}
            />
            <div className="td-js-detail-header__eyebrow">
              <span>{t("detail.header.eyebrow")}</span>
              <span className="td-detail-header__dot" aria-hidden>
                ·
              </span>
              <span>{release.version}</span>
            </div>
            <div className="td-detail-header__title-row">
              <h1 className="td-detail-header__title td-js-detail-header__title">
                <BreakableText value={title} />
              </h1>
            </div>
            {title !== entry.name && <code className="td-detail-header__slug">{entry.name}</code>}
            {description && (
              <p className="td-detail-header__description">{renderWithInlineCode(description)}</p>
            )}
            <div className="td-detail-header__signals">
              {isBrowser && (
                <span className="td-pill td-pill--info">{t("detail.badges.browser")}</span>
              )}
              {(pkg?.in_auto_instrumentations_node ?? entry.in_auto_instrumentations_node) && (
                <span className="td-pill td-pill--stable">{t("detail.badges.autoNode")}</span>
              )}
              {modules.length > 0 && (
                <span className="td-pill td-pill--neutral">
                  {t("detail.badges.modules", { count: modules.length })}
                </span>
              )}
            </div>
            <div className="td-js-detail-header__controls">
              <div className="td-js-detail-release">
                <label htmlFor={releaseSelectId} className="td-js-detail-release__label">
                  {t("detail.header.release")}
                </label>
                <select
                  id={releaseSelectId}
                  className="td-facet__select td-js-detail-release__select"
                  value={release.version}
                  onChange={(e) => selectRelease(e.target.value)}
                >
                  {entry.releases.map((r, i) => (
                    <option key={r.version} value={r.version}>
                      {i === 0
                        ? t("detail.header.latestOption", { version: r.version })
                        : r.version}
                    </option>
                  ))}
                </select>
              </div>
              {(npmHref || sourceHref) && (
                <div className="td-detail-header__actions td-js-detail-header__actions">
                  {npmHref && (
                    <a
                      className="td-btn td-btn--outline-dark"
                      href={npmHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden focusable="false" />
                      {t("detail.header.npm")}
                    </a>
                  )}
                  {sourceHref && (
                    <a
                      className="td-btn td-btn--outline-dark"
                      href={sourceHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <GitHubIcon className="h-4 w-4" />
                      {t("detail.header.source")}
                    </a>
                  )}
                </div>
              )}
            </div>
          </header>

          {!release.isLatest && (
            <div className="td-js-detail-note" role="note">
              <AlertTriangle className="td-js-detail-note__icon" aria-hidden focusable="false" />
              <p>
                {t("detail.header.olderRelease", {
                  version: release.version,
                  latest: latestVersion,
                })}{" "}
                <Link to={releaseHref(latestVersion)} state={location.state}>
                  {t("detail.header.viewLatest")}
                </Link>
              </p>
            </div>
          )}

          {releaseQ.error ? (
            <div className="td-empty" role="alert">
              <AlertCircle className="h-6 w-6" aria-hidden focusable="false" />
              <p className="td-empty__title">{t("detail.error.title")}</p>
              <p className="td-empty__lead">{t("detail.error.lead")}</p>
            </div>
          ) : !pkg ? (
            <div className="td-detail__loading" role="status" aria-live="polite">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden focusable="false" />
              <span>{t("detail.loading")}</span>
            </div>
          ) : (
            <ReleaseSections
              entry={entry}
              index={index}
              pkg={pkg}
              version={release.version}
              isLatest={release.isLatest}
              installCommand={installCommand}
              conformance={isBrowser ? conformance : null}
            />
          )}
        </div>

        <aside
          className="td-detail__rail-right td-js-detail__rail-right"
          aria-label={t("detail.rightRailLabel")}
        >
          <VersionTimeline
            versions={timeline}
            currentVersion={release.version}
            buildHref={releaseHref}
            linkState={location.state}
          />
        </aside>
      </div>
    </div>
  );
}

function ReleaseSections({
  entry,
  index,
  pkg,
  version,
  isLatest,
  installCommand,
  conformance,
}: {
  entry: JavascriptIndexPackage;
  index: JavascriptIndex;
  pkg: JavascriptPackage;
  version: string;
  isLatest: boolean;
  installCommand: string | null;
  conformance: DataState<JavascriptPackageConformance> | null;
}) {
  const { t } = useTranslation("javascript");
  const related = entry.related ?? [];
  return (
    <>
      <OverviewSection entry={entry} pkg={pkg} version={version} isLatest={isLatest} />
      {installCommand && (
        <InstallSection
          id="install"
          className="td-js-detail-section"
          title={t("detail.install.title")}
          description={t("detail.install.description")}
          command={installCommand}
          copyLabel={t("detail.install.copy")}
        />
      )}
      {related.length > 0 && <RelatedSection related={related} index={index} />}
      {pkg.supported_versions && (
        <SupportedVersionsSection rows={pkg.supported_versions} pkg={pkg} />
      )}
      {pkg.tested_versions && <TestedVersionsSection rows={pkg.tested_versions} pkg={pkg} />}
      {pkg.modules && pkg.modules.length > 0 && (
        <ModulesSection modules={pkg.modules} repository={pkg.repository} />
      )}
      {conformance && (
        <ConformanceSection
          selectedVersion={version}
          loading={conformance.loading}
          error={conformance.error}
          data={conformance.data}
        />
      )}
    </>
  );
}
