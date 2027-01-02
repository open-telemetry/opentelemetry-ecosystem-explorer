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
 * <InternalTelemetry> — the self-observability metrics a Collector component
 * emits about its own operation (`telemetry.metrics`), with a switch to compare
 * them across two releases. The metric cards and the comparison are the
 * shared Collector components; this wrapper supplies the V1 section chrome.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TelemetryComparisonSection } from "@/features/collector/components/telemetry-comparison/telemetry-comparison-section";
import { CollectorTelemetryTab } from "@/features/collector/components/collector-telemetry-tab";
import { Loader } from "@/components/ui/loader";
import type { CollectorAttribute, CollectorMetric, VersionInfo } from "@/types/collector";

export interface InternalTelemetryProps {
  /** Internal metric name -> definition (`component.telemetry.metrics`). */
  metrics: Record<string, CollectorMetric>;
  attributes?: Record<string, CollectorAttribute>;
  resourceAttributes?: Record<string, CollectorAttribute>;
  distribution: string;
  name: string;
  /** Every Collector release, newest first. Undefined until the index loads. */
  versions?: VersionInfo[];
  /** The release index failed to load, so the comparison can't offer versions. */
  versionsFailed?: boolean;
  /** The release being viewed; the comparison's "to" side. */
  currentVersion: string;
}

export function InternalTelemetry({
  metrics,
  attributes,
  resourceAttributes,
  distribution,
  name,
  versions,
  versionsFailed = false,
  currentVersion,
}: InternalTelemetryProps) {
  const { t } = useTranslation("collector");
  const [comparing, setComparing] = useState(false);
  if (Object.keys(metrics).length === 0) return null;

  return (
    <section
      id="internal-telemetry"
      className="td-detail-section"
      aria-labelledby="internal-telemetry-title"
    >
      <h2 id="internal-telemetry-title" className="td-detail-section__title">
        {t("detail.sections.internalTelemetry")}
      </h2>
      <p className="td-detail-section__lead">{t("detail.internalTelemetry.lead")}</p>
      <div
        className="td-density td-internal-telemetry__switch"
        role="group"
        aria-label={t("detail.internalTelemetry.viewLabel")}
      >
        <button
          type="button"
          aria-pressed={!comparing}
          className={`td-density__btn ${comparing ? "" : "td-density__btn--active"}`}
          onClick={() => setComparing(false)}
        >
          {t("detail.view.current")}
        </button>
        <button
          type="button"
          aria-pressed={comparing}
          className={`td-density__btn ${comparing ? "td-density__btn--active" : ""}`}
          onClick={() => setComparing(true)}
        >
          {t("detail.view.comparison")}
        </button>
      </div>
      {!comparing ? (
        <CollectorTelemetryTab
          metrics={metrics}
          attributes={attributes}
          resourceAttributes={resourceAttributes}
          defaultExpanded={false}
        />
      ) : versions ? (
        <TelemetryComparisonSection
          distribution={distribution}
          name={name}
          versions={versions}
          currentVersion={currentVersion}
        />
      ) : versionsFailed ? (
        <div role="alert">
          <p className="td-detail-section__subtitle">
            {t("detail.view.comparisonUnavailable.title")}
          </p>
          <p className="td-detail-section__lead">
            {t("detail.view.comparisonUnavailable.message")}
          </p>
        </div>
      ) : (
        <div className="td-internal-telemetry__loading">
          <Loader size="sm" label={t("telemetryComparison.loading")} />
        </div>
      )}
    </section>
  );
}
