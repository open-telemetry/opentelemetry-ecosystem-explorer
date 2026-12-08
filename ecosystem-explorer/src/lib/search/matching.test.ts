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

import { matchesSearch } from "./matching";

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
});
