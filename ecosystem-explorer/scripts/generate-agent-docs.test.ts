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
import { webcrypto } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi } from "vite-plus/test";
// @ts-expect-error -- untyped build script, imported for its pure page builders.
import {
  buildJavaInstrumentationPage,
  buildCollectorComponentPage,
  buildPythonInstrumentationPage,
  generateJavascriptPages,
  buildJavascriptPackagePage,
  buildStaticRoutePage,
  collectorSignals,
  javaSignals,
} from "./generate-agent-docs.mjs";

describe("agent docs: Java telemetry rendering", () => {
  // Mirrors Apache Dubbo: two `when` groups whose metrics are mutually
  // exclusive. Flattening them into one list is the bug this guards.
  const instr = {
    name: "apache-dubbo-2.7",
    display_name: "Apache Dubbo",
    telemetry: [
      {
        when: "default",
        metrics: [
          {
            name: "rpc.client.duration",
            instrument: "histogram",
            data_type: "HISTOGRAM",
            unit: "ms",
            description: "The duration of an outbound RPC invocation.",
            attributes: [{ name: "server.port", type: "LONG" }],
          },
        ],
        spans: [{ span_kind: "CLIENT", attributes: [{ name: "peer.service", type: "STRING" }] }],
      },
      {
        when: "otel.semconv-stability.opt-in=rpc",
        metrics: [
          {
            name: "rpc.client.call.duration",
            instrument: "histogram",
            data_type: "HISTOGRAM",
            unit: "s",
            description: "Measures the duration of outbound RPC.",
          },
        ],
        spans: [{ span_kind: "SERVER", attributes: [{ name: "error.type", type: "STRING" }] }],
      },
    ],
  };

  it("emits one subsection per `when` condition", () => {
    const md = buildJavaInstrumentationPage(instr, "/data/x.json");
    expect(md).toContain("### When `default`");
    expect(md).toContain("### When `otel.semconv-stability.opt-in=rpc`");
  });

  it("keeps each metric under its own `when`, not unioned across groups", () => {
    const md = buildJavaInstrumentationPage(instr, "/data/x.json");
    const defaultSection = md.slice(
      md.indexOf("### When `default`"),
      md.indexOf("### When `otel.semconv-stability.opt-in=rpc`")
    );
    expect(defaultSection).toContain("rpc.client.duration");
    expect(defaultSection).not.toContain("rpc.client.call.duration");
  });

  it("carries the metric fields the flat rendering discarded", () => {
    const md = buildJavaInstrumentationPage(instr, "/data/x.json");
    expect(md).toContain("| `rpc.client.duration` | histogram | HISTOGRAM | ms |");
    expect(md).toContain("The duration of an outbound RPC invocation.");
  });

  it("attaches attributes to their own span kind", () => {
    const md = buildJavaInstrumentationPage(instr, "/data/x.json");
    expect(md).toContain("| CLIENT | `peer.service` (STRING) |");
    expect(md).toContain("| SERVER | `error.type` (STRING) |");
  });

  it("renders an events-only group with severity and attributes under its own condition", () => {
    const condition = "otel.semconv.exception.signal.preview=logs";
    const md = buildJavaInstrumentationPage(
      {
        name: "jdbc",
        telemetry: [
          instr.telemetry[0],
          {
            when: condition,
            events: [
              {
                name: "db.client.operation.exception",
                severity: "WARN",
                description: "A database exception.",
                attributes: [{ name: "exception.type", type: "STRING" }],
              },
              { name: "db.example" },
            ],
          },
        ],
      },
      "/data/x.json"
    );

    const [defaultSection, eventSection] = md.split(`### When \`${condition}\`\n`);
    expect(defaultSection).toContain("### When `default`");
    expect(defaultSection).not.toContain("db.client.operation.exception");
    expect(eventSection ?? "").toContain("**Events**");
    expect(eventSection).toContain(
      "| `db.client.operation.exception` | WARN | A database exception. | `exception.type` (STRING) |"
    );
    expect(eventSection).toContain("| `db.example` |  |  |  |");
  });

  it("omits the Telemetry section when there is no telemetry", () => {
    expect(buildJavaInstrumentationPage({ name: "x" }, "/data/x.json")).not.toContain(
      "## Telemetry"
    );
  });
});

