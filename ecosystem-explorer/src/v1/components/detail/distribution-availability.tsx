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
 * <DistributionAvailability> — the Collector distributions a component is
 * packaged in, each with its description, `docker pull` command and a link to
 * its documentation. Presentation-only; the data comes from the component's
 * `status.distributions`.
 */

import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { dockerPullCommand, getDistributionInfo } from "@/v1/lib/collector-distributions";

export interface DistributionAvailabilityProps {
  /** Distributions the component ships in (e.g. ["core", "contrib"]). */
  distributions?: string[];
}

export function DistributionAvailability({ distributions }: DistributionAvailabilityProps) {
  const { t } = useTranslation("collector");
  const hasDistributions = Boolean(distributions && distributions.length > 0);

  return (
    <section id="distributions" className="td-detail-section" aria-labelledby="distros-title">
      <h2 id="distros-title" className="td-detail-section__title">
        {t("detail.sections.distributionAvailability")}
      </h2>
      {hasDistributions ? (
        <>
          <p className="td-detail-section__lead">{t("detail.distributions.packaged")}</p>
          {/* Explicit role: `list-style: none` drops list semantics in Safari/VoiceOver. */}
          <ul className="td-distros__list" role="list">
            {distributions?.map((distribution) => {
              const info = getDistributionInfo(distribution);
              const name = info.i18nKey
                ? t(`detail.distributions.${info.i18nKey}.name`)
                : distribution;
              const desc = info.i18nKey
                ? t(`detail.distributions.${info.i18nKey}.desc`)
                : t("detail.distributions.generic.desc");
              return (
                <li key={distribution} className="td-distros__item">
                  <h3 className="td-distros__name">{name}</h3>
                  <p className="td-distros__desc">{desc}</p>
                  {info.image && (
                    <pre className="td-distros__code">
                      <code>{dockerPullCommand(info.image)}</code>
                    </pre>
                  )}
                  <a
                    className="td-distros__link"
                    href={info.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("detail.links.viewDocumentation")}
                    <ExternalLink className="td-distros__link-icon" aria-hidden focusable="false" />
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="td-detail-section__lead">{t("detail.distributions.noInfo")}</p>
      )}
    </section>
  );
}
