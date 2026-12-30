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
import type { JavascriptIndexPackage } from "@/types/javascript";
import {
  DEFAULT_JS_FILTERS,
  activeJavascriptFilterCount,
  computeJavascriptFacetCounts,
  filterJavascriptPackages,
  matchedModuleNames,
  npmPackageUrl,
  packageDisplayTitle,
  parseJavascriptFilters,
  safeHttpUrl,
  serializeJavascriptFilters,
  sortJavascriptPackages,
} from "./javascript-filters";

const FIXTURES: JavascriptIndexPackage[] = [
  {
    name: "browser-instrumentation",
    npm_package: "@opentelemetry/browser-instrumentation",
    description: "OpenTelemetry browser instrumentations.",
    in_auto_instrumentations_node: false,
    platform: "browser",
    module_names: ["console", "errors", "fetch", "web-vitals", "xhr"],
    version: "0.13.0",
    releases: [
      { version: "0.13.0", hash: "aaa" },
      { version: "0.12.1", hash: "bbb" },
      { version: "0.12.0", hash: "bbb" },
    ],
  },
  {
    name: "instrumentation-express",
    npm_package: "@opentelemetry/instrumentation-express",
    description: "Express instrumentation for OpenTelemetry.",
    in_auto_instrumentations_node: true,
    version: "0.52.0",
    releases: [{ version: "0.52.0", hash: "ccc" }],
  },
  {
    name: "instrumentation-browser-navigation",
    npm_package: "@opentelemetry/instrumentation-browser-navigation",
    description: "Browser navigation timing instrumentation.",
    in_auto_instrumentations_node: false,
    platform: "browser",
    version: "0.2.0",
    releases: [
      { version: "0.2.0", hash: "ddd" },
      { version: "0.1.0", hash: "eee" },
    ],
  },
];

describe("javascript-filters URL round-trip", () => {
  it("parses defaults for empty search params", () => {
    expect(parseJavascriptFilters("")).toEqual(DEFAULT_JS_FILTERS);
  });

  it("ignores unknown platform, bundle, sort, and density tokens", () => {
    const parsed = parseJavascriptFilters(
      "?platform=node,browser&bundle=unknown,included&sort=bogus&density=grid&page=0"
    );
    expect(parsed).toEqual({
      platforms: ["browser"],
      bundles: ["included"],
      q: "",
      sort: "name",
      density: "compact",
      page: 1,
    });
  });

  it("accepts valid positive integer page strings", () => {
    expect(parseJavascriptFilters("?page=2").page).toBe(2);
    expect(parseJavascriptFilters("?page=%202%20").page).toBe(2);
    expect(parseJavascriptFilters("?page=001").page).toBe(1);
    expect(parseJavascriptFilters("?page=9007199254740991").page).toBe(9007199254740991);
  });

  it("clamps empty, malformed, non-positive, or unsafe page numbers to 1", () => {
    expect(parseJavascriptFilters("?page=").page).toBe(1);
    expect(parseJavascriptFilters("?page=%20%20").page).toBe(1);
    expect(parseJavascriptFilters("?page=abc").page).toBe(1);
    expect(parseJavascriptFilters("?page=0").page).toBe(1);
    expect(parseJavascriptFilters("?page=-5").page).toBe(1);
    expect(parseJavascriptFilters("?page=2abc").page).toBe(1);
    expect(parseJavascriptFilters("?page=2.5").page).toBe(1);
    expect(parseJavascriptFilters("?page=2e3").page).toBe(1);
    expect(parseJavascriptFilters("?page=9007199254740992").page).toBe(1);
    expect(parseJavascriptFilters("?page=999999999999999999999").page).toBe(1);
  });

  it("round-trips non-default values cleanly and omits defaults", () => {
    const qs = serializeJavascriptFilters({
      platforms: ["browser"],
      bundles: ["not-included", "included"],
      q: "  web-vitals  ",
      sort: "releases",
      density: "cards",
      page: 2,
    });
    expect(qs.toString()).toBe(
      "platform=browser&bundle=included%2Cnot-included&q=web-vitals&sort=releases&density=cards&page=2"
    );
    expect(parseJavascriptFilters(qs)).toEqual({
      platforms: ["browser"],
      bundles: ["included", "not-included"],
      q: "web-vitals",
      sort: "releases",
      density: "cards",
      page: 2,
    });
  });

  it("counts active filters across platforms, bundles, and query", () => {
    expect(activeJavascriptFilterCount(DEFAULT_JS_FILTERS)).toBe(0);
    expect(
      activeJavascriptFilterCount({
        ...DEFAULT_JS_FILTERS,
        platforms: ["browser"],
        bundles: ["included"],
        q: "fetch",
      })
    ).toBe(3);
  });
});

