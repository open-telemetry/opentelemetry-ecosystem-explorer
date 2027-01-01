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
import {
  DEFAULT_FILTERS,
  activeFilterCount,
  filtersToHref,
  parseFilters,
  serializeFilters,
} from "./list-filters";

describe("listFilters", () => {
  it("parseFilters accepts every published distribution and drops unknown ones", () => {
    const parsed = parseFilters("?distribution=otlp,k8s,prometheus,ebpf-profiler,bogus");
    expect(parsed.distributions).toEqual(["ebpf-profiler", "k8s", "otlp", "prometheus"]);
  });

  it("parseFilters falls back to defaults when given an empty string", () => {
    expect(parseFilters("")).toEqual(DEFAULT_FILTERS);
  });

  it("parseFilters reads CSV-encoded multi-select facets (sorted to round-trip cleanly)", () => {
    const parsed = parseFilters(
      "?type=receiver,processor&signal=traces,metrics&stability=stable,beta&distribution=contrib"
    );
    expect(parsed.types).toEqual(["processor", "receiver"]);
    expect(parsed.signals).toEqual(["metrics", "traces"]);
    expect(parsed.stabilities).toEqual(["beta", "stable"]);
    expect(parsed.distributions).toEqual(["contrib"]);
  });

  it("parseFilters reads repeated params as well as CSV (?type=receiver&type=processor)", () => {
    const parsed = parseFilters("?type=receiver&type=processor&signal=traces&signal=logs");
    expect(parsed.types).toEqual(["processor", "receiver"]);
    expect(parsed.signals).toEqual(["logs", "traces"]);
  });

  it("parseFilters normalizes the release to a bare version", () => {
    expect(parseFilters("?version=%20v0.150.0%20").version).toBe("0.150.0");
    expect(parseFilters("?version=%20%20").version).toBeNull();
  });

  it("parseFilters drops unknown tokens silently", () => {
    const parsed = parseFilters("?type=receiver,unknown&signal=invalid");
    expect(parsed.types).toEqual(["receiver"]);
    expect(parsed.signals).toEqual([]);
  });

  it("parseFilters handles single-value params and falls back on bad enum values", () => {
    const parsed = parseFilters("?version=v0.150.0&q=kafka&sort=bogus&density=compact&page=3");
    expect(parsed.version).toBe("0.150.0");
    expect(parsed.q).toBe("kafka");
    expect(parsed.sort).toBe("name"); // fallback
    expect(parsed.density).toBe("compact");
    expect(parsed.page).toBe(3);
  });

  it("parseFilters accepts legacy ?search= as an alias for q", () => {
    expect(parseFilters("?search=otlp").q).toBe("otlp");
    expect(parseFilters("?search=%20otlp%20").q).toBe("otlp");
    expect(parseFilters("?search=%20%20").q).toBe("");
    expect(parseFilters("?q=kafka&search=otlp").q).toBe("kafka");
    expect(parseFilters("?q=%20%20&search=otlp").q).toBe("otlp");
    expect(serializeFilters(parseFilters("?search=otlp")).toString()).toBe("q=otlp");
  });

  it("parseFilters accepts valid positive integer page strings", () => {
    expect(parseFilters("?page=2").page).toBe(2);
    expect(parseFilters("?page=%202%20").page).toBe(2);
    expect(parseFilters("?page=001").page).toBe(1);
    expect(parseFilters("?page=9007199254740991").page).toBe(9007199254740991);
  });

  it("parseFilters clamps empty, invalid, negative, zero, or unsafe page numbers to 1", () => {
    expect(parseFilters("?page=").page).toBe(1);
    expect(parseFilters("?page=%20%20").page).toBe(1);
    expect(parseFilters("?page=abc").page).toBe(1);
    expect(parseFilters("?page=0").page).toBe(1);
    expect(parseFilters("?page=-5").page).toBe(1);
    expect(parseFilters("?page=2abc").page).toBe(1);
    expect(parseFilters("?page=2.5").page).toBe(1);
    expect(parseFilters("?page=1e2").page).toBe(1);
    expect(parseFilters("?page=9007199254740992").page).toBe(1);
    expect(parseFilters("?page=999999999999999999999").page).toBe(1);
  });

  it("serializeFilters omits default values from the URL", () => {
    const params = serializeFilters({});
    expect(params.toString()).toBe("");
  });

  it.each([
    [" v0.150.0 ", "version=0.150.0"],
    [" deprecated ", "version=deprecated"],
    [" \t ", ""],
    ["preview", "version=preview"],
  ])("serializeFilters normalizes release %j", (version, expected) => {
    expect(serializeFilters({ version }).toString()).toBe(expected);
  });

  it("serializeFilters sorts multi-select facets for stable URLs", () => {
    const params = serializeFilters({ types: ["processor", "receiver"] });
    expect(params.get("type")).toBe("processor,receiver");
  });

  it("falls back to name for links that still use the removed updated sort", () => {
    const filters = parseFilters("?q=kafka&sort=updated");
    expect(filters.sort).toBe("name");
    expect(serializeFilters(filters).toString()).toBe("q=kafka");
  });

  it("round-trips a complex filter URL", () => {
    const original = parseFilters(
      "?type=receiver&signal=traces&stability=stable,beta&distribution=contrib&version=v0.150.0&q=kafka&sort=stability&density=table&page=2"
    );
    const params = serializeFilters(original);
    const reparsed = parseFilters(params);
    expect(reparsed).toEqual(original);
  });

  it("filtersToHref returns the basePath alone when there are no filters", () => {
    expect(filtersToHref("/collector/components", {})).toBe("/collector/components");
  });

  it("filtersToHref appends a query string for non-default filters", () => {
    const href = filtersToHref("/collector/components", { types: ["receiver"] });
    expect(href).toBe("/collector/components?type=receiver");
  });

  it("activeFilterCount counts facet selections, search, and version (but not sort/density/page)", () => {
    const filters = parseFilters(
      "?type=receiver,processor&signal=traces&q=kafka&sort=stability&page=3"
    );
    expect(activeFilterCount(filters)).toBe(2 + 1 + 1); // types(2) + signals(1) + q(1)
  });
});
