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

import type { RubyGem, RubyIndex } from "@/types/ruby";

export const SDK = "opentelemetry-sdk";
export const RACK = "opentelemetry-instrumentation-rack";
export const OTLP = "opentelemetry-exporter-otlp";

export const rubyIndex: RubyIndex = {
  ecosystem: "ruby",
  packages: [
    {
      name: SDK,
      description: "A stats collection and distributed tracing framework",
      component_type: "sdk",
      version: "1.14.0",
      releases: [
        { version: "1.14.0", hash: "aaaaaaaaaaaa" },
        { version: "1.13.0", hash: "bbbbbbbbbbbb" },
      ],
    },
    {
      name: RACK,
      description: "Rack instrumentation for the OpenTelemetry framework",
      component_type: "instrumentation",
      version: "0.30.0",
      releases: [{ version: "0.30.0", hash: "cccccccccccc" }],
    },
    {
      name: OTLP,
      description: null,
      component_type: "exporter",
      version: "0.34.0",
      releases: [{ version: "0.34.0", hash: "dddddddddddd" }],
    },
  ],
};

export const gemsByName: Record<string, RubyGem> = {
  [SDK]: {
    name: SDK,
    description: "A stats collection and distributed tracing framework",
    component_type: "sdk",
    repository: "open-telemetry/opentelemetry-ruby",
    source_path: "sdk",
    required_ruby_version: ">= 3.3",
  },
  // Only the required fields.
  [OTLP]: { name: OTLP },
};
