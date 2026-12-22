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

import fs from "fs/promises";
import { matchesReportMetadata } from "../src/lib/api/javascript-conformance.ts";
import path from "path";
import { fileURLToPath } from "url";
import {
  activeStaticRouteMeta,
  pythonInstrumentationDetailPath,
  javascriptDetailPath,
  rubyGemDetailPath,
} from "../src/lib/seo/derive.ts";
import { gemLinks, installCommand } from "../src/lib/ruby-links.ts";
import {
  assertValidHistory,
  revisionKey,
} from "../src/features/semantic-conventions/history/accepted-history.ts";

const isTruthyEnv = (value) => ["true", "1", "yes"].includes((value ?? "").toLowerCase());
const JAVASCRIPT_ENABLED = isTruthyEnv(process.env.VITE_FEATURE_FLAG_V1_REDESIGN);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");
const publicDir = path.join(rootDir, "public");
const distDir = path.join(rootDir, "dist");
const agentDir = path.join(distDir, "agent");
const collectorAgentDir = path.join(agentDir, "collector");
const javaagentAgentDir = path.join(agentDir, "javaagent");

// UTF-16 code-unit order, identical to a bare `sort()` on strings, so generated output is
// unchanged. Unlike localeCompare, it does not depend on the build machine's locale.
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The section that points at the facet and reverse-lookup artifacts. Kept out of
 * the tables themselves: adding a description column to these indexes would grow
 * them by ~40%, which is the cost the facet file exists to avoid.
 */
function facetPointerSection(ecosystem) {
  return (
    `\n## Filtering and Reverse Lookup\n\n` +
    `Answering "which components handle X?" or "what emits metric Y?" does not require this index:\n\n` +
    `- [/data/${ecosystem}/facets.jsonl](/data/${ecosystem}/facets.jsonl) — one JSON object per line ` +
    `(id, signals, description, page), for filtering the whole set in a single fetch. Each row's JSON ` +
    `is \`${latestJsonUrl(ecosystem, ecosystem === "collector" ? "components" : "instrumentations", "{id}")}\`.\n` +
    `- [/data/${ecosystem}/by-metric.json](/data/${ecosystem}/by-metric.json) — metric name to the ` +
    `component ids that reference it.\n` +
    `- [/data/${ecosystem}/by-attribute.json](/data/${ecosystem}/by-attribute.json) — attribute name ` +
    `to the component ids that reference it.\n`
  );
}

/**
 * Builds the Collector components index markdown.
 */
async function buildCollectorIndex(components, publicPath) {
  const versionsRaw = await fs.readFile(
    path.join(publicPath, "data/collector/versions-index.json"),
    "utf-8"
  );
  const { versions } = JSON.parse(versionsRaw);
  const latestVersion = versions.find((v) => v.is_latest)?.version;

  let componentHashes = {};
  if (latestVersion) {
    const manifestRaw = await fs.readFile(
      path.join(publicPath, `data/collector/versions/${latestVersion}-index.json`),
      "utf-8"
    );
    const manifest = JSON.parse(manifestRaw);
    componentHashes = manifest.components || {};
  }

  let md = `> For the complete documentation index, see [llms.txt](/llms.txt)\n\n# Collector Components\n\n<!-- llms-txt-link: /llms.txt -->\n\nThis is an index of all OpenTelemetry Collector components.\nFor full configuration details, please refer to the raw JSON data.\n\n**JSON Schema**: [collector-component.schema.json](/schemas/collector-component.schema.json)\n\nThe JSON Data URLs below are content-addressed and change whenever a component changes. Every component also answers at the stable alias \`/data/collector/components/{id}/latest.json\`, which always serves the current release.\n\n## Components\n\n| Display Name | ID | Stability | Signals | JSON Data URL |\n| --- | --- | --- | --- | --- |\n`;

  for (const comp of components) {
    const displayName = comp.display_name || comp.name || "Unknown";
    const hash = componentHashes[comp.id];

    if (!hash) {
      console.warn(`[WARN] Missing hash for collector component: ${comp.id}`);
    }

    const jsonUrl = hash
      ? `/data/collector/components/${comp.id}/${comp.id}-${hash}.json`
      : `/data/collector/components/${comp.id}.json`; // Fallback (likely broken if files are only hashed)

    // index.json's `signals` is the union of `status.stability`'s signal lists —
    // the same set `collectorSignals` derives for the facet rows (verified equal
    // for every component in the 0.160.0 release). Sorted here for a stable diff.
    md += `| ${displayName} | \`${comp.id}\` | \`${comp.stability}\` | ${escapeCell(
      [...(comp.signals ?? [])].sort(byCodeUnit).join(", ")
    )} | [${jsonUrl}](${jsonUrl}) |\n`;
  }

  md += facetPointerSection("collector");
  md += `\n## Navigating Versions\n\nTo explore specific versions, refer to the [Versions Index](/agent/collector/versions.md).\n`;
  return md;
}

/**
 * Builds the Collector versions index markdown.
 */
function buildCollectorVersions(versions) {
  let md = `# Collector Versions\n\n<!-- llms-txt-link: /llms.txt -->\n\nThis is an index of available OpenTelemetry Collector versions.\n\n| Version | Index URL | Is Latest |\n| --- | --- | --- |\n`;
  for (const v of versions) {
    md += `| ${v.version} | [/data/collector/versions/${v.version}-index.json](/data/collector/versions/${v.version}-index.json) | ${v.is_latest ? "Yes" : "No"} |\n`;
  }
  return md;
}

/**
 * Builds the Java Agent instrumentations index markdown.
 */
async function buildJavaAgentIndex(versions, publicPath, facets) {
  const latestVersion = versions.find((v) => v.is_latest)?.version;
  let md = `> For the complete documentation index, see [llms.txt](/llms.txt)\n\n# Java Agent Instrumentations\n\n<!-- llms-txt-link: /llms.txt -->\n\nThis is an index of all OpenTelemetry Java Agent instrumentations.\nFor full configuration details, please refer to the raw JSON data.\n\n**JSON Schema**: [javaagent-instrumentation.schema.json](/schemas/javaagent-instrumentation.schema.json)\n\nThe JSON Data URLs below are content-addressed and change whenever an instrumentation changes. Every instrumentation also answers at the stable alias \`/data/javaagent/instrumentations/{id}/latest.json\`, which always serves the current release.\n\n## Components\n\n| Display Name | ID | Signals | JSON Data URL |\n| --- | --- | --- | --- |\n`;

  if (latestVersion) {
    const manifestRaw = await fs.readFile(
      path.join(publicPath, `data/javaagent/versions/${latestVersion}-index.json`),
      "utf-8"
    );
    const manifest = JSON.parse(manifestRaw);

    const allInstrumentations = {
      ...manifest.instrumentations,
      ...manifest.custom_instrumentations,
    };

    // Display name and signals both come from the facet pass, which has already
    // read every instrumentation JSON for the reverse index.
    const byId = new Map((facets ?? []).map((facet) => [facet.id, facet]));

    for (const [id, hash] of Object.entries(allInstrumentations)) {
      const facet = byId.get(id);
      const displayName = facet?.display_name || id;
      const signals = escapeCell((facet?.signals ?? []).join(", "));

      md += `| ${displayName} | \`${id}\` | ${signals} | [/data/javaagent/instrumentations/${id}/${id}-${hash}.json](/data/javaagent/instrumentations/${id}/${id}-${hash}.json) |\n`;
    }
  }

  md += facetPointerSection("javaagent");
  md += `\n## Navigating Versions\n\nTo explore specific versions or see a changelog of components, refer to the [Versions Index](/agent/javaagent/versions.md).\n`;
  return md;
}

/**
 * Builds the Java Agent versions index markdown.
 */
function buildJavaAgentVersions(versions) {
  let md = `# Java Agent Versions\n\n<!-- llms-txt-link: /llms.txt -->\n\nThis is an index of available OpenTelemetry Java Agent versions.\n\n| Version | Index URL | Is Latest |\n| --- | --- | --- |\n`;
  for (const v of versions) {
    md += `| ${v.version} | [/data/javaagent/versions/${v.version}-index.json](/data/javaagent/versions/${v.version}-index.json) | ${v.is_latest ? "Yes" : "No"} |\n`;
  }
  return md;
}

