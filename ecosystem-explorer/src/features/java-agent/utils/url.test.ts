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
import { buildSourceUrl, isSafeUrl } from "./url";

describe("isSafeUrl", () => {
  it("returns true for valid https URLs", () => {
    expect(isSafeUrl("https://opentelemetry.io")).toBe(true);
    expect(isSafeUrl("https://example.com/some/path?param=value#hash")).toBe(true);
  });

  it("returns true for valid http URLs", () => {
    expect(isSafeUrl("http://example.com")).toBe(true);
  });

  it("returns false for invalid URLs", () => {
    expect(isSafeUrl("not-a-url")).toBe(false);
    expect(isSafeUrl("")).toBe(false);
  });

  it("returns false for non-http/https protocols", () => {
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeUrl("ftp://example.com")).toBe(false);
  });
});

describe("buildSourceUrl", () => {
  it("resolves relative source paths under the Java instrumentation repository", () => {
    expect(buildSourceUrl("instrumentation/jdbc/JdbcInstrumentation.java")).toBe(
      "https://github.com/open-telemetry/opentelemetry-java-instrumentation/tree/main/instrumentation/jdbc/JdbcInstrumentation.java"
    );
  });

  it("preserves valid absolute HTTP(S) source URLs", () => {
    expect(buildSourceUrl("https://github.com/example/jdbc")).toBe(
      "https://github.com/example/jdbc"
    );
    expect(buildSourceUrl("http://example.com/source")).toBe("http://example.com/source");
  });

  it("rejects protocol-relative, absolute-path, and traversal inputs", () => {
    expect(buildSourceUrl("//example.com/source")).toBeNull();
    expect(buildSourceUrl("/source")).toBeNull();
    expect(buildSourceUrl("../source")).toBeNull();
    expect(buildSourceUrl("instrumentation/%2e%2e/source")).toBeNull();
    expect(buildSourceUrl("instrumentation/..?x")).toBeNull();
    expect(buildSourceUrl("instrumentation/..\n/source")).toBeNull();
    expect(buildSourceUrl("..?x")).toBeNull();
    expect(buildSourceUrl(" //example.com/source")).toBeNull();
  });

  it("rejects unsafe schemes", () => {
    expect(buildSourceUrl("javascript:alert(1)")).toBeNull();
    expect(buildSourceUrl("file:///etc/passwd")).toBeNull();
  });
});
