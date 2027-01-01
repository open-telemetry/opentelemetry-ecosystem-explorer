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

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/api/javaagent-data", () => ({
  loadVersions: vi.fn(),
  loadIndex: vi.fn(),
}));

vi.mock("@/lib/api/collector-data", () => ({
  loadVersions: vi.fn(),
  loadIndex: vi.fn(),
}));

vi.mock("@/lib/api/python-data", () => ({
  loadIndex: vi.fn(),
}));

describe("search (orchestration)", () => {
  beforeEach(async () => {
    vi.resetModules();
    // Healthy and empty unless a test says otherwise, so the other sources stay the focus.
    const pythonData = await import("@/lib/api/python-data");
    vi.mocked(pythonData.loadIndex).mockResolvedValue({ ecosystem: "python", packages: [] });
  });

  it("composes pages, instrumentations, collector components, and Python packages into one ranked index", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");
    const pythonData = await import("@/lib/api/python-data");

    vi.mocked(pythonData.loadIndex).mockResolvedValue({
      ecosystem: "python",
      packages: [
        {
          name: "opentelemetry-instrumentation-flask",
          display_name: "Flask",
          description: "Flask instrumentation for OpenTelemetry",
          supports_metrics: true,
          semantic_convention_status: "migration",
          version: "0.66b2",
          releases: [{ version: "0.66b2", hash: "aaaaaaaaaaaa" }],
        },
      ],
    });

    vi.mocked(javaagentData.loadVersions).mockResolvedValue({
      versions: [{ version: "1.2.3", is_latest: true }],
    });
    vi.mocked(javaagentData.loadIndex).mockResolvedValue({
      ecosystem: "javaagent",
      components: [
        {
          name: "kafka-client",
          display_name: "Kafka Client",
          description: "Messaging instrumentation for Kafka",
          search_terms: ["Messaging instrumentation for Kafka"],
        },
        {
          name: "jedis",
          display_name: "Jedis",
          description: "Redis client instrumentation",
          search_terms: ["Java Agent support"],
        },
      ],
    });

    vi.mocked(collectorData.loadVersions).mockResolvedValue({
      versions: [{ version: "2.0.0", is_latest: true }],
    });
    vi.mocked(collectorData.loadIndex).mockResolvedValue({
      ecosystem: "collector",
      taxonomy: { distributions: ["core"], types: ["receiver"] },
      components: [
        {
          id: "core-receiver-otlp",
          name: "otlp",
          distribution: "core",
          type: "receiver",
          display_name: "OTLP Receiver",
          description: "Receives telemetry over OTLP",
          stability: "stable",
        },
        {
          id: "contrib-redisreceiver",
          name: "redisreceiver",
          distribution: "contrib",
          type: "receiver",
          display_name: "Redis Receiver",
          description: "Collects metrics from Redis",
          stability: "beta",
        },
      ],
    });

    const { search } = await import("./search-index");

    // Java Agent source flows through end-to-end.
    const javaAgentResults = await search("kafka");
    expect(javaAgentResults[0]).toMatchObject({
      title: "Kafka Client",
      path: "/java-agent/instrumentation/kafka-client?version=1.2.3",
      type: "item",
      ecosystem: "java-agent",
      version: "1.2.3",
    });

    const multiwordResults = await search("redis instrumentation");
    expect(multiwordResults[0]).toMatchObject({
      title: "Jedis",
      ecosystem: "java-agent",
      version: "1.2.3",
    });
    expect(multiwordResults.some((result) => result.title === "Redis Receiver")).toBe(false);

    const redisResults = await search("redis");
    expect(redisResults).toContainEqual(
      expect.objectContaining({
        title: "Redis Receiver",
        ecosystem: "collector",
        path: "/collector/components/contrib/redisreceiver?version=2.0.0",
      })
    );

    // The instrumentation path itself is searchable via its keywords.
    const pathQuery = "/java-agent/instrumentation/kafka-client?version=1.2.3";
    const pathResults = await search(pathQuery);
    expect(pathResults[0]).toMatchObject({ title: "Kafka Client", path: pathQuery, type: "item" });

    const javaVersionResults = await search("java version");
    expect(javaVersionResults.filter((result) => result.ecosystem === "java-agent")).toEqual([]);

    // Collector source flows through end-to-end, facet and stability intact.
    const collectorResults = await search("otlp");
    expect(collectorResults[0]).toMatchObject({
      title: "OTLP Receiver",
      path: "/collector/components/core/otlp?version=2.0.0",
      type: "item",
      ecosystem: "collector",
      facets: ["receiver"],
      stability: "stable",
      version: "2.0.0",
    });

    // Python source flows through end-to-end, by display name, package name and ecosystem.
    for (const query of ["flask", "instrumentation-flask", "python"]) {
      expect(await search(query)).toContainEqual(
        expect.objectContaining({
          title: "Flask",
          path: "/python/instrumentation/opentelemetry-instrumentation-flask",
          type: "item",
          ecosystem: "python",
          version: "0.66b2",
        })
      );
    }

    // The static page surface is always present.
    const pageResults = await search("collector");
    expect(pageResults.find((result) => result.path === "/collector")).toMatchObject({
      ecosystem: "page",
      type: "page",
    });
  });

  it("returns each ecosystem's list page for the ecosystem's own name", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");
    vi.mocked(javaagentData.loadVersions).mockRejectedValue(new Error("ja down"));
    vi.mocked(collectorData.loadVersions).mockRejectedValue(new Error("col down"));

    const { search } = await import("./search-index");
    const expected: Array<[string, string]> = [
      ["python", "/python/instrumentation"],
      ["javascript", "/javascript/instrumentation"],
      ["semantic conventions", "/semantic-conventions"],
    ];
    for (const [query, path] of expected) {
      const results = await search(query);
      expect(results.map((result) => result.path)).toContain(path);
    }
  });

  it("returns an empty array for blank queries", async () => {
    const { search } = await import("./search-index");
    expect(await search("")).toEqual([]);
    expect(await search("   ")).toEqual([]);
  });

  it("still serves the page surface when every data source fails", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");

    vi.mocked(javaagentData.loadVersions).mockRejectedValue(new Error("ja down"));
    vi.mocked(collectorData.loadVersions).mockRejectedValue(new Error("col down"));

    const { search } = await import("./search-index");
    const results = await search("collector");
    // The hardcoded page entries always remain available.
    expect(results.some((result) => result.path === "/collector")).toBe(true);
  });

  it("rejects when one source fails and nothing matches, but still returns matches", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");

    vi.mocked(javaagentData.loadVersions).mockResolvedValue({
      versions: [{ version: "1.2.3", is_latest: true }],
    });
    vi.mocked(javaagentData.loadIndex).mockResolvedValue({
      ecosystem: "javaagent",
      components: [],
    });
    vi.mocked(collectorData.loadVersions).mockRejectedValue(new Error("col down"));

    const { search } = await import("./search-index");
    await expect(search("otlp")).rejects.toThrow();

    const results = await search("collector");
    expect(results.some((result) => result.path === "/collector")).toBe(true);
  });

  it("rejects when every data source fails and the query matches no page", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");
    const pythonData = await import("@/lib/api/python-data");

    vi.mocked(javaagentData.loadVersions).mockRejectedValue(new Error("ja down"));
    vi.mocked(collectorData.loadVersions).mockRejectedValue(new Error("col down"));
    vi.mocked(pythonData.loadIndex).mockRejectedValue(new Error("py down"));

    const { search } = await import("./search-index");
    await expect(search("otlp")).rejects.toThrow();
  });

  it("returns an empty array when every source loads and nothing matches", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");

    vi.mocked(javaagentData.loadVersions).mockResolvedValue({
      versions: [{ version: "1.2.3", is_latest: true }],
    });
    vi.mocked(javaagentData.loadIndex).mockResolvedValue({
      ecosystem: "javaagent",
      components: [],
    });
    vi.mocked(collectorData.loadVersions).mockResolvedValue({
      versions: [{ version: "2.0.0", is_latest: true }],
    });
    vi.mocked(collectorData.loadIndex).mockResolvedValue({
      ecosystem: "collector",
      taxonomy: { distributions: [], types: [] },
      components: [],
    });

    const { search } = await import("./search-index");
    expect(await search("zzqq")).toEqual([]);
  });

  it("does not cache a partial failure — the next search retries the failed source", async () => {
    const javaagentData = await import("@/lib/api/javaagent-data");
    const collectorData = await import("@/lib/api/collector-data");

    // Collector stays healthy throughout (empty index keeps the assertion focused).
    vi.mocked(collectorData.loadVersions).mockResolvedValue({
      versions: [{ version: "2.0.0", is_latest: true }],
    });
    vi.mocked(collectorData.loadIndex).mockResolvedValue({
      ecosystem: "collector",
      taxonomy: { distributions: [], types: [] },
      components: [],
    });

    // Java Agent fails on the first build, then recovers.
    vi.mocked(javaagentData.loadVersions)
      .mockRejectedValueOnce(new Error("ja down"))
      .mockResolvedValue({ versions: [{ version: "1.2.3", is_latest: true }] });
    vi.mocked(javaagentData.loadIndex).mockResolvedValue({
      ecosystem: "javaagent",
      components: [
        {
          name: "kafka-client",
          display_name: "Kafka Client",
          description: "Messaging instrumentation for Kafka",
          search_terms: ["Messaging instrumentation for Kafka"],
        },
      ],
    });

    const { search } = await import("./search-index");

    // First query builds with Java Agent down → no kafka result, so it rejects; cache dropped.
    await expect(search("kafka")).rejects.toThrow();

    // Second query rebuilds (cache was not poisoned) and now finds kafka.
    const recovered = await search("kafka");
    expect(recovered[0]).toMatchObject({ title: "Kafka Client", ecosystem: "java-agent" });
  });
});