/**
 * Builds the root llms.txt markdown.
 *
 * `collectorPages`, `javaPages`, `pythonPages` and `rubyPages` are `{ label, pageUrl }` lists for every
 * latest-version detail page. They are listed here (matching the sitemap URLs)
 * so the file provides full coverage of the site's documented pages; each page
 * URL also serves Markdown when its `.md` suffix is appended.
 */
function buildLlmsTxt(
  staticPages,
  collectorPages,
  javaPages,
  pythonPages = [],
  semconvPages = [],
  javascriptPages = [],
  rubyPages = []
) {
  const pageList = (pages) =>
    pages.map(({ label, pageUrl }) => `- [${label}](${pageUrl})`).join("\n");

  // Only builds with the JavaScript catalogue enabled have these pages.
  const javascriptSection = javascriptPages.length
    ? `
## JavaScript Instrumentations

Every package below has a Markdown page (append \`.md\` to the URL). Package data comes from \`/data/javascript/index.json\`, which lists each package's releases and the content-addressed file for each one (\`/data/javascript/packages/{name}/{name}-{hash}.json\`).

${pageList(javascriptPages)}
`
    : "";

  return `# OpenTelemetry Ecosystem Explorer

<!-- llms-full-txt-link: /llms-full.txt -->

> This site contains metadata about the OpenTelemetry ecosystem.

For agent consumption, we provide index files that point to our structured JSON datasets:

- [Collector Components](/agent/collector/index.md)
- [Collector Versions](/agent/collector/versions.md)
- [Java Agent Instrumentations](/agent/javaagent/index.md)
- [Java Agent Versions](/agent/javaagent/versions.md)
- [Semantic Convention History](/agent/semantic-conventions/index.md)

**For a single-file version of all documentation, see [llms-full.txt](/llms-full.txt).**

## Pages

Top-level pages (append \`.md\` to the URL for Markdown):

${pageList(staticPages)}

## Data Schemas

To help agents parse our JSON data, we provide the following JSON Schemas:

- [Collector Component Schema](/schemas/collector-component.schema.json)
- [Java Agent Instrumentation Schema](/schemas/javaagent-instrumentation.schema.json)
- [Semantic Convention History Schema](/schemas/semantic-conventions-history.schema.json)

## Navigation Patterns

Agents can fetch specific component data using the following URL patterns:

- **Collector Components**: \`/data/collector/components/{id}/latest.json\`
- **Java Agent Instrumentations**: \`/data/javaagent/instrumentations/{id}/latest.json\`
- **Python Instrumentation Packages**: look up the latest release hash in \`/data/python/index.json\`, then fetch \`/data/python/packages/{name}/{name}-{hash}.json\`
- **Ruby Gems**: look up the latest release hash in \`/data/ruby/index.json\`, then fetch \`/data/ruby/packages/{name}/{name}-{hash}.json\`

Collector and Java Agent \`latest.json\` aliases serve the current release. Python and Ruby package files are content-addressed; use the package's latest release hash from \`/data/python/index.json\` or \`/data/ruby/index.json\`. To pin a specific build, use its content-addressed JSON URL, which never changes once published:

- **Collector Components**: \`/data/collector/components/{id}/{id}-{hash}.json\`
- **Java Agent Instrumentations**: \`/data/javaagent/instrumentations/{id}/{id}-{hash}.json\`

The {hash} for the latest version can be obtained from the version index files:
- **Collector**: \`/data/collector/versions/{version}-index.json\`
- **Java Agent**: \`/data/javaagent/versions/{version}-index.json\`

Refer to \`/data/collector/versions-index.json\` or \`/data/javaagent/versions-index.json\` to find the latest {version} and its corresponding component-to-hash mapping.

## Reverse Lookup and Filtering

Questions of the form "which components emit this metric?" or "which use this attribute?" are answered by two generated maps per ecosystem, without downloading the corpus:

- **Collector**: \`/data/collector/by-metric.json\`, \`/data/collector/by-attribute.json\`
- **Java Agent**: \`/data/javaagent/by-metric.json\`, \`/data/javaagent/by-attribute.json\`

Both map a name to the component ids that reference it. Resolve those ids — to a display name, signals, description, and page — with the facet file, one JSON object per line:

- **Collector**: \`/data/collector/facets.jsonl\`
- **Java Agent**: \`/data/javaagent/facets.jsonl\`

A row carries no JSON URL, because every id resolves to one by the \`latest.json\` pattern above.

The facet file is also the cheapest way to filter the ecosystem by stability, signals, or type: one fetch instead of a section index plus a request per component.

## Version Comparison Guide

To find what changed in a component between versions, compare its hash in the two version index JSONs; different hashes mean the component changed.

## Semantic Convention History

Accepted, maintainer-reviewed milestones per domain, with source and revision coverage. Machine-readable: [/data/semantic-conventions/accepted-history.json](/data/semantic-conventions/accepted-history.json). Unreviewed candidates are never published.

${pageList(semconvPages)}

## Collector Components

Every component below has a Markdown page (append \`.md\` to the URL):

${pageList(collectorPages)}

## Java Agent Instrumentations

Every instrumentation below has a Markdown page (append \`.md\` to the URL):

${pageList(javaPages)}

## Python Instrumentation Packages

Every package below has a Markdown page (append \`.md\` to the URL):

${pageList(pythonPages)}

## Ruby Gems

Every gem below has a Markdown page (append \`.md\` to the URL):

${pageList(rubyPages)}
${javascriptSection}`;
}

const escapeCell = (value) =>
  String(value ?? "")
    // Escape backslashes first so a literal "\" becomes "\\" before we introduce
    // our own backslash escapes for pipes (otherwise the escaping is ambiguous).
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Renders a Java telemetry attribute list as `` `name` (TYPE) `` cells. Java
 * attributes carry their type inline, unlike the Collector's key references.
 */
const formatJavaAttributes = (attributes) =>
  (attributes ?? [])
    .map((attr) =>
      attr?.type
        ? `\`${escapeCell(attr.name)}\` (${escapeCell(attr.type)})`
        : `\`${escapeCell(attr?.name)}\``
    )
    .join(", ");

/**
 * Derives a Collector metric's type and value type from whichever of the
 * `sum` / `gauge` / `histogram` descriptor blocks is present.
 */
function collectorMetricType(metric) {
  if (metric?.sum) {
    return {
      type: metric.sum.monotonic ? "sum (monotonic)" : "sum",
      valueType: metric.sum.value_type,
    };
  }
  if (metric?.gauge) return { type: "gauge", valueType: metric.gauge.value_type };
  if (metric?.histogram) return { type: "histogram", valueType: metric.histogram.value_type };
  return { type: "unknown", valueType: "" };
}

/**
 * Renders a Collector metric map as a GFM table, or `[]` when the map is empty.
 *
 * Collector metric data arrives in two disjoint shapes: `component.metrics`
 * (what the component scrapes or emits) and `component.telemetry.metrics` (the
 * component's own internal metrics). Both use this per-metric shape.
 *
 * `metric.attributes` holds string keys into the component-level `attributes`
 * map rather than inline definitions, so types are resolved from `attributeDefs`.
 */
function collectorMetricsTable(heading, metrics, attributeDefs) {
  if (!metrics || typeof metrics !== "object" || !Object.keys(metrics).length) return [];
  const lines = [
    `## ${heading}`,
    "",
    "| Metric | Type | Value type | Unit | Stability | Enabled | Attributes | Description |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const [metricName, metric] of Object.entries(metrics)) {
    const { type, valueType } = collectorMetricType(metric);
    const attrs = (metric?.attributes ?? [])
      .map((key) => {
        const def = attributeDefs?.[key];
        return def?.type
          ? `\`${escapeCell(key)}\` (${escapeCell(def.type)})`
          : `\`${escapeCell(key)}\``;
      })
      .join(", ");
    // extended_documentation is multi-line prose on some metrics; escapeCell
    // flattens whitespace so it cannot break out of the table row.
    const description = [metric?.description, metric?.extended_documentation]
      .filter(Boolean)
      .join(" ");
    lines.push(
      `| \`${escapeCell(metricName)}\` | ${escapeCell(type)} | ${escapeCell(
        valueType
      )} | ${escapeCell(metric?.unit)} | ${escapeCell(metric?.stability)} | ${
        metric?.enabled ? "yes" : "no"
      } | ${attrs} | ${escapeCell(description)} |`
    );
  }
  lines.push("");
  return lines;
}

