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
 * <FeatureGates> — the feature gates a Collector component defines: each gate's
 * id (what users pass to `--feature-gates`), lifecycle stage, the releases it
 * was introduced and promoted or deprecated in, a description and a reference
 * link. Presentation-only; the data is the component's `feature_gates`.
 */

import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FeatureGate } from "@/types/collector";

export interface FeatureGatesProps {
  featureGates: FeatureGate[];
}

const KNOWN_STAGES = new Set([
  "stable",
  "beta",
  "alpha",
  "development",
  "deprecated",
  "unmaintained",
]);

function pillClass(stage: string): string {
  const key = stage.toLowerCase();
  return `td-pill td-pill--${KNOWN_STAGES.has(key) ? key : "neutral"}`;
}

export function FeatureGates({ featureGates }: FeatureGatesProps) {
  const { t } = useTranslation("collector");
  if (featureGates.length === 0) return null;

  return (
    <section id="feature-gates" className="td-detail-section" aria-labelledby="feature-gates-title">
      <h2 id="feature-gates-title" className="td-detail-section__title">
        {t("detail.sections.featureGates")}
      </h2>
      <p className="td-detail-section__lead">{t("detail.featureGates.lead")}</p>
      {/* Focusable so keyboard users can scroll the table sideways on narrow screens. */}
      <div
        className="td-table-wrap"
        role="group"
        aria-labelledby="feature-gates-title"
        tabIndex={0}
      >
        <table className="td-table td-feature-gates__table" aria-labelledby="feature-gates-title">
          <thead>
            <tr>
              <th scope="col">{t("detail.featureGates.columns.gate")}</th>
              <th scope="col">{t("detail.featureGates.columns.stage")}</th>
              <th scope="col">{t("detail.featureGates.columns.lifecycle")}</th>
              <th scope="col">{t("detail.featureGates.columns.description")}</th>
            </tr>
          </thead>
          <tbody>
            {featureGates.map((gate) => (
              <tr key={gate.id}>
                <td>
                  <code className="td-feature-gates__id">{gate.id}</code>
                </td>
                <td>
                  <span className={pillClass(gate.stage)}>
                    {t(`detail.stabilityLabels.${gate.stage.toLowerCase()}`, {
                      defaultValue: gate.stage,
                    })}
                  </span>
                </td>
                <td>
                  {gate.from_version || gate.to_version ? (
                    <ul className="td-feature-gates__versions" role="list">
                      {gate.from_version && (
                        <li>
                          {t("detail.featureGatesTab.introducedIn", { version: gate.from_version })}
                        </li>
                      )}
                      {gate.to_version && (
                        <li>
                          {t(
                            gate.stage === "deprecated"
                              ? "detail.featureGatesTab.deprecatedIn"
                              : "detail.featureGatesTab.stableIn",
                            { version: gate.to_version }
                          )}
                        </li>
                      )}
                    </ul>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {gate.description || "—"}
                  {/* The URL comes from registry data, so only plain web links are rendered. */}
                  {gate.reference_url && /^https?:\/\//i.test(gate.reference_url) && (
                    <a
                      className="td-feature-gates__link"
                      href={gate.reference_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("detail.featureGatesTab.reference")}
                      <ExternalLink
                        className="td-feature-gates__link-icon"
                        aria-hidden
                        focusable="false"
                      />
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
