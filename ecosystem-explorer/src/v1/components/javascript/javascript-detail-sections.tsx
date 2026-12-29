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
 * Content sections of the JavaScript package detail page. Each one renders only
 * what the registry has for the selected release. Every external link is
 * validated to `http:`/`https:` by the helpers in `@/v1/lib/javascript-detail`.
 */

import { AlertCircle, ExternalLink, Info, Loader2 } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import type {
  JavascriptIndex,
  JavascriptIndexPackage,
  JavascriptModule,
  JavascriptPackage,
  JavascriptRelatedPackage,
  JavascriptSupportedVersion,
  JavascriptTestedVersion,
  JavascriptConformanceBucket,
  JavascriptConformanceSummary,
  JavascriptPackageConformance,
} from "@/types/javascript";
import {
  githubPathUrl,
  githubRefUrl,
  githubRepositoryUrl,
  npmReleaseUrl,
  relatedTarget,
} from "@/v1/lib/javascript-detail";
import { safeHttpUrl } from "@/v1/lib/javascript-filters";

function ExternalAnchor({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="td-js-detail__link" href={href} target="_blank" rel="noopener noreferrer">
      <span>{children}</span>
      <ExternalLink className="td-js-detail__link-icon" aria-hidden focusable="false" />
    </a>
  );
}

/**
 * Text with a line-break opportunity after every `/` and `.`, so long package
 * names, import paths and attribute keys wrap at a boundary instead of mid-word.
 */
