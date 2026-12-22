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
import type { VersionsIndex } from "@/types/collector";

export const LAMBDA_DISTRIBUTION = "lambda";

export interface LambdaLayerRelease {
  /** Newest layer built from `collectorVersion`. */
  layerVersion: string;
  collectorVersion: string;
  /** Built from an unreleased opentelemetry-lambda commit. */
  isSnapshot: boolean;
}

/**
 * Resolves the Lambda layer built from a Collector release, defaulting to the newest release that
 * has one. The layer is versioned independently of the Collector, so its version cannot be derived.
 */
export function resolveLambdaLayer(
  versions: VersionsIndex | null | undefined,
  version?: string
): LambdaLayerRelease | null {
  const collectorVersion = version || versions?.distributions?.[LAMBDA_DISTRIBUTION]?.latest;
  const layerVersion = versions?.versions.find((v) => v.version === collectorVersion)
    ?.distribution_releases?.[LAMBDA_DISTRIBUTION]?.[0];
  if (!collectorVersion || !layerVersion) return null;
  return { layerVersion, collectorVersion, isSnapshot: layerVersion.includes("-") };
}