/**
 * Builds a per-component Markdown page for a Collector component. Gives agents
 * real, parseable content (name, stability, attributes) at a stable URL instead
 * of the client-rendered SPA shell.
 */
export function buildCollectorComponentPage(component, jsonUrl, latestJsonUrl) {
  const label = component.display_name || component.name || component.id;
  const pageUrl = `/collector/components/${component.distribution}/${component.name}`;
  const lines = [
    `# ${label}`,
    "",
    "<!-- llms-txt-link: /llms.txt -->",
    "",
    `> OpenTelemetry Collector ${component.type ?? "component"} · ${component.distribution} distribution`,
    "",
  ];
  if (component.description) {
    lines.push(component.description, "");
  }
  lines.push(
    `- **Component ID**: \`${component.id}\``,
    `- **Name**: \`${component.name}\``,
    `- **Type**: ${component.type ?? "unknown"}`,
    `- **Distribution**: ${component.distribution}`
  );
  if (component.repository) {
    lines.push(`- **Repository**: \`${component.repository}\``);
  }
  lines.push("");

  const stability = component.status?.stability;
  if (stability && Object.keys(stability).length) {
    lines.push("## Stability", "", "| Level | Signals |", "| --- | --- |");
    for (const [level, signals] of Object.entries(stability)) {
      lines.push(`| ${level} | ${escapeCell((signals || []).join(", "))} |`);
    }
    lines.push("");
  }

  lines.push(...collectorMetricsTable("Metrics", component.metrics, component.attributes));
  lines.push(
    ...collectorMetricsTable(
      "Internal telemetry",
      component.telemetry?.metrics,
      component.attributes
    )
  );

  const attributes = component.attributes;
  if (attributes && typeof attributes === "object" && Object.keys(attributes).length) {
    lines.push("## Attributes", "", "| Attribute | Type | Description |", "| --- | --- | --- |");
    for (const [attrName, info] of Object.entries(attributes)) {
      lines.push(
        `| \`${attrName}\` | ${escapeCell(info?.type)} | ${escapeCell(info?.description)} |`
      );
    }
    lines.push("");
  }

  lines.push("## Data", "");
  if (latestJsonUrl) {
    // Stable alias for the current release. Constructible from the component name
    // alone, so an agent does not have to walk versions-index -> version manifest
    // to resolve the content hash.
    lines.push(`- **JSON (latest)**: [${latestJsonUrl}](${latestJsonUrl})`);
  }
  lines.push(
    `- **JSON (pinned)**: [${jsonUrl}](${jsonUrl})`,
    `- **Explore**: [${pageUrl}](${pageUrl})`,
    ""
  );
  return lines.join("\n");
}

/**
 * Builds a per-instrumentation Markdown page for a Java agent instrumentation.
 */
export function buildJavaInstrumentationPage(instr, jsonUrl, latestJsonUrl) {
  const label = instr.display_name || instr.name;
  const pageUrl = `/java-agent/instrumentation/${instr.name}`;
  const lines = [
    `# ${label}`,
    "",
    "<!-- llms-txt-link: /llms.txt -->",
    "",
    "> OpenTelemetry Java agent instrumentation",
    "",
  ];
  if (instr.description) {
    lines.push(instr.description, "");
  }
  lines.push(`- **Name**: \`${instr.name}\``);
  if (instr.scope?.name) {
    lines.push(`- **Scope**: \`${instr.scope.name}\``);
  }
  if (Array.isArray(instr.javaagent_target_versions) && instr.javaagent_target_versions.length) {
    lines.push(
      `- **Target versions**: ${instr.javaagent_target_versions.map((v) => `\`${v}\``).join(", ")}`
    );
  }
  if (instr.library_link) {
    lines.push(`- **Library**: ${instr.library_link}`);
  }
  lines.push("");

  // Telemetry: one subsection per `when` group. Unioning the groups into flat
  // lists would advertise mutually exclusive signals as if they were emitted
  // together -- Apache Dubbo emits `rpc.client.duration` by default but
  // `rpc.client.call.duration` under `otel.semconv-stability.opt-in=rpc`, and a
  // flattened page lists both. Groups are emitted in source order; the registry
  // guarantees each group carries a `when` and that no two share one.
  const telemetry = Array.isArray(instr.telemetry) ? instr.telemetry : [];
  const telemetryLines = [];
  for (const group of telemetry) {
    const metrics = group?.metrics ?? [];
    const spans = group?.spans ?? [];
    const events = group?.events ?? [];
    if (!metrics.length && !spans.length && !events.length) continue;
    telemetryLines.push(`### When \`${escapeCell(group?.when ?? "default")}\``, "");

    if (metrics.length) {
      telemetryLines.push(
        "**Metrics**",
        "",
        "| Metric | Instrument | Type | Unit | Description |",
        "| --- | --- | --- | --- | --- |"
      );
      for (const metric of metrics) {
        telemetryLines.push(
          `| \`${escapeCell(metric?.name)}\` | ${escapeCell(metric?.instrument)} | ${escapeCell(
            metric?.data_type
          )} | ${escapeCell(metric?.unit)} | ${escapeCell(metric?.description)} |`
        );
      }
      telemetryLines.push("");

      // Metric attributes get their own table so the main one stays narrow.
      // Metrics without attributes are skipped rather than given an empty row.
      const withAttributes = metrics.filter((m) => (m?.attributes ?? []).length);
      if (withAttributes.length) {
        telemetryLines.push("| Metric | Attributes |", "| --- | --- |");
        for (const metric of withAttributes) {
          telemetryLines.push(
            `| \`${escapeCell(metric?.name)}\` | ${formatJavaAttributes(metric.attributes)} |`
          );
        }
        telemetryLines.push("");
      }
    }

    if (spans.length) {
      telemetryLines.push("**Spans**", "", "| Span kind | Attributes |", "| --- | --- |");
      for (const span of spans) {
        telemetryLines.push(
          `| ${escapeCell(span?.span_kind ?? "unknown")} | ${formatJavaAttributes(
            span?.attributes
          )} |`
        );
      }
      telemetryLines.push("");
    }

    if (events.length) {
      telemetryLines.push(
        "**Events**",
        "",
        "| Event | Severity | Description | Attributes |",
        "| --- | --- | --- | --- |"
      );
      for (const event of events) {
        telemetryLines.push(
          `| \`${escapeCell(event.name)}\` | ${escapeCell(event.severity)} | ${escapeCell(
            event.description
          )} | ${formatJavaAttributes(event.attributes)} |`
        );
      }
      telemetryLines.push("");
    }
  }
  if (telemetryLines.length) {
    lines.push("## Telemetry", "", ...telemetryLines);
  }

  const configs = Array.isArray(instr.configurations) ? instr.configurations : [];
  if (configs.length) {
    lines.push(
      "## Configuration",
      "",
      "| Option | Type | Default | Description |",
      "| --- | --- | --- | --- |"
    );
    for (const cfg of configs) {
      lines.push(
        `| \`${escapeCell(cfg?.name)}\` | ${escapeCell(cfg?.type)} | ${escapeCell(
          cfg?.default
        )} | ${escapeCell(cfg?.description)} |`
      );
    }
    lines.push("");
  }

  lines.push("## Data", "");
  if (latestJsonUrl) {
    // Stable alias for the current release. Constructible from the component name
    // alone, so an agent does not have to walk versions-index -> version manifest
    // to resolve the content hash.
    lines.push(`- **JSON (latest)**: [${latestJsonUrl}](${latestJsonUrl})`);
  }
  lines.push(
    `- **JSON (pinned)**: [${jsonUrl}](${jsonUrl})`,
    `- **Explore**: [${pageUrl}](${pageUrl})`,
    ""
  );
  return lines.join("\n");
}