describe("agent docs: Collector metric rendering", () => {
  const attributes = { topic: { type: "string", description: "The Kafka topic." } };

  it("renders `telemetry.metrics` (a component's internal metrics)", () => {
    const md = buildCollectorComponentPage(
      {
        name: "kafkareceiver",
        distribution: "contrib",
        attributes,
        telemetry: {
          metrics: {
            kafka_broker_closed: {
              description: "The total number of connections closed.",
              enabled: true,
              unit: "1",
              stability: "development",
              sum: { monotonic: true, value_type: "int" },
              attributes: ["topic"],
            },
          },
        },
      },
      "/data/x.json"
    );
    expect(md).toContain("## Internal telemetry");
    expect(md).toContain("| `kafka_broker_closed` | sum (monotonic) | int | 1 | development |");
    // Attribute keys are resolved against the component-level attributes map.
    expect(md).toContain("`topic` (string)");
  });

  it("renders top-level `metrics` (what the component scrapes)", () => {
    const md = buildCollectorComponentPage(
      {
        name: "apachereceiver",
        distribution: "contrib",
        attributes,
        metrics: {
          "apache.cpu.load": {
            description: "Current load of the CPU.",
            enabled: true,
            unit: "%",
            stability: "development",
            gauge: { value_type: "double" },
          },
        },
      },
      "/data/x.json"
    );
    expect(md).toContain("## Metrics");
    expect(md).toContain("| `apache.cpu.load` | gauge | double | % | development |");
  });

  it("omits both sections when the component has no metrics", () => {
    const md = buildCollectorComponentPage({ name: "x", distribution: "core" }, "/data/x.json");
    expect(md).not.toContain("## Metrics");
    expect(md).not.toContain("## Internal telemetry");
  });
});

describe("agent docs: stable JSON alias", () => {
  it("links the latest.json alias alongside the pinned hashed URL (Collector)", () => {
    const md = buildCollectorComponentPage(
      { id: "kafkareceiver", name: "kafkareceiver", distribution: "contrib" },
      "/data/collector/components/kafkareceiver/kafkareceiver-abc123def456.json",
      "/data/collector/components/kafkareceiver/latest.json"
    );
    expect(md).toContain(
      "- **JSON (latest)**: [/data/collector/components/kafkareceiver/latest.json]"
    );
    expect(md).toContain(
      "- **JSON (pinned)**: [/data/collector/components/kafkareceiver/kafkareceiver-abc123def456.json]"
    );
  });

  it("links the latest.json alias alongside the pinned hashed URL (Java agent)", () => {
    const md = buildJavaInstrumentationPage(
      { name: "apache-dubbo-2.7" },
      "/data/javaagent/instrumentations/apache-dubbo-2.7/apache-dubbo-2.7-abc123def456.json",
      "/data/javaagent/instrumentations/apache-dubbo-2.7/latest.json"
    );
    expect(md).toContain(
      "- **JSON (latest)**: [/data/javaagent/instrumentations/apache-dubbo-2.7/latest.json]"
    );
    expect(md).toContain(
      "- **JSON (pinned)**: [/data/javaagent/instrumentations/apache-dubbo-2.7/"
    );
  });

  it("omits the alias line when no alias is supplied", () => {
    const md = buildCollectorComponentPage({ name: "x", distribution: "core" }, "/data/x.json");
    expect(md).not.toContain("**JSON (latest)**");
    expect(md).toContain("- **JSON (pinned)**: [/data/x.json](/data/x.json)");
  });
});

