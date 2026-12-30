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
  dockerPullCommand,
  GENERIC_DISTRIBUTION_DOCS_URL,
  getDistributionInfo,
} from "./collector-distributions";

describe("getDistributionInfo", () => {
  it.each([
    ["core", "core", "otel/opentelemetry-collector"],
    ["contrib", "contrib", "otel/opentelemetry-collector-contrib"],
    ["k8s", "k8s", "otel/opentelemetry-collector-k8s"],
    ["otlp", "otlp", "otel/opentelemetry-collector-otlp"],
    ["prometheus", "prometheus", "otel/opentelemetry-collector-prometheus"],
    ["ebpf-profiler", "ebpf-profiler", "otel/opentelemetry-collector-ebpf-profiler"],
  ])("maps %s to its image", (distribution, i18nKey, image) => {
    expect(getDistributionInfo(distribution)).toMatchObject({ i18nKey, image });
  });

  it("matches contrib and core by substring, case-insensitively", () => {
    expect(getDistributionInfo("Custom-Contrib").image).toBe(
      "otel/opentelemetry-collector-contrib"
    );
    expect(getDistributionInfo("CORE").image).toBe("otel/opentelemetry-collector");
  });

  it("falls back to the installation docs with no image for an unknown distribution", () => {
    expect(getDistributionInfo("my-distro")).toEqual({
      i18nKey: null,
      image: null,
      url: GENERIC_DISTRIBUTION_DOCS_URL,
    });
  });
});

describe("dockerPullCommand", () => {
  it("pulls the latest tag", () => {
    expect(dockerPullCommand("otel/opentelemetry-collector")).toBe(
      "docker pull otel/opentelemetry-collector:latest"
    );
  });
});
