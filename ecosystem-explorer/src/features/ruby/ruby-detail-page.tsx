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
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { Seo } from "@/components/seo/seo";
import { BackButton } from "@/components/ui/back-button";
import { CopyButton } from "@/components/ui/copy-button";
import { Loader } from "@/components/ui/loader";
import { PageContainer } from "@/components/layout/page-container";
import { gemLinks, installCommand } from "@/lib/ruby-links";
import { deriveRubyGemMeta } from "@/lib/seo/derive";
import { TypeBadge } from "./components/type-badge";
import { useGemDetail } from "./hooks/use-gem-detail";
import { RUBY_LIST_PATH, releasePath } from "./utils/catalogue";

const SECTION = "border-border/60 bg-surface-card shadow-surface space-y-4 rounded-lg border p-6";
const SECTION_TITLE = "text-foreground text-xl font-semibold";

function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation("ruby");
  return (
    <PageContainer>
      <div className="space-y-6">
        <BackButton fallbackTo={RUBY_LIST_PATH} label={t("detail.back")} />
        {children}
      </div>
    </PageContainer>
  );
}

export function RubyDetailPage() {
  const { t } = useTranslation("ruby");
  const { name = "" } = useParams<{ name: string }>();
  const [searchParams] = useSearchParams();
  const requestedVersion = searchParams.get("version");
  const { detail } = useGemDetail(name, requestedVersion);

  if (detail.status === "loading") {
    return (
      <Shell>
        <Seo />
        <Loader label={t("detail.loading")} />
      </Shell>
    );
  }

  if (detail.status !== "ready") {
    const key = detail.status === "error" ? "error" : "notFound";
    return (
      <Shell>
        <Seo />
        <div role="alert" className="space-y-2 py-24 text-center">
          <h1 className="text-foreground text-2xl font-semibold">{t(`detail.${key}.title`)}</h1>
          <p className="text-muted-foreground">{t(`detail.${key}.description`, { name })}</p>
        </div>
      </Shell>
    );
  }

  const { entry, gem, version, invalidVersion } = detail;
  const description = gem.description ?? entry.description;
  const seo = deriveRubyGemMeta({ name: entry.name, description });
  const links = gemLinks(gem, version);
  const install = installCommand(entry.name, version, entry.version);

  return (
    <Shell>
      <Seo title={seo.title} description={seo.description} />

      {invalidVersion && (
        <div
          role="status"
          className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-700 dark:text-yellow-400"
        >
          {t("detail.invalidVersion", { version: requestedVersion, latest: entry.version })}
        </div>
      )}

      <header className="space-y-3">
        <h1 className="text-3xl font-bold break-words md:text-4xl">
          <span className="text-gradient-brand">{entry.name}</span>
        </h1>
        {description && <p className="text-muted-foreground text-base">{description}</p>}
        <TypeBadge type={entry.component_type} />
      </header>

      <section aria-labelledby="ruby-overview" className={SECTION}>
        <h2 id="ruby-overview" className={SECTION_TITLE}>
          {t("detail.overview.title")}
        </h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">{t("detail.overview.version")}</dt>
            <dd className="text-foreground font-medium">
              {version}
              {version === entry.version && ` (${t("detail.latest")})`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("detail.overview.requiresRuby")}</dt>
            <dd className="text-foreground font-medium">
              {gem.required_ruby_version ?? t("detail.overview.notSpecified")}
            </dd>
          </div>
        </dl>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {(["source", "docs", "rubygems"] as const).map(
            (key) =>
              links[key] && (
                <li key={key}>
                  <a
                    href={links[key]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
                  >
                    {t(`detail.links.${key}`)}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </li>
              )
          )}
        </ul>
      </section>

      <section aria-labelledby="ruby-install" className={SECTION}>
        <h2 id="ruby-install" className={SECTION_TITLE}>
          {t("detail.install.title")}
        </h2>
        <div className="flex items-center gap-2">
          <pre className="border-border/60 bg-background/80 min-w-0 flex-1 rounded-lg border px-4 py-2 text-sm break-words whitespace-pre-wrap">
            <code>{install}</code>
          </pre>
          <CopyButton text={install} label={t("detail.install.copy")} />
        </div>
      </section>

      <section aria-labelledby="ruby-releases" className={SECTION}>
        <h2 id="ruby-releases" className={SECTION_TITLE}>
          {t("detail.releases")}
        </h2>
        <ul className="space-y-2 text-sm">
          {entry.releases.map((release) => (
            <li key={release.version}>
              <Link
                to={releasePath(entry, release.version)}
                aria-current={release.version === version ? "true" : undefined}
                className={
                  release.version === version
                    ? "text-primary font-semibold"
                    : "text-foreground hover:underline"
                }
              >
                {release.version}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