describe("agent docs: Python package pages", () => {
  it("renders latest package metadata, instrumented libraries, entry points, and data links", () => {
    const md = buildPythonInstrumentationPage(
      {
        name: "opentelemetry-instrumentation-flask",
        description: "Flask instrumentation for OpenTelemetry",
        requires_python: ">=3.10",
        supports_metrics: true,
        semantic_convention_status: "migration",
        instruments: [
          {
            library: "flask",
            version_range: ">= 1.0",
            source_key: "instruments",
          },
          {
            library: "flask-restful",
            version_range: ">= 0.3",
            source_key: "instruments-any",
          },
        ],
        entry_points: [{ name: "flask", value: "otel.instrumentation.flask:FlaskInstrumentor" }],
      },
      "0.66b3",
      "/data/python/packages/opentelemetry-instrumentation-flask/opentelemetry-instrumentation-flask-abc123.json"
    );

    expect(md).toContain("# opentelemetry-instrumentation-flask");
    expect(md).toContain("- **Version**: 0.66b3");
    expect(md).toContain("- **Requires Python**: >=3.10");
    expect(md).toContain("| flask | >= 1.0 | All listed libraries |");
    expect(md).toContain("| flask-restful | >= 0.3 | Any listed library |");
    expect(md).toContain("| flask | `otel.instrumentation.flask:FlaskInstrumentor` |");
    expect(md).toContain(
      "/data/python/packages/opentelemetry-instrumentation-flask/opentelemetry-instrumentation-flask-abc123.json"
    );
    expect(md).toContain("/python/instrumentation/opentelemetry-instrumentation-flask");
  });

  it("preserves unknown metrics support as not specified", () => {
    const md = buildPythonInstrumentationPage(
      { name: "opentelemetry-instrumentation-example", supports_metrics: null },
      "1.0.0",
      "/data/python/packages/example/example-hash.json"
    );
    expect(md).toContain("- **Metrics support**: Not specified");
    expect(md).toContain("- **Semantic convention status**: Not specified");
  });
});

describe("agent docs: signal facets", () => {
  it("unions a Collector component's signals across stability levels", () => {
    expect(
      collectorSignals({
        status: { stability: { beta: ["logs", "metrics", "traces"], development: ["profiles"] } },
      })
    ).toEqual(["logs", "metrics", "profiles", "traces"]);
  });

  it("returns no Collector signals when stability is absent or malformed", () => {
    expect(collectorSignals({})).toEqual([]);
    expect(collectorSignals({ status: { stability: "beta" } })).toEqual([]);
    // A malformed level contributes nothing rather than a non-signal entry.
    expect(
      collectorSignals({
        status: { stability: { beta: "logs", development: [1, null, "traces"] } },
      })
    ).toEqual(["traces"]);
  });

  it("reports the telemetry kinds a Java instrumentation emits", () => {
    expect(
      javaSignals({ telemetry: [{ when: "default", spans: [{ span_kind: "CLIENT" }] }] })
    ).toEqual(["spans"]);
    expect(
      javaSignals({
        telemetry: [
          { when: "default", metrics: [{ name: "a" }] },
          { when: "opt-in", spans: [{ span_kind: "SERVER" }] },
        ],
      })
    ).toEqual(["metrics", "spans"]);
    expect(javaSignals({ telemetry: [{ when: "default", metrics: [], spans: [] }] })).toEqual([]);
  });
});

describe("agent docs: static route pages", () => {
  const semconv = "/agent/semantic-conventions/index.md";

  it("points the semantic-convention routes at the history index", () => {
    for (const route of ["/semantic-conventions", "/semantic-conventions/timeline"]) {
      expect(buildStaticRoutePage("Title", "Description", route)).toContain(`(${semconv})`);
    }
  });

  it("matches only the exact route or its children, not a similarly prefixed path", () => {
    for (const route of ["/semantic-conventions-foo", "/semantic-conventionsx"]) {
      expect(buildStaticRoutePage("Title", "Description", route)).not.toContain(semconv);
    }
  });

  it("leaves other routes' links unchanged", () => {
    const page = buildStaticRoutePage("Title", "Description", "/collector");
    expect(page).not.toContain(semconv);
    expect(page).toContain("(/agent/collector/index.md)");
    expect(page).toContain("(/agent/javaagent/index.md)");
  });
});

