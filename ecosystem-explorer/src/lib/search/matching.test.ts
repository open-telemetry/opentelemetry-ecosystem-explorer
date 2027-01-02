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

import { describe, expect, it } from "vite-plus/test";

import { isPathKeyword, matchesSearch, sortResults } from "./matching";

describe("isPathKeyword", () => {
  it("compares keyword paths case-insensitively", () => {
    expect(
      isPathKeyword("/Java-Agent/Instrumentation/Kafka", "/java-agent/instrumentation/kafka")
    ).toBe(true);
    expect(isPathKeyword("kafka", "/java-agent/instrumentation/kafka")).toBe(false);
  });
});

describe("matchesSearch", () => {
  it("matches text across multiple fields case-insensitively", () => {
    expect(matchesSearch("Kafka", "Kafka Client", "Messaging instrumentation")).toBe(true);
    expect(matchesSearch("kafka-client", "Kafka Client", "Messaging instrumentation")).toBe(false);
    expect(matchesSearch("", "Anything", "Else")).toBe(true);
  });

  it("matches every term in a multiword query across searchable fields", () => {
    expect(
      matchesSearch("redis instrumentation", "Jedis", "Redis client", "Java instrumentation")
    ).toBe(true);
    expect(matchesSearch("redis instrumentation", "Jedis", "Redis client", "Java agent")).toBe(
      false
    );
  });

  it("preserves exact phrase and single-term matching", () => {
    expect(matchesSearch("redis instrumentation", "Redis instrumentation for Java")).toBe(true);
    expect(matchesSearch("redis", "Jedis", "Redis client")).toBe(true);
    expect(matchesSearch("instrumentation", "Redis client", "Java instrumentation")).toBe(true);
  });

  it("sorts unmatched results after split-term matches and alphabetically among themselves", () => {
    const results = [
      { title: "Zebra", description: "No matching terms", path: "/zebra", type: "page" as const },
      {
        title: "Jedis",
        description: "Redis client",
        path: "/jedis",
        type: "item" as const,
        keywords: ["Java instrumentation"],
      },
      { title: "Alpha", description: "No matching terms", path: "/alpha", type: "page" as const },
    ];

    expect(sortResults(results, "redis instrumentation").map((result) => result.title)).toEqual([
      "Jedis",
      "Alpha",
      "Zebra",
    ]);
  });

  it("does not use path-only terms to rank split-term matches", () => {
    const pathOnly = {
      title: "Jedis",
      description: "Jedis database instrumentation",
      path: "/java-agent/instrumentation/jedis?version=1.0.0",
      type: "item" as const,
      keywords: ["/java-agent/instrumentation/jedis?version=1.0.0"],
    };
    const contentMatch = {
      title: "Java version compatibility",
      description: "Supported Java versions",
      path: "/docs/java-versions",
      type: "page" as const,
    };

    expect(
      sortResults([pathOnly, contentMatch], "java version").map((result) => result.title)
    ).toEqual(["Java version compatibility", "Jedis"]);
  });
});

describe("sortResults", () => {
  it("ranks by how closely the title matches, then by description, keyword and split terms", () => {
    const result = (title: string, description = "", keywords: string[] = []) => ({
      title,
      description,
      keywords,
      path: `/${title}`,
      type: "item" as const,
    });
    const results = [
      result("A receiver that accepts OTLP"),
      result("B", "", ["otlp receiver"]),
      result("C", "Extends the OTLP receiver"),
      result("D OTLP Receiver"),
      result("OTLP Receiver"),
      result("OTLP Receiver Extras"),
    ];

    expect(sortResults(results, "otlp receiver").map(({ title }) => title)).toEqual([
      "OTLP Receiver",
      "OTLP Receiver Extras",
      "D OTLP Receiver",
      "C",
      "B",
      "A receiver that accepts OTLP",
    ]);
  });
});
