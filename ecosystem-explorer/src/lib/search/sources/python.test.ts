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

import { describe, expect, it, vi } from "vite-plus/test";

import { loadIndex } from "@/lib/api/python-data";
import type { PythonIndexPackage } from "@/types/python";
import { pythonSearchSource, toPythonResult } from "./python";

vi.mock("@/lib/api/python-data", () => ({
  loadIndex: vi.fn(),
}));

function makePackage(overrides: Partial<PythonIndexPackage> = {}): PythonIndexPackage {
  return {
    name: "opentelemetry-instrumentation-flask",
    display_name: "Flask",
    description: "Flask instrumentation for OpenTelemetry",
    supports_metrics: true,
    semantic_convention_status: "migration",
    version: "0.66b2",
    releases: [{ version: "0.66b2", hash: "aaaaaaaaaaaa" }],
    ...overrides,
  };
}

describe("toPythonResult", () => {
  it("maps a package to a python search result linking to its latest release", () => {
    const result = toPythonResult(makePackage());

    expect(result).toMatchObject({
      title: "Flask",
      description: "Flask instrumentation for OpenTelemetry",
      path: "/python/instrumentation/opentelemetry-instrumentation-flask",
      type: "item",
      ecosystem: "python",
      facets: [],
      version: "0.66b2",
    });
    expect(result.keywords).toEqual(["opentelemetry-instrumentation-flask", "Flask", "python"]);
  });

  it("falls back to the package name when the display name is missing or blank", () => {
    expect(toPythonResult(makePackage({ display_name: undefined })).title).toBe(
      "opentelemetry-instrumentation-flask"
    );
    expect(toPythonResult(makePackage({ display_name: "  " })).title).toBe(
      "opentelemetry-instrumentation-flask"
    );
  });

  it("leaves the description empty when the package has none, for the search box to translate", () => {
    expect(toPythonResult(makePackage({ description: null })).description).toBe("");
    expect(toPythonResult(makePackage({ description: "  " })).description).toBe("");
  });
});

describe("pythonSearchSource", () => {
  it("turns every package in the index into a result from one fetch", async () => {
    vi.mocked(loadIndex).mockResolvedValue({
      ecosystem: "python",
      packages: [
        makePackage(),
        makePackage({ name: "opentelemetry-instrumentation-click", display_name: "click" }),
      ],
    });

    const results = await pythonSearchSource.load();

    expect(results.map((result) => result.title)).toEqual(["Flask", "click"]);
    expect(loadIndex).toHaveBeenCalledTimes(1);
  });
});
