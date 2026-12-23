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
import {
  activeStaticRouteMeta,
  clampDescription,
  collectorDetailPath,
  instrumentationDetailPath,
  javascriptDetailPath,
  pythonInstrumentationDetailPath,
  deriveCollectorDiffMeta,
  deriveCollectorMeta,
  deriveInstrumentationMeta,
  deriveJavascriptMeta,
  derivePythonPackageMeta,
  STATIC_ROUTE_META,
} from "./derive";

describe("clampDescription", () => {
  it("returns empty string for nullish/blank input", () => {
    expect(clampDescription(null)).toBe("");
    expect(clampDescription(undefined)).toBe("");
    expect(clampDescription("   ")).toBe("");
  });

  it("strips HTML and markdown and collapses whitespace", () => {
    const input = "See <b>the</b> [docs](https://x.io) for `config`\n\n## Heading  *emphasis*";
    expect(clampDescription(input)).toBe("See the docs for config Heading emphasis");
  });

  it("clamps long text at a word boundary with an ellipsis", () => {
    const long = "word ".repeat(60).trim();
    const result = clampDescription(long, 40);
    expect(result.length).toBeLessThanOrEqual(40);
    expect(result.endsWith("…")).toBe(true);
    expect(result).not.toContain("wor…"); // clamped on a boundary, not mid-word
  });

  it("leaves short text untouched", () => {
    expect(clampDescription("Short and sweet.")).toBe("Short and sweet.");
  });
});

describe("canonical path builders", () => {
  it("builds a version-less Collector detail path", () => {
    expect(collectorDetailPath({ distribution: "contrib", name: "kafkareceiver" })).toBe(
      "/collector/components/contrib/kafkareceiver"
    );
  });

  it("builds a version-less instrumentation detail path", () => {
    expect(instrumentationDetailPath({ name: "kafka-clients-0.11" })).toBe(
      "/java-agent/instrumentation/kafka-clients-0.11"
    );
  });

  it("builds an encoded Python package detail path", () => {
    expect(pythonInstrumentationDetailPath({ name: "opentelemetry-instrumentation-flask" })).toBe(
      "/python/instrumentation/opentelemetry-instrumentation-flask"
    );
    expect(pythonInstrumentationDetailPath({ name: "package/name" })).toBe(
      "/python/instrumentation/package%2Fname"
    );
  });
});

describe("deriveCollectorMeta", () => {
  it("uses the display name and real description when present", () => {
    const meta = deriveCollectorMeta({
      id: "contrib-otlpreceiver",
      name: "otlpreceiver",
      distribution: "contrib",
      display_name: "OTLP Receiver",
      description: "Receives OTLP data.",
      type: "receiver",
      stability: "stable",
    });
    expect(meta.title).toBe("OTLP Receiver — OpenTelemetry Collector");
    expect(meta.description).toBe("Receives OTLP data.");
  });

  it("falls back to a templated description and the name when metadata is sparse", () => {
    const meta = deriveCollectorMeta({
      id: "core-xconnector",
      name: "xconnector",
      distribution: "core",
      display_name: null,
      description: null,
      type: "connector",
      stability: "alpha",
    });
    expect(meta.title).toBe("xconnector — OpenTelemetry Collector");
    expect(meta.description).toBe(
      "xconnector is a connector in the OpenTelemetry Collector core distribution (alpha)."
    );
  });
});

describe("deriveCollectorDiffMeta", () => {
  it("titles the comparison with the display name, falling back to the slug", () => {
    expect(deriveCollectorDiffMeta({ name: "otlp", display_name: "OTLP Receiver" }).title).toBe(
      "Compare OTLP Receiver versions — OpenTelemetry Collector"
    );
    expect(deriveCollectorDiffMeta({ name: "otlp", display_name: null }).title).toBe(
      "Compare otlp versions — OpenTelemetry Collector"
    );
  });
});

