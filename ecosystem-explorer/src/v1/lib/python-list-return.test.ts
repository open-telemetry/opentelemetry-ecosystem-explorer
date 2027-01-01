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
import { pythonListHref, pythonListReturnState } from "./python-list-return";

describe("python list return state", () => {
  it("round-trips the list filters through router state", () => {
    expect(pythonListHref(pythonListReturnState("?q=redis&metrics=supported"))).toBe(
      "/python/instrumentation?q=redis&metrics=supported"
    );
  });

  it.each([
    null,
    undefined,
    "?q=x",
    {},
    { pythonListSearch: "" },
    { pythonListSearch: "?" },
    { pythonListSearch: "//evil.example" },
    { pythonListSearch: "?q=x#frag" },
    { pythonListSearch: 42 },
    { javascriptListSearch: "?q=x" },
  ])("falls back to the full list for %j", (state) => {
    expect(pythonListHref(state)).toBe("/python/instrumentation");
  });
});
