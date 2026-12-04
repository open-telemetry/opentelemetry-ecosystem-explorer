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
import { filterJavaDevValues } from "./java-dev-values";
import { supportsV3Preview, v3PreviewConfig, V3_PREVIEW_DECLARATIVE_NAME } from "./v3-preview";

describe("supportsV3Preview", () => {
  it.each([
    ["2.34.0", true],
    ["2.27.0", true],
    ["v2.27.0", true],
    ["2.26.1", false],
    ["1.33.0", false],
    ["3.0.0", false],
    ["3.1.0", false],
    ["", false],
  ])("%s -> %s", (version, expected) => {
    expect(supportsV3Preview(version)).toBe(expected);
  });
});

describe("v3PreviewConfig", () => {
  it("maps onto instrumentation/development.java.common.v3_preview", () => {
    const cfg = v3PreviewConfig("desc");
    expect(cfg.scope).toBe("common");
    expect(cfg.path).toEqual(["instrumentation/development", "java", "common", "v3_preview"]);
    expect(cfg.entry).toMatchObject({ type: "boolean", default: false, description: "desc" });
  });
});

describe("v3_preview and filterJavaDevValues", () => {
  const values = {
    "instrumentation/development": { java: { common: { v3_preview: true } } },
  };

  it("keeps the value when the name is allowlisted", () => {
    expect(filterJavaDevValues(values, new Set([V3_PREVIEW_DECLARATIVE_NAME]))).toBe(values);
  });

  it("drops the value when the name is not allowlisted", () => {
    expect(filterJavaDevValues(values, new Set())).toEqual({});
  });
});