export function buildPythonInstrumentationPage(pkg, version, jsonUrl) {
  const pageUrl = pythonInstrumentationDetailPath(pkg);
  const lines = [
    `# ${escapeCell(pkg.name)}`,
    "",
    "<!-- llms-txt-link: /llms.txt -->",
    "",
    "> OpenTelemetry Python instrumentation package",
    "",
  ];

  if (pkg.description) {
    lines.push(pkg.description, "");
  }

  lines.push(`- **Package**: \`${escapeCell(pkg.name)}\``, `- **Version**: ${escapeCell(version)}`);
  if (pkg.requires_python) {
    lines.push(`- **Requires Python**: ${escapeCell(pkg.requires_python)}`);
  }
  lines.push(
    `- **Metrics support**: ${
      pkg.supports_metrics === true
        ? "Yes"
        : pkg.supports_metrics === false
          ? "No"
          : "Not specified"
    }`,
    `- **Semantic convention status**: ${escapeCell(pkg.semantic_convention_status) || "Not specified"}`
  );
  if (pkg.repository) {
    lines.push(`- **Repository**: \`${escapeCell(pkg.repository)}\``);
  }
  lines.push("");

  const instruments = Array.isArray(pkg.instruments) ? pkg.instruments : [];
  if (instruments.length) {
    lines.push(
      "## Instrumented libraries",
      "",
      "| Library | Supported versions | Requirement group |",
      "| --- | --- | --- |"
    );
    for (const instrument of instruments) {
      const sourceKey = instrument.source_key;
      const requirementGroup =
        sourceKey === "instruments"
          ? "All listed libraries"
          : sourceKey === "instruments-any"
            ? "Any listed library"
            : escapeCell(sourceKey);
      lines.push(
        `| ${escapeCell(instrument.library)} | ${escapeCell(instrument.version_range) || "Not specified"} | ${requirementGroup} |`
      );
    }
    lines.push("");
  }

  const entryPoints = Array.isArray(pkg.entry_points) ? pkg.entry_points : [];
  if (entryPoints.length) {
    lines.push("## Entry points", "", "| Name | Value |", "| --- | --- |");
    for (const entryPoint of entryPoints) {
      lines.push(`| ${escapeCell(entryPoint.name)} | \`${escapeCell(entryPoint.value)}\` |`);
    }
    lines.push("");
  }

  lines.push(
    "## Data",
    "",
    `- **JSON**: [${jsonUrl}](${jsonUrl})`,
    `- **Explore**: [${pageUrl}](${pageUrl})`,
    ""
  );
  return lines.join("\n");
}

export function buildRubyGemPage(gem, version, jsonUrl) {
  const pageUrl = rubyGemDetailPath(gem);
  const links = gemLinks(gem, version);
  const lines = [
    `# ${escapeCell(gem.name)}`,
    "",
    "<!-- llms-txt-link: /llms.txt -->",
    "",
    "> OpenTelemetry Ruby gem",
    "",
  ];

  if (gem.description) {
    lines.push(gem.description, "");
  }

  lines.push(`- **Type**: ${escapeCell(gem.component_type)}`, `- **Version**: ${version}`);
  if (gem.required_ruby_version) {
    lines.push(`- **Requires Ruby**: ${escapeCell(gem.required_ruby_version)}`);
  }
  lines.push(`- **Install**: \`${installCommand(gem.name, version, version)}\``);
  if (links.source) {
    lines.push(`- **Source**: [${links.source}](${links.source})`);
  }
  lines.push(
    `- **API docs**: [${links.docs}](${links.docs})`,
    `- **RubyGems**: [${links.rubygems}](${links.rubygems})`,
    "",
    "## Data",
    "",
    `- **JSON**: [${jsonUrl}](${jsonUrl})`,
    `- **Explore**: [${pageUrl}](${pageUrl})`,
    ""
  );
  return lines.join("\n");
}

const GITHUB_REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Returns `raw` when it parses as an http(s) URL (with Markdown link parens escaped), otherwise null. */
function safeHttpUrl(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
  } catch {
    return null;
  }
}

/** `https://github.com/{owner}/{repo}` for an `owner/repo` string, or null. */
function githubRepositoryUrl(repository) {
  if (typeof repository !== "string" || !GITHUB_REPOSITORY.test(repository)) return null;
  if (repository.split("/").some((part) => part === "." || part === "..")) return null;
  return safeHttpUrl(`https://github.com/${repository}`);
}

const JS_COVERAGE_LEVELS = [
  ["required", "Required"],
  ["conditionally_required_conditional", "Conditionally required"],
  ["recommended", "Recommended"],
  ["recommended_conditional", "Recommended (conditional)"],
  ["opt_in", "Opt-in"],
];

/**
 * Builds a per-package Markdown page for a JavaScript instrumentation package.
 *
 * `entry` is the package's `index.json` record (releases, current `related` and
 * `conformance` pointers) and `pkg` its latest release file. `catalogue` maps npm
 * package names to catalogued package names, so related packages that have their
 * own page link to it.
 */
export function buildJavascriptPackagePage(entry, pkg, jsonUrl, catalogue = new Map(), version) {
  const label = entry.npm_package || pkg.npm_package || entry.name;
  const pageUrl =
    javascriptDetailPath(entry) + (version ? `?version=${encodeURIComponent(version)}` : "");
  const releases = Array.isArray(entry.releases) ? entry.releases : [];
  const isBrowser = (pkg.platform ?? entry.platform) === "browser";
  const autoNode = pkg.in_auto_instrumentations_node ?? entry.in_auto_instrumentations_node;
  const lines = [
    `# ${label}`,
    "",
    "<!-- llms-txt-link: /llms.txt -->",
    "",
    `> OpenTelemetry JavaScript ${isBrowser ? "browser " : ""}instrumentation package`,
    "",
  ];
  const description = pkg.description || (!version && entry.description);
  if (description) {
    lines.push(description, "");
  }
  lines.push(`- **Name**: \`${entry.name}\``);
  if (label !== entry.name) {
    lines.push(`- **npm package**: \`${label}\``);
  }
  if (version) lines.push(`- **Selected version**: \`${version}\``);
  if (releases.length) {
    lines.push(
      `- **Latest version**: \`${releases[0].version}\``,
      `- **Releases**: ${releases.map((r) => `\`${r.version}\``).join(", ")}`
    );
  }
  lines.push(`- **Platform**: ${isBrowser ? "Browser" : "Node.js"}`);
  lines.push(
    `- **Node auto-instrumentation**: ${
      autoNode ? "Included in `@opentelemetry/auto-instrumentations-node`" : "Not included"
    }`
  );
  if (pkg.node_engine) {
    lines.push(`- **Node.js engine**: \`${pkg.node_engine}\``);
  }
  const repositoryUrl = githubRepositoryUrl(pkg.repository);
  if (repositoryUrl) {
    lines.push(`- **Repository**: [${pkg.repository}](${repositoryUrl})`);
  } else if (pkg.repository) {
    lines.push(`- **Repository**: \`${pkg.repository}\``);
  }
  if (pkg.source_path) {
    lines.push(`- **Source path**: \`${pkg.source_path}\``);
  }
  lines.push("");

  if (Array.isArray(pkg.supported_versions) && pkg.supported_versions.length) {
    lines.push(
      "## Supported Versions",
      "",
      "| Library | Version range | Source |",
      "| --- | --- | --- |"
    );
    for (const row of pkg.supported_versions) {
      lines.push(
        `| \`${escapeCell(row.package)}\` | \`${escapeCell(row.version_range)}\` | ${escapeCell(row.source)} |`
      );
    }
    lines.push("");
  }

  if (Array.isArray(pkg.tested_versions) && pkg.tested_versions.length) {
    lines.push(
      "## Tested Versions",
      "",
      "| Library | Range | Mode | Excluded | Source |",
      "| --- | --- | --- | --- | --- |"
    );
    for (const row of pkg.tested_versions) {
      lines.push(
        `| \`${escapeCell(row.package)}\` | \`${escapeCell(row.range)}\` | ${escapeCell(row.mode)} | ${escapeCell(row.exclude)} | ${escapeCell(row.source)} |`
      );
    }
    lines.push("");
  }

  if (Array.isArray(pkg.modules) && pkg.modules.length) {
    lines.push(
      "## Bundled Modules",
      "",
      "| Module | Import path | Source path | Scope name |",
      "| --- | --- | --- | --- |"
    );
    for (const mod of pkg.modules) {
      lines.push(
        `| \`${escapeCell(mod.name)}\` | \`${escapeCell(mod.import_path)}\` | \`${escapeCell(mod.source_path)}\` | ${mod.scope_name ? `\`${escapeCell(mod.scope_name)}\`` : ""} |`
      );
    }
    lines.push("");
  }

  const related = Array.isArray(entry.related) ? entry.related : [];
  if (related.length) {
    lines.push("## Related Packages", "");
    for (const item of related) {
      const name = catalogue.get(item.npm_package);
      const target = name
        ? `[${item.npm_package}](${javascriptDetailPath({ name })})`
        : `\`${item.npm_package}\``;
      const parts = [target];
      if (item.import_path) parts.push(`import \`${item.import_path}\``);
      let line = `- ${parts.join(", ")}`;
      if (item.note) line += `: ${String(item.note).replace(/\s+/g, " ").trim()}`;
      const links = [
        ["Source", safeHttpUrl(item.source_url)],
        ["Reference", safeHttpUrl(item.reference_url)],
      ].filter(([, url]) => url);
      if (links.length) line += ` (${links.map(([text, url]) => `[${text}](${url})`).join(", ")})`;
      lines.push(line);
    }
    lines.push("");
  }

  const conformance = entry.conformance;
  if (conformance && typeof conformance === "object") {
    lines.push(
      "## Browser Conformance",
      "",
      "Unversioned, scenario-level coverage from a pinned conformance run. It is not tied to a package release.",
      "",
      `- **Semantic conventions**: \`${conformance.registry_ref}\``,
      `- **Scenario classes**: ${(conformance.scenario_classes || []).map((c) => `\`${c}\``).join(", ")}`,
      `- **Findings**: ${conformance.summary?.findings ?? 0}`,
      `- **JSON**: [/data/javascript/conformance/${entry.name}/${entry.name}-${conformance.hash}.json](/data/javascript/conformance/${entry.name}/${entry.name}-${conformance.hash}.json)`,
      ""
    );
    const rows = JS_COVERAGE_LEVELS.filter(([key]) => conformance.summary?.[key]);
    if (rows.length) {
      lines.push("| Requirement level | Emitted | Declared |", "| --- | --- | --- |");
      for (const [key, text] of rows) {
        const bucket = conformance.summary[key];
        lines.push(`| ${text} | ${bucket.emitted} | ${bucket.declared} |`);
      }
      lines.push("");
    }
  }

  lines.push(
    "## Data",
    "",
    `- **JSON (${version ? "selected" : "latest"} release)**: [${jsonUrl}](${jsonUrl})`,
    "- **Release index**: [/data/javascript/index.json](/data/javascript/index.json)",
    `- **Explore**: [${pageUrl}](${pageUrl})`,
    ""
  );
  return lines.join("\n");
}

/**
 * Builds a Markdown page for a top-level (non-parameterized) route. Content is
 * intentionally lightweight — the route's title/description plus links into the
 * agent indexes — so agents fetching `/collector.md` etc. get real content.
 */
export function buildStaticRoutePage(title, description, pathname = "") {
  const semconvLink =
    pathname === "/semantic-conventions" || pathname.startsWith("/semantic-conventions/")
      ? "- [Semantic convention history](/agent/semantic-conventions/index.md)\n"
      : "";
  return `# ${title}

