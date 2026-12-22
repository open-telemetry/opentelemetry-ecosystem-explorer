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
import { OTLP, RACK, SDK, rubyIndex } from "@/test/ruby-fixtures";
import { countTypes, filterGems, parseFilters, releasePath, serializeFilters } from "./catalogue";

const parse = (query: string) => parseFilters(new URLSearchParams(query));
const names = (query: string) => filterGems(rubyIndex.packages, parse(query)).map((g) => g.name);

describe("filters in the URL", () => {
  it("reads comma-separated and repeated types, dropping unknown ones", () => {
    expect(parse("type=SDK,bogus&type=exporter").types).toEqual(["exporter", "sdk"]);
    expect(parse("density=bogus").density).toBe("compact");
  });

  it("round-trips and leaves out defaults", () => {
    expect(serializeFilters(parse("")).toString()).toBe("");
    const filters = parse("q=rack&type=sdk,exporter&density=table");
    expect(parseFilters(serializeFilters(filters))).toEqual(filters);
  });
});

describe("filterGems", () => {
  it("sorts by name", () => {
    expect(names("")).toEqual([OTLP, RACK, SDK]);
  });

  it("matches any selected type and the search text", () => {
    expect(names("type=sdk,exporter")).toEqual([OTLP, SDK]);
    expect(names("q=TRACING")).toEqual([SDK]);
    expect(names("q=tracing&type=exporter")).toEqual([]);
  });
});

it("counts gems per type, including types with none", () => {
  expect(countTypes(rubyIndex.packages)).toMatchObject({ sdk: 1, exporter: 1, sampler: 0 });
});

it("gives the latest release a path without a version", () => {
  const sdk = rubyIndex.packages[0];
  expect(releasePath(sdk, "1.14.0")).toBe(`/ruby/components/${SDK}`);
  expect(releasePath(sdk, "1.13.0")).toBe(`/ruby/components/${SDK}?version=1.13.0`);
});
