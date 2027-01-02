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

import { useTranslation } from "react-i18next";
import { getMetricType } from "@/features/collector/utils/metric-type";
import { stabilityPillClass } from "@/v1/lib/stability-pill";
import type { CollectorMetric } from "@/types/collector";

export interface EmittedTelemetryProps {
  /** Metric name -> definition, straight from the registry. */
  metrics: Record<string, CollectorMetric>;
}

export function EmittedTelemetry({ metrics }: EmittedTelemetryProps) {
  const { t } = useTranslation("collector");
  const entries = Object.entries(metrics).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return null;

  return (
    <section id="telemetry" className="td-detail-section" aria-labelledby="emitted-telemetry-title">
      <h2 id="emitted-telemetry-title" className="td-detail-section__title">
        {t("detail.sections.emittedTelemetry")}
      </h2>
      <p className="td-detail-section__lead">{t("detail.emittedTelemetry.lead")}</p>
      {/* Focusable so keyboard users can scroll the table sideways on narrow screens. */}
      <div
        className="td-table-wrap"
        role="group"
        aria-labelledby="emitted-telemetry-title"
        tabIndex={0}
      >
        <table className="td-table td-telemetry__table" aria-labelledby="emitted-telemetry-title">
          <thead>
            <tr>
              <th scope="col">{t("detail.emittedTelemetry.columns.metric")}</th>
              <th scope="col">{t("detail.emittedTelemetry.columns.type")}</th>
              <th scope="col">{t("detail.emittedTelemetry.columns.unit")}</th>
              <th scope="col">{t("detail.emittedTelemetry.columns.stability")}</th>
              <th scope="col">{t("detail.emittedTelemetry.columns.default")}</th>
              <th scope="col">{t("detail.emittedTelemetry.columns.description")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(([name, metric]) => {
              const type = getMetricType(metric);
              return (
                <tr key={name}>
                  <td>
                    <code className="td-telemetry__name">{name}</code>
                  </td>
                  <td>{type ? t(`detail.telemetryTab.metricType.${type}`) : "—"}</td>
                  <td>
                    <code>{metric.unit || "1"}</code>
                  </td>
                  <td>
                    {metric.stability ? (
                      <span className={stabilityPillClass(metric.stability)}>
                        {t(`detail.stabilityLabels.${metric.stability.toLowerCase()}`, {
                          defaultValue: metric.stability,
                        })}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    {metric.enabled
                      ? t("detail.telemetryTab.enabled")
                      : t("detail.telemetryTab.disabled")}
                  </td>
                  <td>{metric.description || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