<!-- llms-txt-link: /llms.txt -->

${description}

## Explore

- [All Collector components](/agent/collector/index.md)
- [All Java agent instrumentations](/agent/javaagent/index.md)
${semconvLink}- [Full documentation index](/llms.txt)
`;
}

/**
 * The content-addressed stores under `/data` (`{id}/{id}-{hash}.json`) have no
 * URL an agent can construct from a component name: reaching one file costs a
 * versions index, then a version manifest, then the hashed file, and the URL
 * changes on every rebuild. These two entries describe the stores so the alias
 * below can be emitted for both.
 */
const DATA_STORES = [
  {
    ecosystem: "collector",
    contentDir: "components",
    manifestSections: ["components"],
    // Both metric shapes are indexed together: `metrics` is what the component
    // scrapes or emits, `telemetry.metrics` its own internal metrics. The
    // component page keeps them in separate sections when the distinction matters.
    // Keys in `metrics`/`telemetry.metrics`/`attributes` are the metadata map
    // key, not the name a user or exporter actually sees: a metric can carry a
    // `prefix` (e.g. `otelcol.`) applied at emission time, and an attribute can
    // rename itself via `name_override`. The reverse index must be keyed by
    // that effective name or a lookup for the real metric/attribute misses.
    telemetryKeys: (doc) => {
      const metricMaps = [doc.metrics ?? {}, doc.telemetry?.metrics ?? {}];
      const metrics = metricMaps.flatMap((map) =>
        Object.entries(map).map(([name, metric]) => `${metric?.prefix ?? ""}${name}`)
      );
      const attributes = Object.entries(doc.attributes ?? {}).map(
        ([name, attribute]) => attribute?.name_override ?? name
      );
      return { metrics, attributes };
    },
    facet: (doc, id) => ({
      id,
      name: doc.name,
      display_name: doc.display_name || doc.name || id,
      type: doc.type,
      distribution: doc.distribution,
      stability: doc.status?.stability,
      signals: collectorSignals(doc),
      description: doc.description,
      page: `/collector/components/${doc.distribution}/${doc.name}`,
    }),
  },
  {
    ecosystem: "javaagent",
    contentDir: "instrumentations",
    manifestSections: ["instrumentations", "custom_instrumentations"],
    telemetryKeys: (doc) => {
      const groups = Array.isArray(doc.telemetry) ? doc.telemetry : [];
      const attributes = [];
      const metrics = [];
      for (const group of groups) {
        for (const metric of group?.metrics ?? []) {
          metrics.push(metric?.name);
          attributes.push(...(metric?.attributes ?? []).map((attr) => attr?.name));
        }
        for (const span of group?.spans ?? []) {
          attributes.push(...(span?.attributes ?? []).map((attr) => attr?.name));
        }
      }
      return { metrics, attributes };
    },
    facet: (doc, id) => ({
      id,
      display_name: doc.display_name || id,
      signals: javaSignals(doc),
      tags: doc.tags,
      semantic_conventions: doc.semantic_conventions,
      description: doc.description,
      page: `/java-agent/instrumentation/${id}`,
    }),
  },
];

/** Union of the signals a Collector component declares any stability level for. */
export function collectorSignals(component) {
  const stability = component?.status?.stability;
  if (!stability || typeof stability !== "object") return [];
  // Only string leaves count: a malformed level (a bare string, a number, an
  // object) would otherwise land in the facet row and the Markdown table.
  const signals = Object.values(stability)
    .filter(Array.isArray)
    .flat()
    .filter((signal) => typeof signal === "string" && signal !== "");
  return [...new Set(signals)].sort(byCodeUnit);
}

/**
 * Telemetry kinds a Java instrumentation actually emits. Java has no stability
 * field, so this is the only signal-shaped facet available for it.
 */
export function javaSignals(instrumentation) {
  const groups = Array.isArray(instrumentation?.telemetry) ? instrumentation.telemetry : [];
  const signals = new Set();
  for (const group of groups) {
    if (group?.metrics?.length) signals.add("metrics");
    if (group?.spans?.length) signals.add("spans");
  }
  return [...signals].sort(byCodeUnit);
}

/** Stable alias URL for a component's latest-release JSON. */
function latestJsonUrl(ecosystem, contentDir, id) {
  return `/data/${ecosystem}/${contentDir}/${id}/latest.json`;
}

/**
 * Reads a store's latest release version and its `{id: hash}` manifest.
 * Returns `null` (with a warning) when no version is flagged latest.
 */
async function readLatestManifest(publicPath, { ecosystem, manifestSections }) {
  const { versions } = JSON.parse(
    await fs.readFile(path.join(publicPath, `data/${ecosystem}/versions-index.json`), "utf-8")
  );
  const latestVersion = versions.find((v) => v.is_latest)?.version;
  if (!latestVersion) {
    console.warn(`[WARN] No latest ${ecosystem} version; skipping latest.json aliases.`);
    return null;
  }

  const manifest = JSON.parse(
    await fs.readFile(
      path.join(publicPath, `data/${ecosystem}/versions/${latestVersion}-index.json`),
      "utf-8"
    )
  );
  const hashes = Object.assign({}, ...manifestSections.map((section) => manifest[section] || {}));
  return { latestVersion, hashes };
}

/**
 * Copies every latest-release component JSON to `latest.json` beside its hashed
 * sibling, giving each component one stable, guessable URL. A copy rather than a
 * redirect so the read stays a single request; the hashed files remain for
 * callers that want an immutable, pinned URL.
 *
 * Written into the build output only — `public/data` is the committed
 * content-addressed store that the Python `explorer-db-builder` owns and
 * garbage-collects.
 *
 * Exported for tests; `outDir` defaults to `dist`.
 */
export async function writeLatestJsonAliases(publicPath, outDir = distDir) {
  for (const store of DATA_STORES) {
    const latest = await readLatestManifest(publicPath, store);
    if (!latest) continue;

    const { ecosystem, contentDir } = store;
    let written = 0;
    for (const [id, hash] of Object.entries(latest.hashes)) {
      const source = path.join(
        publicPath,
        `data/${ecosystem}/${contentDir}/${id}/${id}-${hash}.json`
      );
      const target = path.join(outDir, `data/${ecosystem}/${contentDir}/${id}/latest.json`);
      try {
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(source, target);
        written += 1;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        console.warn(`[WARN] Could not write latest.json alias for ${ecosystem}/${id}: ${message}`);
      }
    }
    console.log(` - Wrote ${written} ${ecosystem} latest.json aliases (${latest.latestVersion})`);
  }
}

/**
 * Reverse lookups the corpus cannot answer without downloading all of it:
 * "which components emit `rpc.client.duration`?", "which use `server.address`?".
 * One pass per store builds both maps plus the facet rows that describe each id,
 * so either question costs two fetches instead of one per component.
 *
 * Returns `null` when the store has no latest release.
 */
async function collectStoreFacets(publicPath, store) {
  const latest = await readLatestManifest(publicPath, store);
  if (!latest) return null;

  const { ecosystem, contentDir } = store;
  const metrics = new Map();
  const attributes = new Map();
  const facets = [];

  // Insertion order follows the manifest; both outputs are sorted on write so a
  // rebuild of unchanged data produces a byte-identical artifact.
  const record = (map, name, id) => {
    if (!name) return;
    const ids = map.get(name);
    if (ids) ids.add(id);
    else map.set(name, new Set([id]));
  };

  for (const [id, hash] of Object.entries(latest.hashes)) {
    let doc;
    try {
      doc = JSON.parse(
        await fs.readFile(
          path.join(publicPath, `data/${ecosystem}/${contentDir}/${id}/${id}-${hash}.json`),
          "utf-8"
        )
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // The reverse index and facets are advertised as authoritative: an agent
      // that gets no match trusts it as a real "no". Skipping a component here
      // would publish that promise while quietly missing it, so fail the build.
      throw new Error(`Could not read ${ecosystem}/${id} for the reverse index: ${message}`, {
        cause: e,
      });
    }

    const keys = store.telemetryKeys(doc);
    for (const name of keys.metrics) record(metrics, name, id);
    for (const name of keys.attributes) record(attributes, name, id);
    facets.push(store.facet(doc, id));
  }

  return { version: latest.latestVersion, metrics, attributes, facets };
}

/**
 * Serializes one reverse-lookup map. Values are component ids only — the facet
 * file resolves an id to its name, page, and description, so the two artifacts
 * compose without duplicating that text per lookup key.
 */
function buildReverseIndexJson(ecosystem, version, key, map) {
  // Null-prototype: a key named `__proto__` would be swallowed by a plain
  // object literal (it sets the prototype instead of an own property), dropping
  // that metric or attribute from the index with no error.
  const entries = Object.create(null);
  for (const name of [...map.keys()].sort(byCodeUnit)) {
    entries[name] = [...map.get(name)].sort(byCodeUnit);
  }
  return `${JSON.stringify({
    ecosystem,
    version,
    key,
    describes: "component ids that reference this key in their latest release",
    resolve_ids_with: `/data/${ecosystem}/facets.jsonl`,
    entries,
  })}\n`;
}

/**
 * Serializes the facet rows as JSONL — one component per line, so an agent can
 * filter the corpus (by stability, signals, type, or description text) without
 * the 70+ KB Markdown index and without a fetch per component.
 */
function buildFacetsJsonl(facets) {
  return facets
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((facet) => JSON.stringify(facet))
    .join("\n")
    .concat("\n");
}

/**
 * Writes the reverse-lookup and facet artifacts for every store, beside the
 * `latest.json` aliases in the build output. Returns each store's collected
 * facets keyed by ecosystem so the section indexes can reuse them.
 */
export async function writeFacetArtifacts(publicPath, outDir = distDir) {
  const collected = {};
  for (const store of DATA_STORES) {
    const facets = await collectStoreFacets(publicPath, store);
    if (!facets) continue;

    const { ecosystem } = store;
    const dir = path.join(outDir, "data", ecosystem);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, "by-metric.json"),
      buildReverseIndexJson(ecosystem, facets.version, "metric", facets.metrics)
    );
    await fs.writeFile(
      path.join(dir, "by-attribute.json"),
      buildReverseIndexJson(ecosystem, facets.version, "attribute", facets.attributes)
    );
    await fs.writeFile(path.join(dir, "facets.jsonl"), buildFacetsJsonl(facets.facets));
    console.log(
      ` - Wrote ${ecosystem} reverse index (${facets.metrics.size} metrics, ` +
        `${facets.attributes.size} attributes) and ${facets.facets.length} facet rows`
    );
    collected[ecosystem] = facets;
  }
  return collected;
}

/**
 * Coverage sentence for a source. Accepted history only covers what a maintainer has reviewed,
 * so every source states where that coverage ends.
 */
function semconvCoverage(source) {
  if (source.mode === "frozen") {
    return "Frozen legacy source: referenced by historical events, not monitored.";
  }
  const start = source.reviewedThrough;
  const label = start.tag ? `\`${start.tag}\` (\`${start.commit}\`)` : `commit \`${start.commit}\``;
  return `Accepted history is reviewed through ${label}; later changes are not covered.`;
}

