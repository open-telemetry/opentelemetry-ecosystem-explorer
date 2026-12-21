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
 * Static facts about the Collector distributions a component can ship in: the
 * Docker image to pull and where the distribution is documented. Display names
 * and descriptions are translated under `collector:detail.distributions.<key>`.
 */

const RELEASES_BASE =
  "https://github.com/open-telemetry/opentelemetry-collector-releases/tree/main/distributions";

export const GENERIC_DISTRIBUTION_DOCS_URL =
  "https://opentelemetry.io/docs/collector/installation/";

export interface DistributionInfo {
  /** i18n key under `collector:detail.distributions`, or null for an unrecognised distribution. */
  i18nKey: string | null;
  /** Docker image (no tag), or null when no official image is known. */
  image: string | null;
  url: string;
}

export function getDistributionInfo(distribution: string): DistributionInfo {
  const lower = distribution.toLowerCase();
  if (lower.includes("contrib")) {
    return {
      i18nKey: "contrib",
      image: "otel/opentelemetry-collector-contrib",
      url: "https://github.com/open-telemetry/opentelemetry-collector-contrib",
    };
  }
  if (lower.includes("core")) {
    return {
      i18nKey: "core",
      image: "otel/opentelemetry-collector",
      url: "https://github.com/open-telemetry/opentelemetry-collector",
    };
  }
  if (lower === "k8s") {
    return {
      i18nKey: "k8s",
      image: "otel/opentelemetry-collector-k8s",
      url: `${RELEASES_BASE}/otelcol-k8s`,
    };
  }
  if (lower === "otlp") {
    return {
      i18nKey: "otlp",
      image: "otel/opentelemetry-collector-otlp",
      url: `${RELEASES_BASE}/otelcol-otlp`,
    };
  }
  if (lower === "prometheus") {
    return {
      i18nKey: "prometheus",
      image: "otel/opentelemetry-collector-prometheus",
      url: `${RELEASES_BASE}/otelcol-prometheus`,
    };
  }
  if (lower === "ebpf-profiler") {
    return {
      i18nKey: "ebpf-profiler",
      image: "otel/opentelemetry-collector-ebpf-profiler",
      url: `${RELEASES_BASE}/otelcol-ebpf-profiler`,
    };
  }
  return { i18nKey: null, image: null, url: GENERIC_DISTRIBUTION_DOCS_URL };
}

export function dockerPullCommand(image: string): string {
  return `docker pull ${image}:latest`;
}
