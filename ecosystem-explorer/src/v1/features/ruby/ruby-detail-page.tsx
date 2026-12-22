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

import { AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import { useMemo } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Seo } from "@/components/seo/seo";
import { CopyButton } from "@/components/ui/copy-button";
import { gemLinks, installCommand } from "@/lib/ruby-links";
import { deriveRubyGemMeta, rubyGemDetailPath } from "@/lib/seo/derive";
import { useGemDetail } from "@/features/ruby/hooks/use-gem-detail";
import { RUBY_LIST_PATH, releasePath } from "@/features/ruby/utils/catalogue";
import { SubNav } from "@/v1/components/layout/sub-nav";
import { SiblingNavigator } from "@/v1/components/detail/sibling-navigator";
import { VersionTimeline } from "@/v1/components/detail/version-timeline";

export function RubyDetailPageV1() {
  const { t } = useTranslation("ruby");
  const { name = "" } = useParams<{ name: string }>();
  const [searchParams] = useSearchParams();
  const requestedVersion = searchParams.get("version");
  const { detail, gems } = useGemDetail(name, requestedVersion);

  const siblings = useMemo(
    () =>
      gems.map((gem) => ({
        id: gem.name,
        name: gem.name,
        displayName: gem.name,
        href: rubyGemDetailPath(gem),
      })),
    [gems]
  );

  const subNav = (
    <SubNav
      crumbs={[
        { label: t("breadcrumb.explorer"), href: "/" },
        { label: t("breadcrumb.ruby") },
        { label: t("breadcrumb.components"), href: RUBY_LIST_PATH },
        { label: name },
      ]}
    />
  );

  if (detail.status !== "ready") {
    const key = detail.status === "error" ? "error" : "notFound";
    return (
      <div className="td-detail">
        <Seo />
        {subNav}
        <div className="td-box td-box--light">
          <div className="td-box__container">
            {detail.status === "loading" ? (
              <div className="td-list-loading" role="status">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                <span>{t("detail.loading")}</span>
              </div>
            ) : (
              <div className="td-empty" role="alert">
                <h1 className="td-empty__title">{t(`detail.${key}.title`)}</h1>
                <p className="td-empty__lead">{t(`detail.${key}.description`, { name })}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const { entry, gem, version, invalidVersion } = detail;
  const description = gem.description ?? entry.description;
  const seo = deriveRubyGemMeta({ name: entry.name, description });
  const links = gemLinks(gem, version);
  const install = installCommand(entry.name, version, entry.version);

  return (
    <div className="td-detail">
      <Seo title={seo.title} description={seo.description} />
      {subNav}

      <div className="td-detail__layout td-box td-box--light">
        <aside className="td-detail__rail-left" aria-label={t("detail.railLabel")}>
          <SiblingNavigator title={t("detail.siblings")} items={siblings} activeId={entry.name} />
        </aside>

        <div className="td-detail__main">
          {invalidVersion && (
            <div className="td-detail-notice" role="note">
              <AlertTriangle className="td-detail-notice__icon" aria-hidden />
              <div className="td-detail-notice__body">
                <p className="td-detail-notice__description">
                  {t("detail.invalidVersion", { version: requestedVersion, latest: entry.version })}
                </p>
              </div>
            </div>
          )}

          <header className="td-detail-header">
            <div className="td-detail-header__title-row">
              <h1 className="td-detail-header__title">{entry.name}</h1>
              <span className="td-pill td-pill--info">{version}</span>
            </div>
            {description && <p className="td-detail-header__description">{description}</p>}
            <div className="td-detail-header__actions">
              {(["source", "docs", "rubygems"] as const).map(
                (key) =>
                  links[key] && (
                    <a
                      key={key}
                      className="td-btn td-btn--outline-regular"
                      href={links[key]}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t(`detail.links.${key}`)}
                      <ExternalLink className="h-4 w-4" aria-hidden focusable="false" />
                    </a>
                  )
              )}
            </div>
          </header>

          <section aria-labelledby="ruby-overview" className="td-detail-section">
            <h2 id="ruby-overview" className="td-detail-section__title">
              {t("detail.overview.title")}
            </h2>
            <dl className="td-detail-facts">
              <dt>{t("types.label")}</dt>
              <dd>{t(`types.${entry.component_type}`)}</dd>
              <dt>{t("detail.overview.version")}</dt>
              <dd>
                {version}
                {version === entry.version && ` (${t("detail.latest")})`}
              </dd>
              <dt>{t("detail.overview.requiresRuby")}</dt>
              <dd>{gem.required_ruby_version ?? t("detail.overview.notSpecified")}</dd>
            </dl>
          </section>

          <section aria-labelledby="ruby-install" className="td-detail-section">
            <h2 id="ruby-install" className="td-detail-section__title">
              {t("detail.install.title")}
            </h2>
            <div className="flex items-center gap-2">
              <pre className="td-example__code flex-1">
                <code>{install}</code>
              </pre>
              <CopyButton
                text={install}
                label={t("detail.install.copy")}
                className="td-btn td-btn--outline-regular"
              />
            </div>
          </section>
        </div>

        <aside className="td-detail__rail-right" aria-label={t("detail.releases")}>
          <VersionTimeline
            versions={entry.releases.map((release) => ({
              version: release.version,
              summary: release.version === entry.version ? t("detail.latest") : undefined,
            }))}
            currentVersion={version}
            buildHref={(v) => releasePath(entry, v)}
          />
        </aside>
      </div>
    </div>
  );
}
