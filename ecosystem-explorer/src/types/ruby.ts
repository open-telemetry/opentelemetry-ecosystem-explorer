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
 * Shapes written by explorer-db-builder's ruby pipeline
 * (ecosystem-automation/explorer-db-builder/src/explorer_db_builder/ruby_builder.py).
 */

import type { PackageRelease } from "@/lib/api/package-index-data";

export type RubyComponentType =
  | "instrumentation"
  | "exporter"
  | "propagator"
  | "resource-detector"
  | "sampler"
  | "processor"
  | "api"
  | "sdk"
  | "utility";

/** One entry in `index.json`. Metadata comes from the gem's latest release. */
export interface RubyIndexGem {
  name: string;
  description: string | null;
  component_type: RubyComponentType;
  /** Latest version, the same as `releases[0].version`. */
  version: string;
  /** Recorded releases, newest first. */
  releases: PackageRelease[];
}

export interface RubyIndex {
  ecosystem: "ruby";
  packages: RubyIndexGem[];
}

/** A package file. It carries no version, so releases with the same metadata share one. */
export interface RubyGem {
  name: string;
  description?: string;
  component_type?: RubyComponentType;
  /** Upstream repository, e.g. "open-telemetry/opentelemetry-ruby-contrib". */
  repository?: string;
  /** Path of the gem inside the repository. */
  source_path?: string;
  /** Gem requirement string, e.g. ">= 3.3". */
  required_ruby_version?: string;
}