describe("deriveInstrumentationMeta", () => {
  it("uses the display name and description when present", () => {
    const meta = deriveInstrumentationMeta({
      name: "activej-http-6.0",
      display_name: "ActiveJ",
      description: "Enables HTTP server spans for ActiveJ.",
    });
    expect(meta.title).toBe("ActiveJ — OpenTelemetry Java Agent");
    expect(meta.description).toBe("Enables HTTP server spans for ActiveJ.");
  });

  describe("derivePythonPackageMeta", () => {
    it("uses the package name and a cleaned description", () => {
      expect(
        derivePythonPackageMeta({
          name: "opentelemetry-instrumentation-flask",
          description: "Flask instrumentation for OpenTelemetry.",
        })
      ).toEqual({
        title: "opentelemetry-instrumentation-flask — Python instrumentation",
        description: "Flask instrumentation for OpenTelemetry.",
      });
    });

    it("uses the display name in the title and the fallback description", () => {
      expect(
        derivePythonPackageMeta({
          name: "opentelemetry-instrumentation-flask",
          display_name: "Flask",
        })
      ).toEqual({
        title: "Flask — Python instrumentation",
        description: "Flask instrumentation package for OpenTelemetry Python.",
      });
    });

    it("falls back to the package name for a null or empty display name", () => {
      for (const display_name of [null, ""]) {
        expect(
          derivePythonPackageMeta({ name: "opentelemetry-instrumentation-flask", display_name })
            .title
        ).toBe("opentelemetry-instrumentation-flask — Python instrumentation");
      }
    });

    it("provides a description when package metadata is missing", () => {
      expect(derivePythonPackageMeta({ name: "opentelemetry-instrumentation-flask" })).toEqual({
        title: "opentelemetry-instrumentation-flask — Python instrumentation",
        description:
          "opentelemetry-instrumentation-flask instrumentation package for OpenTelemetry Python.",
      });
    });
  });

  it("falls back to a templated description and the name", () => {
    const meta = deriveInstrumentationMeta({ name: "some-lib-1.0" });
    expect(meta.title).toBe("some-lib-1.0 — OpenTelemetry Java Agent");
    expect(meta.description).toBe(
      "some-lib-1.0 auto-instrumentation for the OpenTelemetry Java agent."
    );
  });
});

describe("JavaScript package SEO", () => {
  it("builds a one-segment, version-less path from the unscoped registry name", () => {
    expect(javascriptDetailPath({ name: "instrumentation-express" })).toBe(
      "/javascript/instrumentation/instrumentation-express"
    );
    expect(javascriptDetailPath({ name: "instrumentation-socket.io" })).toBe(
      "/javascript/instrumentation/instrumentation-socket.io"
    );
    // A name can never add path segments.
    expect(javascriptDetailPath({ name: "a/b" })).toBe("/javascript/instrumentation/a%2Fb");
  });

  it("titles the page with the npm package name and cleans the description", () => {
    expect(
      deriveJavascriptMeta({
        name: "instrumentation-express",
        npm_package: "@opentelemetry/instrumentation-express",
        description: "OpenTelemetry instrumentation for `express` http web application framework",
      })
    ).toEqual({
      title: "@opentelemetry/instrumentation-express — OpenTelemetry JavaScript",
      description: "OpenTelemetry instrumentation for express http web application framework",
    });
  });

  it("falls back to the slug and a platform-aware description", () => {
    expect(
      deriveJavascriptMeta({ name: "browser-thing", npm_package: null, platform: "browser" })
    ).toEqual({
      title: "browser-thing — OpenTelemetry JavaScript",
      description: "browser-thing is an OpenTelemetry browser instrumentation package.",
    });
    expect(deriveJavascriptMeta({ name: "node-thing", description: "  " }).description).toBe(
      "node-thing is an OpenTelemetry JavaScript instrumentation package."
    );
  });
});

describe("STATIC_ROUTE_META", () => {
  it("covers the fixed routes with non-empty titles and descriptions", () => {
    for (const [pathname, meta] of Object.entries(STATIC_ROUTE_META)) {
      expect(pathname.startsWith("/")).toBe(true);
      expect(meta.title.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
    }
    expect(STATIC_ROUTE_META["/"]).toBeDefined();
    expect(activeStaticRouteMeta(false)["/javascript/instrumentation"]).toBeUndefined();
    expect(activeStaticRouteMeta(true)["/javascript/instrumentation"]).toBeDefined();
  });

  it("describes the Python instrumentation catalogue route", () => {
    const meta = STATIC_ROUTE_META["/python/instrumentation"];
    expect(meta.title).toContain("Python");
    expect(meta.description).toContain("Python");
    // Package detail routes are generated from the Python package index.
    expect(Object.keys(STATIC_ROUTE_META).filter((p) => p.startsWith("/python"))).toEqual([
      "/python/instrumentation",
    ]);
  });
});
