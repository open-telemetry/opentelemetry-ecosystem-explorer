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

// Add/remove your Feature Flags to the FEATURE_FLAGS array.
// There is no need to edit anything else in this file.
// oxlint-disable-next-line @typescript-eslint/no-unused-vars
const FEATURE_FLAGS = [
  // V1 Redesign - Still in development - https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/84
  "V1_REDESIGN",

  // Dev-only component showcase at /_dev/components. Off in production; the
  // screenshot CI builds enable it so the visual-regression and a11y baseline
  // can cover the design-system primitives in isolation.
  "DEV_SHOWCASE",

  // JavaScript instrumentation catalogue in V1 - Off until the detail page is also ready - https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1487
  "JAVASCRIPT_INSTRUMENTATION",
] as const;

const FEATURE_FLAG_PREFIX = "VITE_FEATURE_FLAG_";

function flagNameWithPrefix(flagName: string): string {
  return flagName.startsWith(FEATURE_FLAG_PREFIX) ? flagName : `${FEATURE_FLAG_PREFIX}${flagName}`;
}

function normalizedFlagValue(value: string): boolean {
  return ["true", "1", "yes"].includes((value ?? "").toLowerCase());
}

export function isEnabled(flagName: (typeof FEATURE_FLAGS)[number]): boolean {
  const name = flagNameWithPrefix(flagName);

  return normalizedFlagValue(import.meta.env[name]);
}
