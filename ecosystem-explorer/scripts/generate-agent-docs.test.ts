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
import { describe, it, expect } from "vite-plus/test";
// @ts-expect-error -- untyped build script, imported for its pure page builders.
import {
  buildJavaInstrumentationPage,
  buildCollectorComponentPage,
  buildPythonInstrumentationPage,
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

it("publishes external module pins, source links, and missing metadata to agents", () => {
  const url = "https://pkg.go.dev/go.example.org/receiver@v0.3.0#section-sourcefiles";
  const md = buildCollectorComponentPage(
    {
      id: "external-test",
      name: "test",
      distribution: "external",
      type: "receiver",
      module: "go.example.org/receiver",
      module_versions: { prometheus: "v0.3.0" },
      source_urls: { "v0.3.0": url },
      metadata_available: false,
    },
    "/data/test.json"
  );
  expect(md).toContain("go.example.org/receiver");
  expect(md).toContain("**prometheus module version**: `v0.3.0`");
  expect(md).toContain(url);
  expect(md).toContain("signal support and stability are unknown");
});
