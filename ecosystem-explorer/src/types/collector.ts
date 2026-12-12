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

export interface VersionsIndex {
  distributions?: Record<string, { latest: string }>;
  versions: VersionInfo[];
}

export interface VersionInfo {
  version: string;
  is_latest: boolean;
  /**
   * Content hash of the consolidated per-version list bundle, when available.
   * The list page fetches `bundles/{version}-{bundle_hash}.json` in one request
   * instead of fanning out per component. Optional so old cached indexes (and
   * missing bundles) degrade gracefully to the per-component fan-out.
   */
  bundle_hash?: string;
  /**
   * Distributions available in this release version (e.g. ["core", "contrib"]).
   */
  distributions?: string[];
}

export interface VersionManifest {
  components: Record<string, string>;
  version: string;
}

/**
 * Represents the stability level of a Collector component or one of its signals.
 */
export type Stability = "alpha" | "beta" | "stable" | "deprecated" | "unmaintained" | "development";

/**
 * Core metadata for an OpenTelemetry Collector component.
 */
export interface CollectorComponent {
  /** Unique identifier for the component (e.g., core-receiver-otlpreceiver). */
  id: string;
  /** The short name of the component (e.g., otlpreceiver). */
  name: string;
  /** The ecosystem this component belongs to (always 'collector'). */
  ecosystem: string;
  /** The functional type of the component. */
  type: "receiver" | "processor" | "exporter" | "extension" | "connector";
  /** The distribution where this component originates (e.g., core, contrib). */
  distribution: string;
  /** Human-readable name of the component. */
  display_name?: string | null;
  /** Brief description of the component's functionality. */
  description?: string | null;
  /** Link to the component's source code or documentation. */
  repository?: string;
  /** Repository-relative path for nested components. */
  source_path?: string;
  /** Explicit source URL, when supplied by the catalog. */
  source_url?: string;
  /** Full Go module identity for a component hosted outside core/contrib. */
  module?: string;
  /** Shipping distribution -> pinned module version (independent of the Collector version). */
  module_versions?: Record<string, string>;
  /** Pinned module version -> source URL. */
  source_urls?: Record<string, string>;
  /** False for manifest-only records whose upstream metadata has not been imported. */
  metadata_available?: boolean;
  /** Detailed status including codeowners and signal stability. */
  status?: ComponentStatus;
  /** Telemetry metrics emitted by this component. Keyed by metric name. */
  metrics?: { [key: string]: CollectorMetric };
  /** Attribute definitions referenced by metrics. Keyed by attribute name. */
  attributes?: { [key: string]: CollectorAttribute };
  /** Resource attributes associated with the component. Keyed by attribute name. */
  resource_attributes?: { [key: string]: CollectorAttribute };
  /** Feature gates controlling opt-in/opt-out behavior changes for this component. */
  feature_gates?: FeatureGate[];
  /** Content hash of the component's README, if one was found. Used to lazily fetch the markdown file. */
  markdown_hash?: string;
  /** Internal telemetry (self-observability metrics) emitted by this component about its own operation. */
  telemetry?: CollectorTelemetry;
}

/**
 * Internal self-observability telemetry emitted by a component about its own operation,
 * distinct from `CollectorComponent.metrics`, which describes signal data the component
 * produces about the monitored system.
 */
export interface CollectorTelemetry {
  /** Internal metrics, keyed by metric name. Shares the same shape as top-level `metrics`. */
  metrics?: { [key: string]: CollectorMetric };
}

/**
 * Detailed status information for a Collector component.
 */
export interface ComponentStatus {
  /** Functional types this component supports (e.g., as a receiver, processor). */
  class: string;
  /** Stability levels per telemetry signal (metrics, logs, traces). */
  stability: Partial<Record<Stability, string[]>>;
  distributions: string[];
  codeowners?: {
    active?: string[];
    emeritus?: string[];
  };
}

/**
 * A single metric emitted by a Collector component.
 * Modeled after the metadata.yaml schema used by the collector-contrib repo.
 */
export interface CollectorMetric {
  /** Description of what this metric measures. */
  description: string;
  /** Whether the metric is collected by default. */
  enabled: boolean;
  /** Metric unit as defined by https://ucum.org/ucum.html. */
  unit: string;
  /** Stability level of this specific metric. */
  stability?: Stability;
  /** Extended documentation beyond the description. */
  extended_documentation?: string;
  /** Whether this metric is optional (only initialized under certain conditions). */
  optional?: boolean;
  /** Metric name prefix applied at emission time (e.g. "otelcol."). */
  prefix?: string;
  /** Present when the metric is deprecated; carries the replacement guidance and version. */
  deprecated?: { note?: string; since?: string };
  /** Warnings shown to users under specific configuration conditions. */
  warnings?: CollectorMetricWarnings;
  /** Sum metric type descriptor. Present when the metric is a sum. */
  sum?: MetricValueDescriptor & { monotonic: boolean };
  /** Gauge metric type descriptor. Present when the metric is a gauge. */
  gauge?: MetricValueDescriptor;
  /** Histogram metric type descriptor. Present when the metric is a histogram. */
  histogram?: MetricValueDescriptor & { bucket_boundaries?: number[] };
  /** Attribute keys referencing the component-level attributes map. */
  attributes?: string[];
}

/**
 * Warnings shown to users under specific configuration conditions.
 * Modeled after the `warnings` block in the metadata.yaml schema used by the
 * collector-contrib repo (see `metrics.<metric.name>.warnings`).
 */