/** A lane's events in a fixed order: by date, then ID. */
function laneEvents(history, lane) {
  return history.events
    .filter((event) => event.lane === lane.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Builds `/agent/semantic-conventions/index.md` from the authored history. */
export function buildSemanticConventionsIndex(history) {
  let md = `> For the complete documentation index, see [llms.txt](/llms.txt)\n\n# Semantic Convention History\n\n<!-- llms-txt-link: /llms.txt -->\n\nAccepted, maintainer-reviewed milestones in the history of OpenTelemetry semantic conventions. Candidates that have not been reviewed are never listed here.\n\n**JSON Schema**: [semantic-conventions-history.schema.json](/schemas/semantic-conventions-history.schema.json)\n\n**Machine-readable**: [/data/semantic-conventions/accepted-history.json](/data/semantic-conventions/accepted-history.json)\n\nRelease keys are source-qualified (\`{source}@{tag}\`) because two repositories can publish the same tag.\n\n## Sources\n\n| Source | Repository | Mode | Coverage |\n| --- | --- | --- | --- |\n`;
  for (const source of history.sources) {
    md += `| \`${source.id}\` | ${source.repository} | ${source.mode} | ${escapeCell(semconvCoverage(source))} |\n`;
  }
  md += `\n## Domains\n\n| Domain | Namespaces | Events | Page |\n| --- | --- | --- | --- |\n`;
  for (const lane of history.lanes) {
    md += `| ${escapeCell(lane.title)} | ${escapeCell(lane.namespaces.join(", "))} | ${laneEvents(history, lane).length} | [/agent/semantic-conventions/${lane.id}.md](/agent/semantic-conventions/${lane.id}.md) |\n`;
  }
  return md;
}

/** Builds `/agent/semantic-conventions/{lane}.md` for one domain. */
export function buildSemanticConventionsDomainPage(history, lane) {
  const events = laneEvents(history, lane);
  const lines = [
    "> For the complete documentation index, see [llms.txt](/llms.txt)",
    "",
    `# Semantic Convention History: ${lane.title}`,
    "",
    "<!-- llms-txt-link: /llms.txt -->",
    "",
    `${lane.subtitle}. Namespaces: ${lane.namespaces.map((n) => `\`${n}\``).join(", ")}.`,
    "",
  ];
  if (lane.migration) {
    lines.push(
      `Migration: this domain moved from \`${lane.migration.from}\` to \`${lane.migration.to}\` (event \`${lane.migration.eventId}\`).`,
      ""
    );
  }
  lines.push(
    "[All domains](/agent/semantic-conventions/index.md)",
    "",
    "## Events",
    "",
    "| Date | Revision | Type | Event ID | Title | Source |",
    "| --- | --- | --- | --- | --- | --- |"
  );
  for (const event of events) {
    lines.push(
      `| ${event.date} | ${escapeCell(revisionKey(event.revision))} | ${event.type} | \`${event.id}\` | ${escapeCell(event.title)} | [link](${event.source}) |`
    );
  }
  for (const event of events) {
    lines.push("", `### ${event.id}`, "", event.detail);
    if (event.transition) lines.push("", `Transition: ${event.transition}`);
    for (const evidence of event.evidence ?? []) {
      lines.push(
        "",
        `Evidence (${evidence.source}): ${evidence.links.map((l) => `<${l}>`).join(", ")}`
      );
    }
  }
  return lines.join("\n") + "\n";
}

