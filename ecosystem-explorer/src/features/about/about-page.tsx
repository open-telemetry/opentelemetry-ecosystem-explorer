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
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation, Trans } from "react-i18next";
import { BookOpen, Bug, MessageSquare } from "lucide-react";
import { GitHubIcon } from "@/components/icons/github-icon";
import { BackButton } from "@/components/ui/back-button";
import { PageContainer } from "@/components/layout/page-container";
import { Seo } from "@/components/seo/seo";
import type { DataState } from "@/hooks/data-state";
import { useEcosystemStats } from "@/hooks/use-ecosystem-stats";
import { useJavascriptIndex } from "@/hooks/use-javascript-data";
import { usePythonIndex } from "@/hooks/use-python-data";
import { useRubyIndex } from "@/hooks/use-ruby-data";
import { isV1PreviewAvailable, isV1PreviewEnabled, setV1Preview } from "@/lib/v1-preview";

const REPO_URL = "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer";

export function AboutPage({ showJavascript = false }: { showJavascript?: boolean }) {
  const { t } = useTranslation("about");
  const { data: ecosystemStats, error: ecosystemStatsError } = useEcosystemStats();
  const pythonIndex = usePythonIndex();
  const rubyIndex = useRubyIndex();
  return (
    <PageContainer>
      <Seo />
      <div className="space-y-6">
        <BackButton />
        <div className="mx-auto max-w-4xl space-y-10 py-12">
          <div className="space-y-3">
            <h1 className="text-foreground text-3xl font-bold">{t("intro.heading")}</h1>
            <p className="text-muted-foreground text-base leading-relaxed">
              <Trans
                i18nKey="intro.description"
                ns="about"
                components={{
                  otelLink: (
                    <a
                      href="https://opentelemetry.io"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline underline-offset-2"
                    />
                  ),
                }}
              />
            </p>
          </div>

          <section className="space-y-4">
            <h2 className="text-foreground text-xl font-semibold">{t("goals.heading")}</h2>
            <div className="border-border/50 bg-card/50 text-muted-foreground space-y-3 rounded-lg border p-6 text-sm leading-relaxed">
              <p>{t("goals.body1")}</p>
              <p>{t("goals.body2")}</p>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-foreground text-xl font-semibold">{t("ecosystems.heading")}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {ecosystemStats ? (
                <>
                  <EcosystemCard title={t("ecosystems.javaAgent.title")}>
                    <ul className="space-y-1">
                      <li>
                        {t("ecosystems.javaAgent.versions", {
                          count: ecosystemStats.javaAgent.version_count,
                        })}
                      </li>
                      <li>
                        {t("ecosystems.javaAgent.libraries", {
                          count: ecosystemStats.javaAgent.library_count,
                        })}
                      </li>
                    </ul>
                  </EcosystemCard>
                  <EcosystemCard title={t("ecosystems.collector.title")}>
                    <ul className="space-y-1">
                      <li>
                        {t("ecosystems.collector.versions", {
                          count: ecosystemStats.collector.version_count,
                        })}
                      </li>
                      <li>
                        {t("ecosystems.collector.components", {
                          count: ecosystemStats.collector.component_count,
                        })}
                      </li>
                    </ul>
                  </EcosystemCard>
                </>
              ) : (
                <p className="text-muted-foreground text-sm sm:col-span-2" role="status">
                  {ecosystemStatsError ? t("ecosystems.error") : t("ecosystems.loading")}
                </p>
              )}
              <PackageCatalogCard ecosystem="python" index={pythonIndex} />
              <PackageCatalogCard
                ecosystem="ruby"
                index={rubyIndex}
                to="/ruby/components"
                countKey="ecosystems.ruby.count"
              />
              <EcosystemCard
                title={t("ecosystems.semanticConventions.title")}
                to="/semantic-conventions"
              >
                <p>{t("ecosystems.semanticConventions.description")}</p>
              </EcosystemCard>
              {showJavascript && <JavascriptCatalogCard />}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-foreground text-xl font-semibold">{t("getInvolved.heading")}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="border-border/50 bg-card/50 hover:bg-card flex items-start gap-4 rounded-lg border p-5 transition-colors"
              >
                <GitHubIcon
                  className="text-secondary mt-0.5 h-5 w-5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="text-foreground text-sm font-medium">
                    {t("getInvolved.sourceCode.title")}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {t("getInvolved.sourceCode.description")}
                  </p>
                </div>
              </a>

              <a
                href="https://opentelemetry.io/docs/"
                target="_blank"
                rel="noopener noreferrer"
                className="border-border/50 bg-card/50 hover:bg-card flex items-start gap-4 rounded-lg border p-5 transition-colors"
              >
                <BookOpen
                  className="text-secondary mt-0.5 h-5 w-5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="text-foreground text-sm font-medium">
                    {t("getInvolved.docs.title")}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {t("getInvolved.docs.description")}
                  </p>
                </div>
              </a>

              <a
                href={`${REPO_URL}/issues/new?labels=bug`}
                target="_blank"
                rel="noopener noreferrer"
                className="border-border/50 bg-card/50 hover:bg-card flex items-start gap-4 rounded-lg border p-5 transition-colors"
              >
                <Bug className="text-secondary mt-0.5 h-5 w-5 flex-shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="text-foreground text-sm font-medium">
                    {t("getInvolved.reportBug.title")}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {t("getInvolved.reportBug.description")}
                  </p>
                </div>
              </a>

              <a
                href={`${REPO_URL}/issues/new?labels=enhancement`}
                target="_blank"
                rel="noopener noreferrer"
                className="border-border/50 bg-card/50 hover:bg-card flex items-start gap-4 rounded-lg border p-5 transition-colors"
              >
                <MessageSquare
                  className="text-secondary mt-0.5 h-5 w-5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="text-foreground text-sm font-medium">
                    {t("getInvolved.requestFeature.title")}
                  </h3>
                  <p className="text-muted-foreground text-xs">
                    {t("getInvolved.requestFeature.description")}
                  </p>
                </div>
              </a>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-foreground text-xl font-semibold">{t("contributing.heading")}</h2>
            <div className="border-border/50 bg-card/50 text-muted-foreground space-y-3 rounded-lg border p-6 text-sm leading-relaxed">
              <p>
                <Trans
                  i18nKey="contributing.body1"
                  ns="about"
                  components={{
                    guideLink: (
                      <a
                        href={`${REPO_URL}/blob/main/CONTRIBUTING.md`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline underline-offset-2"
                      />
                    ),
                  }}
                />
              </p>
              <p>
                <Trans
                  i18nKey="contributing.body2"
                  ns="about"
                  components={{
                    slackLink: (
                      <a
                        href="https://cloud-native.slack.com/archives/C09N6DDGSPQ"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline underline-offset-2"
                      />
                    ),
                  }}
                />
              </p>
            </div>
          </section>
          {isV1PreviewAvailable() && <V1PreviewToggle />}
        </div>
      </div>
    </PageContainer>
  );
}