describe("agent docs: JavaScript package pages", () => {
  const browserEntry = {
    name: "browser-instrumentation",
    npm_package: "@opentelemetry/browser-instrumentation",
    description: "OpenTelemetry browser instrumentations.",
    in_auto_instrumentations_node: false,
    platform: "browser",
    version: "0.13.0",
    releases: [
      { version: "0.13.0", hash: "aaaaaaaaaaaa" },
      { version: "0.2.0", hash: "bbbbbbbbbbbb" },
    ],
    conformance: {
      hash: "6b2325116363",
      registry_ref: "v1.45.0",
      scenario_classes: ["console", "web_vitals"],
      summary: { findings: 5, required: { declared: 4, emitted: 4 } },
    },
  };
  const browserPkg = {
    name: "browser-instrumentation",
    npm_package: "@opentelemetry/browser-instrumentation",
    repository: "open-telemetry/opentelemetry-browser",
    source_path: "packages/instrumentation",
    platform: "browser",
    modules: [
      {
        name: "web-vitals",
        import_path: "@opentelemetry/browser-instrumentation/experimental/web-vitals",
        source_path: "packages/instrumentation/src/web-vitals",
        scope_name: "@opentelemetry/browser-instrumentation/web-vitals",
      },
    ],
  };

  it("renders modules, releases and the unversioned conformance summary", () => {
    const md = buildJavascriptPackagePage(
      browserEntry,
      browserPkg,
      "/data/javascript/packages/browser-instrumentation/browser-instrumentation-aaaaaaaaaaaa.json"
    );
    expect(md).toContain("# @opentelemetry/browser-instrumentation");
    expect(md).toContain("<!-- llms-txt-link: /llms.txt -->");
    expect(md).toContain("- **Releases**: `0.13.0`, `0.2.0`");
    expect(md).toContain(
      "- **Repository**: [open-telemetry/opentelemetry-browser](https://github.com/open-telemetry/opentelemetry-browser)"
    );
    expect(md).toContain(
      "| `web-vitals` | `@opentelemetry/browser-instrumentation/experimental/web-vitals` | `packages/instrumentation/src/web-vitals` | `@opentelemetry/browser-instrumentation/web-vitals` |"
    );
    expect(md).toContain("## Browser Conformance");
    expect(md).toContain("It is not tied to a package release.");
    expect(md).toContain("| Required | 4 | 4 |");
    expect(md).toContain(
      "/data/javascript/conformance/browser-instrumentation/browser-instrumentation-6b2325116363.json"
    );
    expect(md).toContain(
      "- **Explore**: [/javascript/instrumentation/browser-instrumentation](/javascript/instrumentation/browser-instrumentation)"
    );
  });

  it("links catalogued related packages to their page and drops unsafe URLs", () => {
    const md = buildJavascriptPackagePage(
      {
        name: "instrumentation-browser-navigation",
        npm_package: "@opentelemetry/instrumentation-browser-navigation",
        releases: [{ version: "0.20.0", hash: "ccc" }],
        related: [
          {
            npm_package: "@opentelemetry/browser-instrumentation",
            import_path: "@opentelemetry/browser-instrumentation/experimental/navigation",
            reference_url: "https://github.com/open-telemetry/opentelemetry-browser/issues/238",
            source_url: "javascript:alert(1)",
            note: "Successor for browser navigation instrumentation.",
          },
        ],
      },
      { name: "instrumentation-browser-navigation", repository: "not a repo" },
      "/data/x.json",
      new Map([["@opentelemetry/browser-instrumentation", "browser-instrumentation"]])
    );
    expect(md).toContain(
      "- [@opentelemetry/browser-instrumentation](/javascript/instrumentation/browser-instrumentation)"
    );
    expect(md).toContain(
      "[Reference](https://github.com/open-telemetry/opentelemetry-browser/issues/238)"
    );
    expect(md).not.toContain("javascript:");
    expect(md).toContain("- **Repository**: `not a repo`");
  });

  it.each(["valid", "wrong hash", "missing schema version", "fractional schema version"] as const)(
    "publishes the conformance section only for a valid report (%s)",
    async (variant) => {
      vi.stubGlobal("crypto", webcrypto);
      const root = await mkdtemp(join(tmpdir(), "js-agent-conformance-"));
      try {
        const publicPath = join(root, "public");
        const dataDir = join(publicPath, "data/javascript");
        const pkgDir = join(dataDir, "packages/browser-instrumentation");
        const conformanceDir = join(dataDir, "conformance/browser-instrumentation");
        await mkdir(pkgDir, { recursive: true });
        await mkdir(conformanceDir, { recursive: true });
        const source = {
          revision: "a".repeat(40),
          repository: "open-telemetry/semantic-conventions-conformance",
          report_path: "docs/data/conformance.json",
          schema_version: 1,
          digest: `sha256:${"b".repeat(64)}`,
        };
        const report = {
          name: browserEntry.name,
          npm_package: browserEntry.npm_package,
          package_version: null,
          source,
          registry: {
            repository: "open-telemetry/semantic-conventions",
            ref: browserEntry.conformance.registry_ref,
          },
          target: {
            id: "browser/js/chrome/browser-instrumentation",
            path: "scenarios/browser/js/chrome/browser-instrumentation",
            domain: "browser",
            language: "js",
            instrumented_library: "chrome",
            runner: "chrome",
            scenario_classes: browserEntry.conformance.scenario_classes,
            summary: browserEntry.conformance.summary,
            signals: [],
            findings: Array.from({ length: 5 }, () => ({
              id: "missing_attribute",
              message: "Café 🧪",
              context: {
                "10": "ten",
                "2": "two",
                "🧪": "astral",
                "\ue000": "BMP",
                numbers: "PYTHON_NUMBER_TOKENS",
              },
            })),
          },
        };
        // These are the Python content_hash values of each matching report variant.
        let hash = "6543464fa688";
        if (variant === "wrong hash") report.target.findings[0].message = "Changed";
        if (variant === "missing schema version") {
          Reflect.deleteProperty(source, "schema_version");
          hash = "08048d741927";
        }
        if (variant === "fractional schema version") {
          source.schema_version = 1.5;
          hash = "9ca17c3ae166";
        }
        const entry = {
          ...browserEntry,
          releases: browserEntry.releases.slice(0, 1),
          conformance: { ...browserEntry.conformance, hash },
        };
        await writeFile(
          join(dataDir, "index.json"),
          JSON.stringify({ ecosystem: "javascript", packages: [entry] })
        );
        await writeFile(
          join(pkgDir, "browser-instrumentation-aaaaaaaaaaaa.json"),
          JSON.stringify(browserPkg)
        );
        await writeFile(
          join(conformanceDir, `browser-instrumentation-${hash}.json`),
          JSON.stringify(report, null, 2).replaceAll(
            '"PYTHON_NUMBER_TOKENS"',
            "[1.0, -0.0, 1e-07, 9007199254740993]"
          )
        );
        const outDir = join(root, "out");
        await generateJavascriptPages(publicPath, outDir, true);
        const md = await readFile(
          join(outDir, "javascript/instrumentation/browser-instrumentation.md"),
          "utf-8"
        );
        expect(md).toContain("# @opentelemetry/browser-instrumentation");
        expect(md.includes("## Browser Conformance")).toBe(variant === "valid");
      } finally {
        vi.unstubAllGlobals();
        await rm(root, { recursive: true, force: true });
      }
    }
  );

  it("writes pages only when the JavaScript catalogue is enabled", async () => {
    const root = await mkdtemp(join(tmpdir(), "js-agent-docs-"));
    try {
      const publicPath = join(root, "public");
      const pkgDir = join(publicPath, "data/javascript/packages/browser-instrumentation");
      await mkdir(pkgDir, { recursive: true });
      await writeFile(
        join(publicPath, "data/javascript/index.json"),
        JSON.stringify({ ecosystem: "javascript", packages: [browserEntry] })
      );
      await writeFile(
        join(pkgDir, "browser-instrumentation-aaaaaaaaaaaa.json"),
        JSON.stringify(browserPkg)
      );

      await writeFile(
        join(pkgDir, "browser-instrumentation-bbbbbbbbbbbb.json"),
        JSON.stringify({ ...browserPkg, description: "Older release" })
      );
      const disabledOut = join(root, "disabled");
      expect(await generateJavascriptPages(publicPath, disabledOut, false)).toEqual([]);
      await expect(readdir(disabledOut)).rejects.toThrow();

      const enabledOut = join(root, "enabled");
      expect(await generateJavascriptPages(publicPath, enabledOut, true)).toEqual([
        {
          label: "@opentelemetry/browser-instrumentation",
          pageUrl: "/javascript/instrumentation/browser-instrumentation",
        },
      ]);
      const md = await readFile(
        join(enabledOut, "javascript/instrumentation/browser-instrumentation.md"),
        "utf-8"
      );
      expect(md).toContain("# @opentelemetry/browser-instrumentation");
      expect(md).not.toContain("## Browser Conformance");
      const earlier = await readFile(
        join(enabledOut, "javascript/instrumentation/browser-instrumentation/0.2.0.md"),
        "utf-8"
      );
      expect(earlier).toContain("Older release");
      expect(earlier).toContain("browser-instrumentation-bbbbbbbbbbbb.json");
      expect(earlier).not.toContain("browser-instrumentation-aaaaaaaaaaaa.json");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