/**
 * Validates the authored semantic-convention history and writes its machine-readable record and
 * Markdown pages. Returns the `{ label, pageUrl }` listing for llms.txt plus the index Markdown.
 */
export async function writeSemanticConventionsHistory(publicPath, outDir = distDir) {
  const dataDir = path.join(publicPath, "data/semantic-conventions");
  const history = assertValidHistory(
    JSON.parse(await fs.readFile(path.join(dataDir, "timeline.json"), "utf-8"))
  );

  const jsonDir = path.join(outDir, "data/semantic-conventions");
  const mdDir = path.join(outDir, "agent/semantic-conventions");
  await fs.mkdir(jsonDir, { recursive: true });
  await fs.mkdir(mdDir, { recursive: true });

  await fs.writeFile(
    path.join(jsonDir, "accepted-history.json"),
    JSON.stringify(history, null, 2) + "\n"
  );
  const indexMd = buildSemanticConventionsIndex(history);
  await fs.writeFile(path.join(mdDir, "index.md"), indexMd);
  const pages = [
    { label: "Semantic Convention History", pageUrl: "/agent/semantic-conventions/index.md" },
  ];
  for (const lane of history.lanes) {
    await fs.writeFile(
      path.join(mdDir, `${lane.id}.md`),
      buildSemanticConventionsDomainPage(history, lane)
    );
    pages.push({ label: lane.title, pageUrl: `/agent/semantic-conventions/${lane.id}.md` });
  }
  return { pages, indexMd };
}

/** Maps a route pathname to its Markdown file path in dist (\`/\` -> index.md). */
function staticRouteMdPath(pathname) {
  const rel = pathname === "/" ? "index.md" : `${pathname.replace(/^\//, "")}.md`;
  return path.join(distDir, rel);
}

/**
 * Generates a Markdown page for every top-level route in STATIC_ROUTE_META,
 * written at the app-route path (so `/collector.md`, `/about.md`, etc. resolve),
 * and returns the `{ label, pageUrl }` listing for llms.txt.
 */
async function generateStaticRoutePages() {
  const pages = [];
  for (const [pathname, meta] of Object.entries(activeStaticRouteMeta(JAVASCRIPT_ENABLED))) {
    const outPath = staticRouteMdPath(pathname);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, buildStaticRoutePage(meta.title, meta.description, pathname));
    pages.push({ label: meta.title, pageUrl: pathname });
  }
  return pages;
}

/**
 * Generates a per-component Markdown page for every latest-version Collector
 * component, written at the app-route path (so `/collector/components/{d}/{n}.md`
 * resolves), and returns the `{ label, pageUrl }` listing for llms.txt.
 */
async function generateCollectorPages(publicPath) {
  const { versions } = JSON.parse(
    await fs.readFile(path.join(publicPath, "data/collector/versions-index.json"), "utf-8")
  );
  const latestVersion = versions.find((v) => v.is_latest)?.version;
  const pages = [];
  if (!latestVersion) {
    console.warn("[WARN] No latest Collector version; skipping per-component pages.");
    return pages;
  }

  const manifest = JSON.parse(
    await fs.readFile(
      path.join(publicPath, `data/collector/versions/${latestVersion}-index.json`),
      "utf-8"
    )
  );

  for (const [id, hash] of Object.entries(manifest.components || {})) {
    try {
      const component = JSON.parse(
        await fs.readFile(
          path.join(publicPath, `data/collector/components/${id}/${id}-${hash}.json`),
          "utf-8"
        )
      );
      const jsonUrl = `/data/collector/components/${id}/${id}-${hash}.json`;
      const outDir = path.join(distDir, "collector/components", component.distribution);
      await fs.mkdir(outDir, { recursive: true });
      await fs.writeFile(
        path.join(outDir, `${component.name}.md`),
        buildCollectorComponentPage(
          component,
          jsonUrl,
          latestJsonUrl("collector", "components", id)
        )
      );
      pages.push({
        label: component.display_name || component.name,
        pageUrl: `/collector/components/${component.distribution}/${component.name}`,
      });
    } catch (e) {
      console.warn(`[WARN] Could not generate Collector page for ${id}: ${e.message}`);
    }
  }
  return pages;
}

/**
 * Generates a per-instrumentation Markdown page for every latest-version Java
 * agent instrumentation, written at `/java-agent/instrumentation/{name}.md`, and
 * returns the `{ label, pageUrl }` listing for llms.txt.
 */
async function generateJavaPages(publicPath) {
  const { versions } = JSON.parse(
    await fs.readFile(path.join(publicPath, "data/javaagent/versions-index.json"), "utf-8")
  );
  const latestVersion = versions.find((v) => v.is_latest)?.version;
  const pages = [];
  if (!latestVersion) {
    console.warn("[WARN] No latest Java agent version; skipping per-instrumentation pages.");
    return pages;
  }

  const manifest = JSON.parse(
    await fs.readFile(
      path.join(publicPath, `data/javaagent/versions/${latestVersion}-index.json`),
      "utf-8"
    )
  );
  const all = { ...manifest.instrumentations, ...manifest.custom_instrumentations };

  const outDir = path.join(distDir, "java-agent/instrumentation");
  await fs.mkdir(outDir, { recursive: true });
  for (const [name, hash] of Object.entries(all)) {
    try {
      const instr = JSON.parse(
        await fs.readFile(
          path.join(publicPath, `data/javaagent/instrumentations/${name}/${name}-${hash}.json`),
          "utf-8"
        )
      );
      const jsonUrl = `/data/javaagent/instrumentations/${name}/${name}-${hash}.json`;
      await fs.writeFile(
        path.join(outDir, `${name}.md`),
        buildJavaInstrumentationPage(
          instr,
          jsonUrl,
          latestJsonUrl("javaagent", "instrumentations", name)
        )
      );
      pages.push({
        label: instr.display_name || instr.name,
        pageUrl: `/java-agent/instrumentation/${name}`,
      });
    } catch (e) {
      console.warn(`[WARN] Could not generate Java agent page for ${name}: ${e.message}`);
    }
  }
  return pages;
}

function assertSafePythonPackageName(name) {
  if (typeof name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
    throw new Error(`Invalid Python package name in index: ${name}`);
  }
}

export async function generatePythonPages(publicPath, outputRoot = distDir) {
  const index = JSON.parse(
    await fs.readFile(path.join(publicPath, "data/python/index.json"), "utf-8")
  );
  if (!Array.isArray(index.packages)) {
    throw new Error("Python index does not contain a packages array");
  }

  const outDir = path.join(outputRoot, "python/instrumentation");
  await fs.mkdir(outDir, { recursive: true });
  const pages = [];
  const packages = [...index.packages].sort((a, b) => byCodeUnit(a.name, b.name));
  for (const entry of packages) {
    assertSafePythonPackageName(entry.name);
    const release = entry.releases?.[0];
    if (!release?.hash) {
      throw new Error(`Python package ${entry.name} has no latest release hash`);
    }

    const pkg = JSON.parse(
      await fs.readFile(
        path.join(
          publicPath,
          "data/python/packages",
          entry.name,
          `${entry.name}-${release.hash}.json`
        ),
        "utf-8"
      )
    );
    if (pkg.name !== entry.name) {
      throw new Error(`Python package file for ${entry.name} contains a different package name`);
    }

    const jsonUrl = `/data/python/packages/${entry.name}/${entry.name}-${release.hash}.json`;
    await fs.writeFile(
      path.join(outDir, `${entry.name}.md`),
      buildPythonInstrumentationPage(pkg, release.version, jsonUrl)
    );
    pages.push({
      label: entry.name,
      pageUrl: pythonInstrumentationDetailPath(entry),
    });
  }
  return pages;
}