/*
 * Deliberately low-key: lets maintainers check the V1 redesign against production
 * data. Shown in both sub-apps (they share this page) so it also turns the preview off.
 */
function V1PreviewToggle() {
  const { t } = useTranslation("about");
  const enabled = isV1PreviewEnabled();
  return (
    <p className="text-muted-foreground text-xs">
      <button
        type="button"
        aria-pressed={enabled}
        onClick={() => setV1Preview(!enabled)}
        className="hover:text-foreground focus-visible:ring-primary cursor-pointer rounded-sm underline-offset-2 transition-colors hover:underline focus-visible:ring-2 focus-visible:outline-none"
      >
        {t("v1Preview")}
      </button>
    </p>
  );
}

function EcosystemCard({
  title,
  to,
  children,
}: {
  title: string;
  to?: string;
  children: ReactNode;
}) {
  return (
    <div className="border-border/50 bg-card/50 text-muted-foreground space-y-2 rounded-lg border p-6 text-sm">
      <h3 className="text-foreground font-medium">
        {to ? (
          <Link to={to} className="text-primary underline underline-offset-2">
            {title}
          </Link>
        ) : (
          title
        )}
      </h3>
      {children}
    </div>
  );
}

function PackageCatalogCard({
  ecosystem,
  index: { data, error },
  to = `/${ecosystem}/instrumentation`,
  countKey = "ecosystems.packages",
}: {
  ecosystem: "python" | "javascript" | "ruby";
  index: DataState<{ packages: readonly unknown[] }>;
  to?: string;
  countKey?: string;
}) {
  const { t } = useTranslation("about");
  const summary = data
    ? t(countKey, { count: data.packages.length })
    : t(error ? `ecosystems.${ecosystem}.error` : `ecosystems.${ecosystem}.loading`);

  return (
    <EcosystemCard title={t(`ecosystems.${ecosystem}.title`)} to={to}>
      <p aria-live="polite" aria-atomic="true">
        {summary}
      </p>
    </EcosystemCard>
  );
}

function JavascriptCatalogCard() {
  const index = useJavascriptIndex();
  return <PackageCatalogCard ecosystem="javascript" index={index} />;
}
