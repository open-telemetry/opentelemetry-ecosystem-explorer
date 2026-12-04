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
import type { AggregatedConfig } from "./configurations-aggregate";
import { classifyScope, toValuePath } from "./declarative-name";

/**
 * Agent-wide toggle that previews 3.0 behavior. No instrumentation module
 * references it (the inventory lists it under global_configuration_refs), so
 * it never reaches the builder through the per-module configurations and has
 * to be added by hand. It goes away in 3.0, where the behavior is the default.
 */
export const V3_PREVIEW_DECLARATIVE_NAME = "java.common.v3_preview";

/**
 * True for 2.27.0 (where the flag was introduced) through the last 2.x release;
 * the toggle has no meaning from 3.0 on.
 */
export function supportsV3Preview(javaAgentVersion: string): boolean {
  const [major, minor] = javaAgentVersion.replace(/^v/, "").split(".").map(Number);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return false;
  return major === 2 && minor >= 27;
}

export function v3PreviewConfig(description: string): AggregatedConfig {
  return {
    entry: {
      name: "otel.instrumentation.common.v3-preview",
      declarative_name: V3_PREVIEW_DECLARATIVE_NAME,
      description,
      type: "boolean",
      default: false,
    },
    scope: classifyScope(V3_PREVIEW_DECLARATIVE_NAME),
    path: toValuePath(V3_PREVIEW_DECLARATIVE_NAME),
  };
}
