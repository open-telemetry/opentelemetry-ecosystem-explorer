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

import { useEffect, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Seo } from "@/components/seo/seo";
import { useEcosystemStats } from "@/hooks/use-ecosystem-stats";
import { useJavascriptIndex } from "@/hooks/use-javascript-data";
import { usePythonIndex } from "@/hooks/use-python-data";
import { isV1PreviewAvailable, isV1PreviewEnabled, setV1Preview } from "@/lib/v1-preview";

const REPO_URL = "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer";
const POST_URL = "https://opentelemetry.io/blog/2026/exploring-instrumentation-ecosystem/";
const CONFORMANCE_URL = "https://github.com/open-telemetry/semantic-conventions-conformance";
const WEAVER_URL = "https://github.com/open-telemetry/weaver";

/** Section ids in page order: anchor targets, and the `v1.<id>` locale groups. */
const SECTIONS = ["what", "why", "explore", "sources", "ahead", "involved"] as const;
type SectionId = (typeof SECTIONS)[number];

const INVOLVED_LINKS = [
  { id: "sourceCode", href: REPO_URL },
  { id: "reportBug", href: `${REPO_URL}/issues/new?labels=bug` },
  { id: "requestFeature", href: `${REPO_URL}/issues/new?labels=enhancement` },
  { id: "contributing", href: `${REPO_URL}/blob/main/CONTRIBUTING.md` },
  { id: "slack", href: "https://cloud-native.slack.com/archives/C09N6DDGSPQ" },
] as const;

let initialHashHandled = false;