describe("filterJavascriptPackages and sortJavascriptPackages", () => {
  it("matches bundled browser module_names without loading package detail files", () => {
    const results = filterJavascriptPackages(FIXTURES, {
      ...DEFAULT_JS_FILTERS,
      q: "web-vitals",
    });
    expect(results.map((p) => p.name)).toEqual(["browser-instrumentation"]);
    expect(matchedModuleNames(results[0], "web-vitals")).toEqual(["web-vitals"]);
  });

  it("filters by browser platform without labeling missing platform as non-browser", () => {
    const results = filterJavascriptPackages(FIXTURES, {
      ...DEFAULT_JS_FILTERS,
      platforms: ["browser"],
    });
    expect(results.map((p) => p.name)).toEqual([
      "browser-instrumentation",
      "instrumentation-browser-navigation",
    ]);
  });

  it("filters by auto-instrumentations-node membership", () => {
    const included = filterJavascriptPackages(FIXTURES, {
      ...DEFAULT_JS_FILTERS,
      bundles: ["included"],
    });
    expect(included.map((p) => p.name)).toEqual(["instrumentation-express"]);

    const standalone = filterJavascriptPackages(FIXTURES, {
      ...DEFAULT_JS_FILTERS,
      bundles: ["not-included"],
    });
    expect(standalone.map((p) => p.name)).toEqual([
      "browser-instrumentation",
      "instrumentation-browser-navigation",
    ]);
  });

  it("sorts alphabetically by display title or descending by release count", () => {
    const byName = sortJavascriptPackages(FIXTURES, "name");
    expect(byName.map((p) => p.name)).toEqual([
      "browser-instrumentation",
      "instrumentation-browser-navigation",
      "instrumentation-express",
    ]);

    const byReleases = sortJavascriptPackages(FIXTURES, "releases");
    expect(byReleases.map((p) => p.name)).toEqual([
      "browser-instrumentation",
      "instrumentation-browser-navigation",
      "instrumentation-express",
    ]);
  });

  it("computes accurate cross-filtered facet counts and helpers", () => {
    expect(computeJavascriptFacetCounts(FIXTURES)).toEqual({
      platforms: { browser: 2 },
      bundles: { included: 1, "not-included": 2 },
    });
    expect(
      computeJavascriptFacetCounts(FIXTURES, {
        ...DEFAULT_JS_FILTERS,
        platforms: ["browser"],
      })
    ).toEqual({
      platforms: { browser: 2 },
      bundles: { included: 0, "not-included": 2 },
    });
    expect(packageDisplayTitle({ name: "pkg", npm_package: null })).toBe("pkg");
    expect(npmPackageUrl("@opentelemetry/browser-instrumentation")).toBe(
      "https://www.npmjs.com/package/@opentelemetry/browser-instrumentation"
    );
    expect(npmPackageUrl(null)).toBeNull();
    expect(safeHttpUrl("https://github.com/open-telemetry/opentelemetry-browser")).toBe(
      "https://github.com/open-telemetry/opentelemetry-browser"
    );
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,hi")).toBeNull();
    expect(
      serializeJavascriptFilters(
        { platforms: ["browser"], density: "compact" },
        { preserveExplicitDensity: true }
      ).toString()
    ).toBe("platform=browser&density=compact");
  });
});