export interface CollectorMetricWarnings {
  /** Shown if the metric is enabled in user config (e.g. a deprecated default metric). */
  if_enabled?: string;
  /** Shown if `enabled` is not set explicitly in user config. */
  if_enabled_not_set?: string;
  /** Shown if the metric is configured by the user in any way (e.g. a deprecated optional metric). */
  if_configured?: string;
}

/**
 * Shared fields across sum, gauge, and histogram metric type descriptors.
 */
export interface MetricValueDescriptor {
  /** The numeric type of the metric's data points. */
  value_type: string;
  /** Aggregation temporality (e.g., "cumulative", "delta"), when applicable to this metric type. */
  aggregation_temporality?: string;
  /** Whether this metric is observed asynchronously. */
  async?: boolean;
}

/**
 * Attribute definition at the component level.
 * Metrics reference these by key name in their `attributes` array.
 */
export interface CollectorAttribute {
  /** Human-readable description of the attribute. */
  description: string;
  /** Data type of the attribute (e.g., "string", "int", "double", "bool"). */
  type: string;
  /** If set, the exported attribute name differs from the map key. */
  name_override?: string;
  /** Allowed values when the attribute is an enum. */
  enum?: string[];
}

/**
 * A feature gate exposed by a Collector component, controlling an opt-in/opt-out behavior change.
 * Modeled after the `feature_gates` entries in the metadata.yaml schema used by the collector-contrib repo.
 */
export interface FeatureGate {
  /** Unique, namespaced identifier for the feature gate (e.g., receiver.awsxray.DontEmitV1HttpConventions). */
  id: string;
  /** Lifecycle stage of the feature gate. */
  stage: Stability;
  /** Description of the behavior change controlled by this gate. */
  description?: string;
  /** Version when the feature gate was introduced. */
  from_version?: string;
  /** Version when the feature gate reached stable/deprecated status. */
  to_version?: string;
  /** URL with contextual information about the feature gate (e.g., a GitHub issue). */
  reference_url?: string;
}

export interface CollectorIndex {
  ecosystem: string;
  taxonomy: {
    distributions: string[];
    types: string[];
  };
  components: IndexComponent[];
}

export interface CollectorDeprecationsIndex {
  ecosystem: string;
  components: DeprecatedIndexComponent[];
}

export interface IndexComponent {
  metadata_available?: boolean;
  id: string;
  name: string;
  distribution: string;
  distributions?: string[];
  type: string;
  display_name?: string | null;
  description?: string | null;
  stability?: Stability | null;
  has_readme?: boolean;
  /** Telemetry signals supported across all stability levels (e.g. ["metrics", "traces"]). */
  signals?: string[];
}

/** Removed component entry pointing to its existing last-version record. */
export interface DeprecatedIndexComponent extends IndexComponent {
  component_hash: string;
  last_version: string;
  deprecated_in_version: string;
}

// Internal telemetry comparison types

export type TelemetryDiffStatus = "added" | "removed" | "changed" | "unchanged";

/** A single resolved attribute reference: the metric's attribute key plus its definition, if found. */
export interface ResolvedCollectorAttribute {
  key: string;
  definition?: CollectorAttribute;
}

export interface CollectorAttributeChange {
  key: string;
  before?: CollectorAttribute;
  after?: CollectorAttribute;
}

export interface CollectorAttributeChanges {
  added: ResolvedCollectorAttribute[];
  removed: ResolvedCollectorAttribute[];
  changed: CollectorAttributeChange[];
}

/**
 * Field-level changes within a metric's type-specific descriptor (sum/gauge/histogram),
 * populated only when the metric's instrument type (see `metricType`) is unchanged but one
 * or more of its descriptor fields differ.
 */
export interface CollectorMetricDescriptorChanges {
  value_type?: { before?: string; after?: string };
  /** Sum descriptors only. */
  monotonic?: { before?: boolean; after?: boolean };
  aggregation_temporality?: { before?: string; after?: string };
  async?: { before?: boolean; after?: boolean };
  /** Histogram descriptors only. */
  bucket_boundaries?: { before?: number[]; after?: number[] };
}

export interface CollectorMetricChanges {
  description?: { before: string; after: string };
  unit?: { before: string; after: string };
  enabled?: { before: boolean; after: boolean };
  stability?: { before?: Stability; after?: Stability };
  /** Set only when the metric's instrument type itself changed (e.g. sum -> gauge). */
  metricType?: { before: string | null; after: string | null };
  /** Set only when the instrument type is unchanged but descriptor fields differ. */
  descriptor?: CollectorMetricDescriptorChanges;
  extendedDocumentation?: { before?: string; after?: string };
  optional?: { before?: boolean; after?: boolean };
  prefix?: { before?: string; after?: string };
  deprecated?: {
    before?: { note?: string; since?: string };
    after?: { note?: string; since?: string };
  };
  warnings?: {
    before?: CollectorMetricWarnings;
    after?: CollectorMetricWarnings;
  };
  attributes: CollectorAttributeChanges;
}

export interface CollectorMetricDiff {
  status: TelemetryDiffStatus;
  /** CollectorMetric has no embedded name (it's keyed by name in the metrics map), so the diff entry carries it explicitly. */
  name: string;
  metric: CollectorMetric;
  changes?: CollectorMetricChanges;
}

export interface CollectorTelemetryDiffResult {
  metrics: CollectorMetricDiff[];
}