/** About page (v1): a reference page with an "On this page" nav beside the content. */
export function AboutPageV1() {
  const { t } = useTranslation("about");

  // The page is lazy, so on a direct visit to `/about#ahead` the browser looks for the
  // target before it exists. Only the first mount scrolls: on back/forward the browser
  // restores the reader's own position.
  useEffect(() => {
    if (initialHashHandled) return;
    initialHashHandled = true;
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div className="td-about">
      <Seo />
      <header className="td-about__header">
        <h1 className="td-about__title">{t("v1.heading")}</h1>
        <p className="td-about__lead">{t("v1.lead")}</p>
      </header>

      <div className="td-about__layout">
        <nav className="td-about__toc" aria-label={t("v1.tocLabel")}>
          <p className="td-about__toc-title" aria-hidden="true">
            {t("v1.tocLabel")}
          </p>
          <ul className="td-about__toc-list">
            {SECTIONS.map((id) => (
              <li key={id}>
                <a className="td-about__toc-link" href={`#${id}`}>
                  {t(`v1.${id}.heading`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="td-about__content">
          <Section id="what">
            <p>{t("v1.what.body1")}</p>
            <p>{t("v1.what.body2")}</p>
          </Section>

          <Section id="why">
            <p>{t("v1.why.body1")}</p>
            <p>{t("v1.why.body2")}</p>
            <div className="td-about__questions">
              <p id="about-questions" className="td-about__questions-title">
                {t("v1.why.questions.title")}
              </p>
              <ul className="td-about__questions-list" aria-labelledby="about-questions">
                <li>{t("v1.why.questions.adoption")}</li>
                <li>{t("v1.why.questions.missing")}</li>
                <li>{t("v1.why.questions.gaps")}</li>
              </ul>
            </div>
          </Section>

          <Section id="explore">
            <EcosystemCards />
          </Section>

          <Section id="sources">
            <p>{t("v1.sources.body")}</p>
            <ul className="td-about__rows">
              <Row
                title={t("v1.sources.code.title")}
                description={t("v1.sources.code.description")}
              />
              <Row
                title={t("v1.sources.maintainers.title")}
                description={t("v1.sources.maintainers.description")}
              />
              <Row
                title={t("v1.sources.runtime.title")}
                description={
                  <Trans
                    i18nKey="v1.sources.runtime.description"
                    ns="about"
                    components={{ conformanceLink: <ExternalLink href={CONFORMANCE_URL} /> }}
                  />
                }
              />
            </ul>
            <p>
              <Trans
                i18nKey="v1.sources.weaver"
                ns="about"
                components={{ weaverLink: <ExternalLink href={WEAVER_URL} /> }}
              />
            </p>
          </Section>

          <Section id="ahead">
            <p>{t("v1.ahead.body")}</p>
            <ul className="td-about__rows">
              <Row
                title={t("v1.ahead.conformance.title")}
                description={t("v1.ahead.conformance.description")}
              />
              <Row
                title={t("v1.ahead.thirdParty.title")}
                description={t("v1.ahead.thirdParty.description")}
              />
              <Row
                title={t("v1.ahead.registry.title")}
                description={t("v1.ahead.registry.description")}
              />
            </ul>
            <p>
              <Trans
                i18nKey="v1.ahead.post"
                ns="about"
                components={{ postLink: <ExternalLink href={POST_URL} /> }}
              />
            </p>
          </Section>

          <Section id="involved">
            <p>{t("v1.involved.body")}</p>
            <ul className="td-about__rows">
              {INVOLVED_LINKS.map(({ id, href }) => (
                <Row
                  key={id}
                  title={<ExternalLink href={href}>{t(`v1.involved.${id}.title`)}</ExternalLink>}
                  description={t(`v1.involved.${id}.description`)}
                />
              ))}
            </ul>
          </Section>

          {isV1PreviewAvailable() && <V1PreviewToggle />}
        </div>
      </div>
    </div>
  );
}

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const { t } = useTranslation("about");
  const headingId = `${id}-heading`;
  return (
    <section id={id} className="td-about__section" aria-labelledby={headingId}>
      <h2 id={headingId} className="td-about__heading">
        {t(`v1.${id}.heading`)}
      </h2>
      {children}
    </section>
  );
}

function EcosystemCards() {
  const { t } = useTranslation("about");
  const { data: stats } = useEcosystemStats();
  const { data: python } = usePythonIndex();
  const { data: javascript } = useJavascriptIndex();

  // Loading and failed counts share number-free copy, so the cards keep their size.
  const packageSummary = (index: { packages: readonly unknown[] } | null) =>
    index
      ? t("v1.explore.packages", { count: index.packages.length })
      : t("v1.explore.packagesNoCount");

  return (
    <div className="td-about__cards">
      <EcosystemCard
        ecosystem="javaAgent"
        to="/java-agent"
        summary={
          stats
            ? t("v1.explore.javaAgent.summary", {
                versions: t("v1.explore.versions", { count: stats.javaAgent.version_count }),
                libraries: t("v1.explore.javaAgent.libraries", {
                  count: stats.javaAgent.library_count,
                }),
              })
            : t("v1.explore.javaAgent.summaryNoCounts")
        }
      />
      <EcosystemCard
        ecosystem="collector"
        to="/collector"
        summary={
          stats
            ? t("v1.explore.collector.summary", {
                versions: t("v1.explore.versions", { count: stats.collector.version_count }),
                components: t("v1.explore.collector.components", {
                  count: stats.collector.component_count,
                }),
              })
            : t("v1.explore.collector.summaryNoCounts")
        }
      />
      <EcosystemCard
        ecosystem="python"
        to="/python/instrumentation"
        summary={packageSummary(python)}
      />
      <EcosystemCard
        ecosystem="javascript"
        to="/javascript/instrumentation"
        summary={packageSummary(javascript)}
      />
      <EcosystemCard
        ecosystem="semanticConventions"
        to="/semantic-conventions"
        summary={t("v1.explore.semanticConventions.summary")}
      />
    </div>
  );
}

function EcosystemCard({
  ecosystem,
  to,
  summary,
}: {
  ecosystem: "javaAgent" | "collector" | "python" | "javascript" | "semanticConventions";
  to: string;
  summary: string;
}) {
  const { t } = useTranslation("about");
  return (
    <Link className="td-about__card" to={to}>
      <h3 className="td-about__card-title">{t(`v1.explore.${ecosystem}.title`)}</h3>
      <p className="td-about__card-description">{t(`v1.explore.${ecosystem}.description`)}</p>
      <p className="td-about__card-summary">{summary}</p>
    </Link>
  );
}

function Row({ title, description }: { title: ReactNode; description: ReactNode }) {
  return (
    <li className="td-about__row">
      <span className="td-about__row-title">{title}</span>
      <span className="td-about__row-description">{description}</span>
    </li>
  );
}

function ExternalLink({ href, children }: { href: string; children?: ReactNode }) {
  return (
    <a className="td-about__link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** Deliberately low-key: the counterpart of the toggle on the legacy About page. */
function V1PreviewToggle() {
  const { t } = useTranslation("about");
  const enabled = isV1PreviewEnabled();
  return (
    <div>
      <button
        type="button"
        className="td-about__preview-toggle"
        aria-pressed={enabled}
        onClick={() => setV1Preview(!enabled)}
      >
        {t("v1Preview")}
      </button>
    </div>
  );
}
