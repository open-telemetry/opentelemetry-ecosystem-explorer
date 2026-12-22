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
import { gemLinks, installCommand } from "./ruby-links";

const gem = {
  name: "opentelemetry-instrumentation-rack",
  repository: "open-telemetry/opentelemetry-ruby-contrib",
  source_path: "instrumentation/rack",
};

describe("gemLinks", () => {
  it("pins every link to the release", () => {
    expect(gemLinks(gem, "0.30.0")).toEqual({
      source:
        "https://github.com/open-telemetry/opentelemetry-ruby-contrib/tree/opentelemetry-instrumentation-rack/v0.30.0/instrumentation/rack",
      docs: "https://rubydoc.info/gems/opentelemetry-instrumentation-rack/0.30.0",
      rubygems: "https://rubygems.org/gems/opentelemetry-instrumentation-rack/versions/0.30.0",
    });
  });

  it.each([
    { repository: undefined },
    { source_path: undefined },
    { repository: "https://evil.example/x" },
    { source_path: "../../other" },
    { source_path: "a//b" },
  ])("has no source link for %o", (patch) => {
    expect(gemLinks({ ...gem, ...patch }, "0.30.0").source).toBeNull();
  });
});

describe("installCommand", () => {
  it("pins only older releases", () => {
    expect(installCommand("opentelemetry-sdk", "1.14.0", "1.14.0")).toBe(
      "bundle add opentelemetry-sdk"
    );
    expect(installCommand("opentelemetry-sdk", "1.13.0", "1.14.0")).toBe(
      'bundle add opentelemetry-sdk --version "1.13.0"'
    );
  });
});
