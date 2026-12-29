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
import type { TFunction } from "i18next";
import { describe, expect, it } from "vite-plus/test";
import type { SearchResult } from "@/lib/search";
import { searchResultDescription } from "./search-result-description";

const t = ((key: string) => key) as unknown as TFunction<"home">;

function describeResult(description?: string): string {
  return searchResultDescription({ description, ecosystem: "collector" } as SearchResult, t);
}

describe("searchResultDescription", () => {
  it("replaces every Markdown link with its text", () => {
    expect(
      describeResult(
        "Uses [Apache Arrow](https://example.com/arrow) and [OTLP]( https://example.com/otlp.md)."
      )
    ).toBe("Uses Apache Arrow and OTLP.");
  });

  it("handles a URL that contains parentheses", () => {
    expect(
      describeResult("Runs a [Redfish](https://en.wikipedia.org/wiki/Redfish_(specification)) API.")
    ).toBe("Runs a Redfish API.");
  });

  it("leaves text without links unchanged", () => {
    expect(describeResult("Sends requests to `targets` [beta] (optional).")).toBe(
      "Sends requests to `targets` [beta] (optional)."
    );
  });

  it("uses the translated fallback when there is no description", () => {
    expect(describeResult()).toBe("homeV1.search.fallbackDescriptions.collector");
  });
});