export async function generateRubyPages(publicPath, outputRoot = distDir) {
  const dataDir = path.join(publicPath, "data/ruby");
  const index = JSON.parse(await fs.readFile(path.join(dataDir, "index.json"), "utf-8"));
  if (!Array.isArray(index.packages)) {
    throw new Error("Ruby index does not contain a packages array");
  }

  const outDir = path.join(outputRoot, "ruby/components");
  await fs.mkdir(outDir, { recursive: true });
  const pages = [];
  for (const entry of [...index.packages].sort((a, b) => byCodeUnit(a.name, b.name))) {
    // The name becomes a file path below.
    if (!/^[A-Za-z0-9][\w.-]*$/.test(entry.name)) {
      throw new Error(`Invalid Ruby gem name in index: ${entry.name}`);
    }
    const release = entry.releases?.[0];
    if (!release?.hash) {
      throw new Error(`Ruby gem ${entry.name} has no latest release hash`);
    }

    const file = `packages/${entry.name}/${entry.name}-${release.hash}.json`;
    const gem = JSON.parse(await fs.readFile(path.join(dataDir, file), "utf-8"));
    await fs.writeFile(
      path.join(outDir, `${entry.name}.md`),
      buildRubyGemPage(gem, release.version, `/data/ruby/${file}`)
    );
    pages.push({ label: entry.name, pageUrl: rubyGemDetailPath(entry) });
  }
  return pages;
}

async function withValidatedReport(publicPath, entry) {
  if (!entry.conformance) return entry;
  const { name, conformance } = entry;
  if (/^[0-9a-f]{12}$/.test(conformance.hash)) {
    const file = path.join(
      publicPath,
      "data/javascript/conformance",
      name,
      `${name}-${conformance.hash}.json`
    );
    try {
      const report = JSON.parse(await fs.readFile(file, "utf-8"));
      if (matchesReportMetadata(entry, report)) return entry;
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
  }
  console.warn(`Skipping missing or invalid conformance report for ${name} (${conformance.hash})`);
  return { ...entry, conformance: undefined };
}

/**
 * Generates a Markdown page for every JavaScript package from its latest release,
 * written at `/javascript/instrumentation/{name}.md`, and returns the
 * `{ label, pageUrl }` listing for llms.txt. Writes nothing unless the JavaScript
 * catalogue is enabled, so the pages exist exactly when generate-seo lists the
 * routes.
 *
 * Exported for tests; `outDir` defaults to `dist`.
 */
export async function generateJavascriptPages(
  publicPath,
  outDir = distDir,
  enabled = JAVASCRIPT_ENABLED
) {
  const pages = [];
  if (!enabled) return pages;

  const index = JSON.parse(
    await fs.readFile(path.join(publicPath, "data/javascript/index.json"), "utf-8")
  );
  if (!Array.isArray(index.packages))
    throw new Error("JavaScript index does not contain a packages array");
  const catalogue = new Map(
    index.packages.filter((p) => p.npm_package).map((p) => [p.npm_package, p.name])
  );
  const pagesDir = path.join(outDir, "javascript/instrumentation");
  await fs.mkdir(pagesDir, { recursive: true });
  for (const entry of index.packages) {
    const { name } = entry;
    if (
      typeof name !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) ||
      name.includes("..")
    ) {
      throw new Error(`Invalid JavaScript package name in index: ${name}`);
    }
    if (!entry.releases?.length) throw new Error(`No releases for ${name}`);
    const validated = await withValidatedReport(publicPath, entry);
    await fs.mkdir(path.join(pagesDir, name), { recursive: true });
    for (const release of entry.releases) {
      const { hash, version } = release;
      if (
        typeof hash !== "string" ||
        !/^[a-f0-9]{12}$/.test(hash) ||
        typeof version !== "string" ||
        !/^[0-9][a-zA-Z0-9._+-]*$/.test(version)
      ) {
        throw new Error(`Invalid JavaScript release for ${name}`);
      }
      const jsonUrl = `/data/javascript/packages/${name}/${name}-${hash}.json`;
      const pkg = JSON.parse(await fs.readFile(path.join(publicPath, jsonUrl), "utf-8"));
      if (pkg.name !== name)
        throw new Error(`JavaScript package file for ${name} contains a different package name`);
      if (release === entry.releases[0]) {
        await fs.writeFile(
          path.join(pagesDir, `${name}.md`),
          buildJavascriptPackagePage(validated, pkg, jsonUrl, catalogue)
        );
      }
      await fs.writeFile(
        path.join(pagesDir, name, `${version}.md`),
        buildJavascriptPackagePage(validated, pkg, jsonUrl, catalogue, version)
      );
    }
    pages.push({ label: entry.npm_package || name, pageUrl: javascriptDetailPath(entry) });
  }
  return pages;
}

/**
 * Generates agent-accessible documentation in the dist directory.
 */
async function generateDocs() {
  console.log("Generating Agent Markdown Docs...");

  await fs.mkdir(collectorAgentDir, { recursive: true });
  await fs.mkdir(javaagentAgentDir, { recursive: true });

  const collectorIndex = JSON.parse(
    await fs.readFile(path.join(publicDir, "data/collector/index.json"), "utf-8")
  );
  const collectorVersions = JSON.parse(
    await fs.readFile(path.join(publicDir, "data/collector/versions-index.json"), "utf-8")
  );
  const javaagentVersions = JSON.parse(
    await fs.readFile(path.join(publicDir, "data/javaagent/versions-index.json"), "utf-8")
  );

  // Runs before the indexes: they cite its artifacts, and the Java index takes
  // its display names and signals from the rows collected here.
  const facets = await writeFacetArtifacts(publicDir);

  const collectorIndexMd = await buildCollectorIndex(collectorIndex.components, publicDir);
  const collectorVersionsMd = buildCollectorVersions(collectorVersions.versions);
  const javaagentIndexMd = await buildJavaAgentIndex(
    javaagentVersions.versions,
    publicDir,
    facets.javaagent?.facets
  );
  const javaagentVersionsMd = buildJavaAgentVersions(javaagentVersions.versions);

  const staticPages = await generateStaticRoutePages();
  console.log(` - Generated ${staticPages.length} top-level route pages`);
  const collectorPages = await generateCollectorPages(publicDir);
  console.log(` - Generated ${collectorPages.length} Collector component pages`);
  const javaPages = await generateJavaPages(publicDir);
  console.log(` - Generated ${javaPages.length} Java agent instrumentation pages`);
  const javascriptPages = await generateJavascriptPages(publicDir);
  console.log(` - Generated ${javascriptPages.length} JavaScript instrumentation package pages`);
  const pythonPages = await generatePythonPages(publicDir);
  console.log(` - Generated ${pythonPages.length} Python instrumentation package pages`);
  const rubyPages = await generateRubyPages(publicDir);
  console.log(` - Generated ${rubyPages.length} Ruby gem pages`);
  await writeLatestJsonAliases(publicDir);
  const semconv = await writeSemanticConventionsHistory(publicDir);
  console.log(` - Generated ${semconv.pages.length} semantic convention history pages`);

  const llmsTxt = buildLlmsTxt(
    staticPages,
    collectorPages,
    javaPages,
    pythonPages,
    semconv.pages,
    javascriptPages,
    rubyPages
  );

  await fs.writeFile(path.join(collectorAgentDir, "index.md"), collectorIndexMd);
  console.log(" - Generated dist/agent/collector/index.md");

  await fs.writeFile(path.join(collectorAgentDir, "versions.md"), collectorVersionsMd);
  console.log(" - Generated dist/agent/collector/versions.md");

  await fs.writeFile(path.join(javaagentAgentDir, "index.md"), javaagentIndexMd);
  console.log(" - Generated dist/agent/javaagent/index.md");

  await fs.writeFile(path.join(javaagentAgentDir, "versions.md"), javaagentVersionsMd);
  console.log(" - Generated dist/agent/javaagent/versions.md");

  await fs.writeFile(path.join(distDir, "llms.txt"), llmsTxt);
  console.log(" - Generated dist/llms.txt");

  const llmsFullTxt = [
    llmsTxt,
    "\n---\n",
    collectorIndexMd,
    "\n---\n",
    collectorVersionsMd,
    "\n---\n",
    javaagentIndexMd,
    "\n---\n",
    javaagentVersionsMd,
    "\n---\n",
    semconv.indexMd,
  ].join("\n");

  await fs.writeFile(path.join(distDir, "llms-full.txt"), llmsFullTxt);
  console.log(" - Generated dist/llms-full.txt");
}

// Only self-execute when run as a script. Tests import the page builders above,
// and `process.argv[1]` (rather than `import.meta.main`, which is undefined
// under Node and under Vitest's transform) keeps that check correct in both
// Bun and Node so the build step can never silently become a no-op.
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  generateDocs().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