export function BreakableText({ value }: { value: string }) {
  return (
    <>
      {value.split(/(?<=[/.])/).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}

function PathCode({ value }: { value: string }) {
  return (
    <code className="td-js-detail__path">
      <BreakableText value={value} />
    </code>
  );
}

function Section({
  id,
  title,
  lead,
  aside,
  children,
}: {
  id: string;
  title: string;
  lead?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} className="td-detail-section td-js-detail-section" aria-labelledby={headingId}>
      <div className="td-js-detail-section__head">
        <h2 id={headingId} className="td-detail-section__title">
          {title}
        </h2>
        {aside}
      </div>
      {lead && <p className="td-detail-section__lead">{lead}</p>}
      {children}
    </section>
  );
}

export interface OverviewSectionProps {
  entry: JavascriptIndexPackage;
  pkg: JavascriptPackage;
  version: string;
  isLatest: boolean;
}

export function OverviewSection({ entry, pkg, version, isLatest }: OverviewSectionProps) {
  const { t } = useTranslation("javascript");
  const npmPackage = pkg.npm_package?.trim() || entry.npm_package?.trim() || null;
  const npmHref = npmReleaseUrl(npmPackage, version);
  const repositoryHref = githubRepositoryUrl(pkg.repository);
  const sourceHref = githubPathUrl(pkg.repository, pkg.source_path);
  const autoNode = pkg.in_auto_instrumentations_node ?? entry.in_auto_instrumentations_node;
  const isBrowser = (pkg.platform ?? entry.platform) === "browser";
  const notSpecified = t("detail.overview.notSpecified");

  return (
    <Section id="overview" title={t("detail.overview.title")}>
      <dl className="td-js-detail-facts">
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.release")}</dt>
          <dd>
            <code>{version}</code>
            {isLatest && (
              <span className="td-pill td-pill--info">{t("detail.overview.latest")}</span>
            )}
            <span className="td-js-detail-facts__muted">
              {t("detail.overview.releases", { count: entry.releases.length })}
            </span>
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.npmPackage")}</dt>
          <dd>
            {npmPackage && npmHref ? (
              <ExternalAnchor href={npmHref}>{npmPackage}</ExternalAnchor>
            ) : npmPackage ? (
              <code>{npmPackage}</code>
            ) : (
              notSpecified
            )}
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.repository")}</dt>
          <dd>
            {pkg.repository && repositoryHref ? (
              <ExternalAnchor href={repositoryHref}>{pkg.repository}</ExternalAnchor>
            ) : pkg.repository ? (
              <code>{pkg.repository}</code>
            ) : (
              notSpecified
            )}
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.sourcePath")}</dt>
          <dd>
            {pkg.source_path && sourceHref ? (
              <ExternalAnchor href={sourceHref}>
                <PathCode value={pkg.source_path} />
              </ExternalAnchor>
            ) : pkg.source_path ? (
              <PathCode value={pkg.source_path} />
            ) : (
              notSpecified
            )}
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.platform")}</dt>
          <dd>
            {isBrowser ? t("detail.overview.platformBrowser") : t("detail.overview.platformAny")}
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.nodeEngine")}</dt>
          <dd>{pkg.node_engine ? <code>{pkg.node_engine}</code> : notSpecified}</dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.overview.autoNode")}</dt>
          <dd data-auto-node={autoNode ? "included" : "not-included"}>
            {autoNode ? (
              <span className="td-pill td-pill--stable">{t("detail.badges.autoNode")}</span>
            ) : null}
            <span>
              {autoNode
                ? t("detail.overview.autoNodeIncluded")
                : t("detail.overview.autoNodeNotIncluded")}
            </span>
          </dd>
        </div>
      </dl>
    </Section>
  );
}

export function RelatedSection({
  related,
  index,
}: {
  related: JavascriptRelatedPackage[];
  index: JavascriptIndex;
}) {
  const { t } = useTranslation("javascript");
  return (
    <Section id="related" title={t("detail.related.title")} lead={t("detail.related.lead")}>
      <ul className="td-js-detail-related">
        {related.map((item) => {
          const target = relatedTarget(item, index);
          const sourceHref = safeHttpUrl(item.source_url);
          const referenceHref = safeHttpUrl(item.reference_url);
          return (
            <li
              key={`${item.npm_package}:${item.import_path ?? ""}`}
              className="td-js-detail-related__item"
            >
              <div className="td-js-detail-related__name">
                {target.kind === "internal" ? (
                  <Link className="td-js-detail__link" to={target.href}>
                    {target.label}
                  </Link>
                ) : target.kind === "external" ? (
                  <ExternalAnchor href={target.href}>{target.label}</ExternalAnchor>
                ) : (
                  <code>{target.label}</code>
                )}
              </div>
              {item.import_path && (
                <p className="td-js-detail-related__meta">
                  <span>{t("detail.related.importPath")}: </span>
                  <PathCode value={item.import_path} />
                </p>
              )}
              {item.note && (
                <p className="td-js-detail-related__note">{renderWithInlineCode(item.note)}</p>
              )}
              {(sourceHref || referenceHref) && (
                <p className="td-js-detail-related__links">
                  {sourceHref && (
                    <ExternalAnchor href={sourceHref}>{t("detail.related.source")}</ExternalAnchor>
                  )}
                  {referenceHref && (
                    <ExternalAnchor href={referenceHref}>
                      {t("detail.related.reference")}
                    </ExternalAnchor>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

interface SourceCellProps {
  value: string;
  repository?: string;
  sourcePath?: string;
}

function SourceCell({ value, repository, sourcePath }: SourceCellProps) {
  // `source` names a file inside the package (README.md, .tav.yml), so it links
  // to that file next to the package source when both are known.
  const href = sourcePath
    ? githubPathUrl(repository, `${sourcePath}/${value}`, { kind: "blob" })
    : null;
  return href ? (
    <ExternalAnchor href={href}>
      <code>{value}</code>
    </ExternalAnchor>
  ) : (
    <code>{value}</code>
  );
}

export function SupportedVersionsSection({
  rows,
  pkg,
}: {
  rows: JavascriptSupportedVersion[];
  pkg: JavascriptPackage;
}) {
  const { t } = useTranslation("javascript");
  return (
    <Section id="supported" title={t("detail.supported.title")} lead={t("detail.supported.lead")}>
      {rows.length === 0 ? (
        <p className="td-detail-section__lead td-js-detail-section__empty">
          {t("detail.supported.empty")}
        </p>
      ) : (
        <div className="td-table-wrap" tabIndex={0} aria-label={t("detail.supported.title")}>
          <table className="td-table td-js-detail-table">
            <thead>
              <tr>
                <th scope="col">{t("detail.supported.library")}</th>
                <th scope="col">{t("detail.supported.range")}</th>
                <th scope="col">{t("detail.supported.source")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={`${row.package}-${i}`} className="td-table__row">
                  <td>
                    <code>{row.package}</code>
                  </td>
                  <td>
                    <code>{row.version_range}</code>
                  </td>
                  <td>
                    <SourceCell
                      value={row.source}
                      repository={pkg.repository}
                      sourcePath={pkg.source_path}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function TestedVersionsSection({
  rows,
  pkg,
}: {
  rows: JavascriptTestedVersion[];
  pkg: JavascriptPackage;
}) {
  const { t } = useTranslation("javascript");
  const none = t("detail.none");
  return (
    <Section id="tested" title={t("detail.tested.title")} lead={t("detail.tested.lead")}>
      {rows.length === 0 ? (
        <p className="td-detail-section__lead td-js-detail-section__empty">
          {t("detail.tested.empty")}
        </p>
      ) : (
        <div className="td-table-wrap" tabIndex={0} aria-label={t("detail.tested.title")}>
          <table className="td-table td-js-detail-table">
            <thead>
              <tr>
                <th scope="col">{t("detail.tested.library")}</th>
                <th scope="col">{t("detail.tested.range")}</th>
                <th scope="col">{t("detail.tested.mode")}</th>
                <th scope="col">{t("detail.tested.exclude")}</th>
                <th scope="col">{t("detail.tested.source")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={`${row.package}-${row.range}-${i}`} className="td-table__row">
                  <td>
                    <code>{row.package}</code>
                  </td>
                  <td>
                    <code>{row.range}</code>
                  </td>
                  <td>{row.mode ? <code>{row.mode}</code> : none}</td>
                  <td>{row.exclude ? <code>{row.exclude}</code> : none}</td>
                  <td>
                    <SourceCell
                      value={row.source}
                      repository={pkg.repository}
                      sourcePath={pkg.source_path}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function ModulesSection({
  modules,
  repository,
}: {
  modules: JavascriptModule[];
  repository?: string;
}) {
  const { t } = useTranslation("javascript");
  const none = t("detail.none");
  return (
    <Section
      id="modules"
      title={t("detail.modules.title")}
      lead={t("detail.modules.lead", { count: modules.length })}
    >
      <div className="td-table-wrap" tabIndex={0} aria-label={t("detail.modules.title")}>
        <table className="td-table td-js-detail-table td-js-detail-table--modules">
          <thead>
            <tr>
              <th scope="col">{t("detail.modules.name")}</th>
              <th scope="col">{t("detail.modules.importPath")}</th>
              <th scope="col">{t("detail.modules.sourcePath")}</th>
              <th scope="col">{t("detail.modules.scopeName")}</th>
            </tr>
          </thead>
          <tbody>
            {modules.map((mod) => {
              const sourceHref = githubPathUrl(repository, mod.source_path);
              return (
                <tr key={mod.name} className="td-table__row">
                  <th scope="row">
                    <code>{mod.name}</code>
                  </th>
                  <td>
                    <PathCode value={mod.import_path} />
                  </td>
                  <td>
                    {sourceHref ? (
                      <ExternalAnchor href={sourceHref}>
                        <PathCode value={mod.source_path} />
                      </ExternalAnchor>
                    ) : (
                      <PathCode value={mod.source_path} />
                    )}
                  </td>
                  <td>{mod.scope_name ? <PathCode value={mod.scope_name} /> : none}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

const COVERAGE_LEVELS = [
  "required",
  "conditionally_required_conditional",
  "recommended",
  "recommended_conditional",
  "opt_in",
] as const;

function coverageRows(summary: JavascriptConformanceSummary | Record<string, unknown>) {
  return COVERAGE_LEVELS.flatMap((level) => {
    const bucket = (summary as Record<string, JavascriptConformanceBucket | undefined>)[level];
    return bucket && typeof bucket.declared === "number" && typeof bucket.emitted === "number"
      ? [{ level, bucket }]
      : [];
  });
}

export interface ConformanceSectionProps {
  selectedVersion: string;
  loading: boolean;
  error: Error | null;
  data: JavascriptPackageConformance | null;
}

export function ConformanceSection({
  selectedVersion,
  loading,
  error,
  data,
}: ConformanceSectionProps) {
  const { t } = useTranslation("javascript");
  const reportHref =
    data &&
    githubPathUrl(data.source.repository, data.source.report_path, {
      ref: data.source.revision,
      kind: "blob",
    });
  // The report is keyed by package. A source revision identifies the report,
  // but does not bind the selected npm release to an individual run.
  const badge = data && (
    <span className="td-pill td-pill--neutral td-js-detail__badge">
      {t("detail.conformance.badge")}
    </span>
  );

  let body: ReactNode;
  if (error) {
    body = (
      <p
        className="td-detail-section__lead td-js-detail-section__empty td-js-detail-section__empty--error"
        role="alert"
      >
        <AlertCircle className="h-4 w-4" aria-hidden focusable="false" />
        <span>{t("detail.conformance.error")}</span>
      </p>
    );
  } else if (loading) {
    body = (
      <p
        className="td-detail-section__lead td-js-detail-section__empty"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden focusable="false" />
        <span>{t("detail.conformance.loading")}</span>
      </p>
    );
  } else {
    body = data ? (
      <ConformanceBody data={data} reportHref={reportHref || null} />
    ) : (
      <p className="td-detail-section__lead">{t("detail.conformance.missing")}</p>
    );
  }

  return (
    <Section id="conformance" title={t("detail.conformance.title")} aside={badge}>
      <div className="td-js-detail-note" role="note">
        <Info className="td-js-detail-note__icon" aria-hidden focusable="false" />
        <p>
          {t("detail.conformance.unmeasured", { version: selectedVersion })}
          {data && ` ${t("detail.conformance.notice")}`}
        </p>
      </div>
      {body}
    </Section>
  );
}

function ConformanceBody({
  data,
  reportHref,
}: {
  data: JavascriptPackageConformance;
  reportHref: string | null;
}) {
  const { t } = useTranslation("javascript");
  const { target, registry, source } = data;
  const semconvHref = githubRefUrl(registry.repository, registry.ref, registry.dir);
  const rows = coverageRows(target.summary ?? {});
  const findings = Array.isArray(target.findings) ? target.findings : [];
  const signals = Array.isArray(target.signals) ? target.signals : [];
  const none = t("detail.none");

  return (
    <>
      <dl className="td-js-detail-facts">
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.conformance.target")}</dt>
          <dd>
            <PathCode value={target.id} />
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.conformance.scenarios")}</dt>
          <dd className="td-js-detail-chips">
            {target.scenario_classes.length > 0
              ? target.scenario_classes.map((scenario) => (
                  <span key={scenario} className="td-pill td-pill--neutral">
                    {scenario}
                  </span>
                ))
              : none}
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.conformance.semconv")}</dt>
          <dd>
            {semconvHref ? (
              <ExternalAnchor href={semconvHref}>
                <code>{registry.ref}</code>
              </ExternalAnchor>
            ) : (
              <code>{registry.ref}</code>
            )}
          </dd>
        </div>
        {target.instrumented_library && (
          <div className="td-js-detail-facts__row">
            <dt>{t("detail.conformance.library")}</dt>
            <dd>
              <code>{target.instrumented_library}</code>
            </dd>
          </div>
        )}
        {target.runner && (
          <div className="td-js-detail-facts__row">
            <dt>{t("detail.conformance.runner")}</dt>
            <dd>
              <code>{target.runner}</code>
            </dd>
          </div>
        )}
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.conformance.packageVersion")}</dt>
          <dd>{t("detail.conformance.packageVersionUnknown")}</dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.conformance.report")}</dt>
          <dd>
            {reportHref ? (
              <ExternalAnchor href={reportHref}>
                <code>{source.repository}</code>
              </ExternalAnchor>
            ) : (
              <code>{source.repository}</code>
            )}
          </dd>
        </div>
        <div className="td-js-detail-facts__row">
          <dt>{t("detail.conformance.findings")}</dt>
          <dd>{target.summary?.findings ?? findings.length}</dd>
        </div>
      </dl>

      {rows.length > 0 && (
        <>
          <h3 className="td-detail-section__subtitle">{t("detail.conformance.coverageTitle")}</h3>
          <div
            className="td-table-wrap"
            tabIndex={0}
            aria-label={t("detail.conformance.coverageTitle")}
          >
            <table className="td-table td-js-detail-table">
              <thead>
                <tr>
                  <th scope="col">{t("detail.conformance.level")}</th>
                  <th scope="col">{t("detail.conformance.emitted")}</th>
                  <th scope="col">{t("detail.conformance.declared")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ level, bucket }) => (
                  <tr key={level} className="td-table__row" data-level={level}>
                    <th scope="row">{t(`detail.conformance.levels.${level}`)}</th>
                    <td>{bucket.emitted}</td>
                    <td>{bucket.declared}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {signals.length > 0 && (
        <>
          <h3 className="td-detail-section__subtitle">{t("detail.conformance.signalsTitle")}</h3>
          <div
            className="td-table-wrap"
            tabIndex={0}
            aria-label={t("detail.conformance.signalsTitle")}
          >
            <table className="td-table td-js-detail-table">
              <thead>
                <tr>
                  <th scope="col">{t("detail.conformance.signal")}</th>
                  <th scope="col">{t("detail.conformance.type")}</th>
                  <th scope="col">{t("detail.conformance.emittedAttributes")}</th>
                  <th scope="col">{t("detail.conformance.missingAttributes")}</th>
                </tr>
              </thead>
              <tbody>
                {signals.map((signal) => (
                  <tr key={`${signal.type}:${signal.name}`} className="td-table__row">
                    <th scope="row">
                      <PathCode value={signal.name} />
                    </th>
                    <td>{signal.type}</td>
                    <td>
                      <AttributeList values={signal.emitted} empty={none} />
                    </td>
                    <td>
                      <AttributeList values={signal.missing} empty={none} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {findings.length > 0 && (
        <details className="td-js-detail-findings">
          <summary>{t("detail.conformance.findingsSummary", { count: findings.length })}</summary>
          <ul className="td-js-detail-findings__list">
            {findings.map((finding, i) => (
              <li key={`${finding.id}-${i}`}>
                <code>{finding.id}</code>
                <span>{finding.message}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function AttributeList({ values, empty }: { values: string[]; empty: string }) {
  if (!Array.isArray(values) || values.length === 0) return <>{empty}</>;
  return (
    <ul className="td-js-detail-attrs">
      {values.map((value) => (
        <li key={value}>
          <PathCode value={value} />
        </li>
      ))}
    </ul>
  );
}
