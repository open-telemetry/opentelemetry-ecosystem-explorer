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
 * Shapes written by explorer-db-builder's javascript pipeline
 * (ecosystem-automation/explorer-db-builder/src/explorer_db_builder/javascript_builder.py).
 *
 * JS packages version independently, so there is no ecosystem-wide version index.
 * `index.json` lists every package with its releases, and each release points at a
 * content-addressed package file. Package files carry no version, so releases that
 * only bumped it share one file.
 */

/** One release of a package and the package file it uses. */
export interface JavascriptRelease {
  version: string;
  hash: string;
}

/** A related package or module, with a note explaining the relationship. */
export interface JavascriptRelatedPackage {
  npm_package: string;
  import_path?: string;
  source_url?: string;
  reference_url?: string;
  note: string;
}

/** Counts of declared vs emitted attributes for one requirement level. */
export interface JavascriptConformanceBucket {
  declared: number;
  emitted: number;
}

/** High-level counts from a pinned semantic-conventions conformance target. */
export interface JavascriptConformanceSummary {
  findings: number;
  required?: JavascriptConformanceBucket;
  recommended?: JavascriptConformanceBucket;
  conditionally_required_conditional?: JavascriptConformanceBucket;
  recommended_conditional?: JavascriptConformanceBucket;
  opt_in?: JavascriptConformanceBucket;
}

/** Compact pointer in `index.json` to an unversioned scenario-level conformance file. */
export interface JavascriptConformanceRef {
  hash: string;
  registry_ref: string;
  scenario_classes: string[];
  summary: JavascriptConformanceSummary;
}

/** Provenance metadata copied from `ecosystem-registry/conformance/source.yaml`. */
export interface JavascriptConformanceSource {
  repository: string;
  revision: string;
  report_path: string;
  digest: string;
  schema_version: number;
}

/** Semantic-conventions registry revision evaluated by the conformance runner. */
export interface JavascriptConformanceRegistry {
  repository: string;
  ref: string;
  dir?: string;
}

/** Emitted and missing attribute coverage for one signal in the conformance report. */
export interface JavascriptConformanceSignal {
  name: string;
  type: string;
  coverage: Record<string, JavascriptConformanceBucket>;
  emitted: string[];
  missing: string[];
}

/** One diagnostic finding emitted by Weaver live-check during conformance evaluation. */
export interface JavascriptConformanceFinding {
  id: string;
  signal_type?: string;
  signal_name?: string;
  message: string;
  context?: Record<string, unknown>;
}

/** Scenario-level conformance target metadata and evaluation results. */
export interface JavascriptConformanceTarget {
  id: string;
  path: string;
  domain: string;
  language: string;
  instrumented_library: string | null;
  runner: string | null;
  scenario_classes: string[];
  summary: JavascriptConformanceSummary;
  signals: JavascriptConformanceSignal[];
  findings: JavascriptConformanceFinding[];
}

/**
 * Package-level unversioned conformance payload stored at
 * `conformance/{name}/{name}-{hash}.json`.
 *
 * `package_version` remains `null` until upstream conformance reports publish
 * exact tested package versions per target.
 */
export interface JavascriptPackageConformance {
  name: string;
  npm_package: string;
  package_version: string | null;
  source: JavascriptConformanceSource;
  registry: JavascriptConformanceRegistry;
  target: JavascriptConformanceTarget;
}

/** One entry in `index.json`. Metadata comes from the package's latest release. */
export interface JavascriptIndexPackage {
  name: string;
  /** Always written; null when the latest release has none. */
  npm_package: string | null;
  description: string | null;
  in_auto_instrumentations_node: boolean;
  /** Sorted, unique module names from the latest release, when it bundles instrumentations. */
  module_names?: string[];
  /** Current package relationships, without changing historical release metadata. */
  related?: JavascriptRelatedPackage[];
  /** Pinned scenario-level conformance pointer, without changing historical release hashes. */
  conformance?: JavascriptConformanceRef;
  /** Latest version, the same as `releases[0].version`. */
  version: string;
  /** Every release, newest first. */
  releases: JavascriptRelease[];
  /** Platform from the latest registry release, when present. */
  platform?: "browser";
}

export interface JavascriptIndex {
  ecosystem: "javascript";
  packages: JavascriptIndexPackage[];
}

/** Library versions the package README says it supports. */
export interface JavascriptSupportedVersion {
  package: string;
  version_range: string;
  source: string;
}

/** Library versions the package is tested against, from its `.tav.yml`. */
export interface JavascriptTestedVersion {
  package: string;
  range: string;
  source: string;
  mode?: string;
  exclude?: string;
}

/** A module inside a package that bundles several instrumentations (browser-instrumentation). */
export interface JavascriptModule {
  name: string;
  import_path: string;
  source_path: string;
  scope_name?: string;
}

/**
 * A package file, `packages/{name}/{name}-{hash}.json`. Every field except `name` is
 * optional: the builder only writes the fields a release has, and js-contrib and
 * browser packages carry different ones.
 */
export interface JavascriptPackage {
  name: string;
  npm_package?: string;
  description?: string;
  /** Upstream repository, e.g. "open-telemetry/opentelemetry-js-contrib". */
  repository?: string;
  /** Present when the package keywords include "web". */
  platform?: "browser";
  source_path?: string;
  node_engine?: string;
  in_auto_instrumentations_node?: boolean;
  supported_versions?: JavascriptSupportedVersion[];
  tested_versions?: JavascriptTestedVersion[];
  modules?: JavascriptModule[];
}
