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
import type { VersionsIndex } from "@/types/collector";
import { resolveLambdaLayer } from "./lambda-layer";

const versions: VersionsIndex = {
  distributions: { lambda: { latest: "0.167.0" } },
  versions: [
    { version: "0.168.0", is_latest: true },
    {
      version: "0.167.0",
      is_latest: false,
      distribution_releases: { lambda: ["0.26.1", "0.26.0"] },
    },
    {
      version: "0.163.0",
      is_latest: false,
      distribution_releases: { lambda: ["0.25.0-SNAPSHOT"] },
    },
  ],
};

describe("resolveLambdaLayer", () => {
  it("defaults to the newest Collector release that has a layer", () => {
    expect(resolveLambdaLayer(versions)).toEqual({
      layerVersion: "0.26.1",
      collectorVersion: "0.167.0",
      isSnapshot: false,
    });
  });

  it("flags snapshots", () => {
    expect(resolveLambdaLayer(versions, "0.163.0")?.isSnapshot).toBe(true);
  });

  it("returns null when no layer was built from the release", () => {
    expect(resolveLambdaLayer(versions, "0.168.0")).toBeNull();
    expect(resolveLambdaLayer(null)).toBeNull();
  });
});
