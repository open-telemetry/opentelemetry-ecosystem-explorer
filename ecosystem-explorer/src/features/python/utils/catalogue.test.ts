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
import type { PythonIndexPackage } from "@/types/python";
import {
  DEFAULT_FILTERS,
  PAGE_SIZE,
  activeFilterCount,
  applyFilters,
  computeCounts,
  describeReleases,
  detailPath,
  displayNameOf,
  libraryOptions,
  metricsFacet,
  paginate,
  parseFilters,
  resolveVersion,
  semconvFacet,
  semconvOptions,
  serializeFilters,
  sortRows,
  pypiUrl,
  sourceUrl,
  toRow,
} from "./catalogue";

function entry(overrides: Partial<PythonIndexPackage> = {}): PythonIndexPackage {
  return {
    name: "opentelemetry-instrumentation-flask",
    description: "Flask instrumentation for OpenTelemetry",
    supports_metrics: true,
    semantic_convention_status: "migration",
    version: "0.66b2",
    releases: [
      { version: "0.66b2", hash: "aaa" },
      { version: "0.66b1", hash: "aaa" },
      { version: "0.66b0", hash: "bbb" },
    ],
    ...overrides,
  };
}

const rows = [
  entry({ name: "opentelemetry-instrumentation-flask" }),
  entry({
    name: "opentelemetry-instrumentation-click",
    description: "Click CLI instrumentation",
    supports_metrics: null,
    semantic_convention_status: null,
  }),
  entry({
    name: "opentelemetry-instrumentation-asyncpg",
    description: "Asyncpg instrumentation",
    supports_metrics: false,
    semantic_convention_status: null,
  }),
].map(toRow);

// The same packages from an index that lists the instrumented libraries.
const libraryRows = [
  entry({ instrumented_libraries: ["flask", "werkzeug"] }),
  entry({
    name: "opentelemetry-instrumentation-click",
    description: "Click CLI instrumentation",
    instrumented_libraries: ["click"],
  }),
  entry({
    name: "opentelemetry-instrumentation-threading",
    description: "Threading instrumentation",
    instrumented_libraries: [],
  }),
].map(toRow);

describe("metricsFacet and semconvFacet", () => {
  it("keeps null and undefined as unknown, never false", () => {
    expect(metricsFacet(true)).toBe("supported");
    expect(metricsFacet(false)).toBe("unsupported");
    expect(metricsFacet(null)).toBe("unknown");
    expect(metricsFacet(undefined)).toBe("unknown");
  });

  it("lowercases statuses and maps empty ones to unknown", () => {
    expect(semconvFacet("Migration")).toBe("migration");
    expect(semconvFacet(null)).toBe("unknown");
    expect(semconvFacet("  ")).toBe("unknown");
  });
});

describe("toRow", () => {
  it("maps an index entry to a row", () => {
    expect(toRow(entry({ display_name: "Flask" }))).toMatchObject({
      name: "opentelemetry-instrumentation-flask",
      displayName: "Flask",
      version: "0.66b2",
      releaseCount: 3,
      metrics: "supported",
      semconv: "migration",
      href: "/python/instrumentation/opentelemetry-instrumentation-flask",
    });
  });

  it("takes the instrumented libraries from the index, or none when it has no such field", () => {
    expect(toRow(entry({ instrumented_libraries: ["flask", "werkzeug"] })).libraries).toEqual([
      "flask",
      "werkzeug",
    ]);
    expect(toRow(entry({ instrumented_libraries: [] })).libraries).toEqual([]);
    // An index built before the field existed has no key at all.
    expect(toRow(entry()).libraries).toEqual([]);
  });

  it("falls back to the package name when there is no display name", () => {
    // An index built before display names existed has no key at all.
    expect(toRow(entry()).displayName).toBe("opentelemetry-instrumentation-flask");
    expect(displayNameOf({ name: "pkg", display_name: "" })).toBe("pkg");
    expect(displayNameOf({ name: "pkg", display_name: "  " })).toBe("pkg");
    expect(displayNameOf({ name: "pkg", display_name: " Flask " })).toBe("Flask");
  });

  it("keeps the package name as the URL key when a display name exists", () => {
    const row = toRow(entry({ display_name: "Flask" }));
    expect(row.href).toBe("/python/instrumentation/opentelemetry-instrumentation-flask");
  });

  it("keeps a missing or blank description as null", () => {
    expect(toRow(entry({ description: null })).description).toBeNull();
    expect(toRow(entry({ description: "  " })).description).toBeNull();
  });

  it("encodes the name in the detail path", () => {
    expect(detailPath("a b/c")).toBe("/python/instrumentation/a%20b%2Fc");
  });
});

describe("parseFilters and serializeFilters", () => {
  it("returns the defaults for an empty query", () => {
    expect(parseFilters("")).toEqual(DEFAULT_FILTERS);
    expect(parseFilters(new URLSearchParams())).toEqual(DEFAULT_FILTERS);
  });

  it("reads every filter, accepting CSV and repeated params", () => {
    const filters = parseFilters(
      "?q=%20flask%20&library=%20Werkzeug%20&metrics=supported,unknown&metrics=Unsupported&semconv=migration&page=2&density=table"
    );
    expect(filters).toEqual({
      q: "flask",
      library: "Werkzeug",
      metrics: ["supported", "unknown", "unsupported"],
      semconv: ["migration"],
      page: 2,
      density: "table",
    });
  });

  it("drops unknown metrics values and falls back on a bad page or density", () => {
    const filters = parseFilters("?metrics=bogus,supported&page=-3&density=wide");
    expect(filters.metrics).toEqual(["supported"]);
    expect(filters.page).toBe(1);
    expect(filters.density).toBe("compact");
  });

  it("parses valid positive integer page strings", () => {
    expect(parseFilters("?page=2").page).toBe(2);
    expect(parseFilters("?page=%202%20").page).toBe(2);
    expect(parseFilters("?page=001").page).toBe(1);
    expect(parseFilters("?page=9007199254740991").page).toBe(9007199254740991);
  });

  it("falls back to page 1 for empty, invalid, negative, zero, or unsafe values", () => {
    expect(parseFilters("?page=").page).toBe(1);
    expect(parseFilters("?page=%20%20").page).toBe(1);
    expect(parseFilters("?page=abc").page).toBe(1);
    expect(parseFilters("?page=2abc").page).toBe(1);
    expect(parseFilters("?page=2.5").page).toBe(1);
    expect(parseFilters("?page=1e2").page).toBe(1);
    expect(parseFilters("?page=-5").page).toBe(1);
    expect(parseFilters("?page=0").page).toBe(1);
    expect(parseFilters("?page=9007199254740992").page).toBe(1);
    expect(parseFilters("?page=999999999999999999999").page).toBe(1);
  });

  it("omits defaults and empty values when writing", () => {
    expect(serializeFilters(DEFAULT_FILTERS).toString()).toBe("");
    expect(serializeFilters({ q: "  flask ", page: 1 }).toString()).toBe("q=flask");
    expect(serializeFilters({ library: "   " }).toString()).toBe("");
    expect(serializeFilters({ library: " werkzeug " }).toString()).toBe("library=werkzeug");
  });

  it("round-trips a full filter set", () => {
    const filters = {
      q: "flask",
      library: "werkzeug",
      metrics: ["supported", "unknown"] as const,
      semconv: ["migration", "unknown"],
      page: 3,
      density: "cards" as const,
    };
    const qs = serializeFilters({ ...filters, metrics: [...filters.metrics] }).toString();
    expect(parseFilters(qs)).toEqual({ ...filters, metrics: [...filters.metrics] });
  });

  it("counts active filters, the search text included", () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
    expect(
      activeFilterCount({ ...DEFAULT_FILTERS, q: "x", metrics: ["supported"], semconv: ["a", "b"] })
    ).toBe(4);
  });

  it("counts the library filter as active, unless it is only whitespace", () => {
    expect(activeFilterCount({ ...DEFAULT_FILTERS, library: "flask" })).toBe(1);
    expect(activeFilterCount({ ...DEFAULT_FILTERS, library: "  " })).toBe(0);
  });
});

describe("applyFilters, sortRows and counts", () => {
  it("searches the name and the description, ignoring case", () => {
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, q: "FLASK" })).toHaveLength(1);
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, q: "cli" }).map((r) => r.name)).toEqual([
      "opentelemetry-instrumentation-click",
    ]);
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, q: "nothing-matches" })).toEqual([]);
  });

  it("searches the instrumented libraries as well as the name and description", () => {
    // "werkzeug" is in no name or description, only in the flask package's libraries.
    expect(
      applyFilters(libraryRows, { ...DEFAULT_FILTERS, q: "WERKZEUG" }).map((r) => r.name)
    ).toEqual(["opentelemetry-instrumentation-flask"]);
  });

  it("filters on the instrumented libraries only, by part of a name, ignoring case", () => {
    const names = (library: string) =>
      applyFilters(libraryRows, { ...DEFAULT_FILTERS, library }).map((r) => r.name);

    expect(names("Werk")).toEqual(["opentelemetry-instrumentation-flask"]);
    expect(names("click")).toEqual(["opentelemetry-instrumentation-click"]);
    // Every description says "instrumentation", but no library name does.
    expect(names("instrumentation")).toEqual([]);
    expect(names("  ")).toHaveLength(3);
  });

  it("treats -, _ and . in library names as the same", () => {
    const pika = [entry({ instrumented_libraries: ["aio_pika"] })].map(toRow);
    for (const library of ["aio_pika", "aio-pika", "AIO.Pika"]) {
      expect(applyFilters(pika, { ...DEFAULT_FILTERS, library })).toHaveLength(1);
    }
    expect(applyFilters(pika, { ...DEFAULT_FILTERS, library: "aiopika" })).toEqual([]);
  });

  it("combines the library filter with the search and the facets", () => {
    expect(applyFilters(libraryRows, { ...DEFAULT_FILTERS, library: "flask", q: "click" })).toEqual(
      []
    );
    expect(
      applyFilters(libraryRows, { ...DEFAULT_FILTERS, library: "flask", metrics: ["supported"] })
    ).toHaveLength(1);
    expect(
      applyFilters(libraryRows, { ...DEFAULT_FILTERS, library: "flask", metrics: ["unsupported"] })
    ).toEqual([]);
  });

  it("skips the library filter for an index that lists no libraries, instead of hiding everything", () => {
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, library: "flask" })).toHaveLength(rows.length);
  });

  it("lists every library once, sorted, and none for an index without them", () => {
    expect(libraryOptions(libraryRows)).toEqual(["click", "flask", "werkzeug"]);
    expect(libraryOptions(rows)).toEqual([]);
    expect(libraryOptions([])).toEqual([]);
  });

  it("searches the display name as well as the package name", () => {
    const named = [
      entry({
        name: "opentelemetry-instrumentation-aiohttp-client",
        display_name: "aiohttp client",
      }),
      entry({ name: "opentelemetry-instrumentation-wsgi", display_name: "WSGI" }),
    ].map(toRow);
    expect(applyFilters(named, { ...DEFAULT_FILTERS, q: "aiohttp client" })).toHaveLength(1);
    expect(applyFilters(named, { ...DEFAULT_FILTERS, q: "wsgi" })).toHaveLength(1);
    expect(applyFilters(named, { ...DEFAULT_FILTERS, q: "instrumentation-wsgi" })).toHaveLength(1);
  });

  it("filters metrics so unknown is not the same as unsupported", () => {
    const unknown = applyFilters(rows, { ...DEFAULT_FILTERS, metrics: ["unknown"] });
    const unsupported = applyFilters(rows, { ...DEFAULT_FILTERS, metrics: ["unsupported"] });
    expect(unknown.map((r) => r.name)).toEqual(["opentelemetry-instrumentation-click"]);
    expect(unsupported.map((r) => r.name)).toEqual(["opentelemetry-instrumentation-asyncpg"]);
  });

  it("ORs values within a facet and ANDs across facets and search", () => {
    const either = applyFilters(rows, { ...DEFAULT_FILTERS, metrics: ["supported", "unknown"] });
    expect(either).toHaveLength(2);
    const both = applyFilters(rows, {
      ...DEFAULT_FILTERS,
      metrics: ["supported", "unknown"],
      semconv: ["migration"],
    });
    expect(both.map((r) => r.name)).toEqual(["opentelemetry-instrumentation-flask"]);
    expect(applyFilters(rows, { ...DEFAULT_FILTERS, metrics: ["supported"], q: "click" })).toEqual(
      []
    );
  });

  it("filters semantic-convention status, with null as unknown", () => {
    const unknown = applyFilters(rows, { ...DEFAULT_FILTERS, semconv: ["unknown"] });
    expect(unknown).toHaveLength(2);
  });

  it("sorts by name without mutating the input", () => {
    const sorted = sortRows(rows);
    expect(sorted.map((r) => r.name)).toEqual([
      "opentelemetry-instrumentation-asyncpg",
      "opentelemetry-instrumentation-click",
      "opentelemetry-instrumentation-flask",
    ]);
    expect(rows[0].name).toBe("opentelemetry-instrumentation-flask");
  });

  it("sorts by package name when asked, whatever the display names are", () => {
    const named = [
      entry({ name: "opentelemetry-instrumentation-flask", display_name: "Flask" }),
      entry({ name: "opentelemetry-instrumentation-aiohttp-client", display_name: "Zebra" }),
    ].map(toRow);
    expect(sortRows(named).map((r) => r.name)).toEqual([
      "opentelemetry-instrumentation-flask",
      "opentelemetry-instrumentation-aiohttp-client",
    ]);
    expect(sortRows(named, "name").map((r) => r.name)).toEqual([
      "opentelemetry-instrumentation-aiohttp-client",
      "opentelemetry-instrumentation-flask",
    ]);
  });

  it("sorts by display name, ignoring case, and breaks ties by package name", () => {
    const named = [
      entry({ name: "opentelemetry-instrumentation-pymysql", display_name: "PyMySQL" }),
      entry({ name: "opentelemetry-instrumentation-asyncio", display_name: "asyncio" }),
      entry({ name: "opentelemetry-instrumentation-wsgi", display_name: "WSGI" }),
      entry({ name: "opentelemetry-instrumentation-b", display_name: "Same" }),
      entry({ name: "opentelemetry-instrumentation-a", display_name: "same" }),
    ].map(toRow);
    expect(sortRows(named).map((r) => r.displayName)).toEqual([
      "asyncio",
      "PyMySQL",
      "same",
      "Same",
      "WSGI",
    ]);
  });

  it("counts every package once per facet", () => {
    expect(computeCounts(rows)).toEqual({
      metrics: { supported: 1, unsupported: 1, unknown: 1 },
      semconv: { migration: 1, unknown: 2 },
    });
  });

  it("lists the statuses present with unknown last", () => {
    expect(semconvOptions(rows)).toEqual(["migration", "unknown"]);
    expect(semconvOptions([])).toEqual([]);
  });

  it("offers no semantic-convention facet when every status is unknown", () => {
    expect(semconvOptions(rows.filter((r) => r.semconv === "unknown"))).toEqual([]);
  });
});

describe("paginate", () => {
  const many = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => i);

  it("shows the whole 51-package catalogue on one page", () => {
    expect(
      paginate(
        Array.from({ length: 51 }, (_, i) => i),
        1
      ).totalPages
    ).toBe(1);
  });

  it("pages beyond the page size and clamps an out-of-range page", () => {
    expect(paginate(many, 1)).toMatchObject({ page: 1, totalPages: 2 });
    expect(paginate(many, 1).items).toHaveLength(PAGE_SIZE);
    expect(paginate(many, 2).items).toEqual([PAGE_SIZE]);
    expect(paginate(many, 99).page).toBe(2);
    expect(paginate(many, 0).page).toBe(1);
    expect(paginate([], 1)).toEqual({ items: [], page: 1, totalPages: 1 });
  });
});

describe("sourceUrl", () => {
  it("builds the package directory link from repository and source_path", () => {
    expect(
      sourceUrl({
        repository: "open-telemetry/opentelemetry-python-contrib",
        source_path: "instrumentation/opentelemetry-instrumentation-flask",
      })
    ).toBe(
      "https://github.com/open-telemetry/opentelemetry-python-contrib/tree/main/instrumentation/opentelemetry-instrumentation-flask"
    );
  });

  it("returns null when either field is missing", () => {
    expect(sourceUrl({ repository: "a/b" })).toBeNull();
    expect(sourceUrl({ source_path: "instrumentation/x" })).toBeNull();
    expect(sourceUrl({})).toBeNull();
  });

  it.each([
    ["a/b", "../etc"],
    ["a/b", "instrumentation/../x"],
    ["a/b", "/absolute"],
    ["a/b", "x//y"],
    ["a/b", "x y"],
    ["not a repo", "instrumentation/x"],
    ["a/b/c", "instrumentation/x"],
    ["javascript:alert(1)//x", "instrumentation/x"],
  ])("never turns %s + %s into a link", (repository, source_path) => {
    expect(sourceUrl({ repository, source_path })).toBeNull();
  });
});

describe("pypiUrl", () => {
  it("links to the given release", () => {
    expect(pypiUrl("opentelemetry-instrumentation-flask", "0.66b2")).toBe(
      "https://pypi.org/project/opentelemetry-instrumentation-flask/0.66b2/"
    );
  });

  it("escapes both parts", () => {
    expect(pypiUrl("a/b", "1?x")).toBe("https://pypi.org/project/a%2Fb/1%3Fx/");
  });
});

describe("describeReleases and resolveVersion", () => {
  const releases = entry().releases;

  it("flags the latest release and the ones that share its metadata", () => {
    expect(describeReleases(releases)).toEqual([
      { version: "0.66b2", hash: "aaa", isLatest: true, sameAsLatest: false },
      { version: "0.66b1", hash: "aaa", isLatest: false, sameAsLatest: true },
      { version: "0.66b0", hash: "bbb", isLatest: false, sameAsLatest: false },
    ]);
    expect(describeReleases([])).toEqual([]);
  });

  it("uses the latest release when no version, or latest, is requested", () => {
    expect(resolveVersion(releases, null)).toEqual({ version: "0.66b2", invalid: false });
    expect(resolveVersion(releases, "latest")).toEqual({ version: "0.66b2", invalid: false });
  });

  it("accepts a real release and flags an unknown one while falling back to latest", () => {
    expect(resolveVersion(releases, "0.66b0")).toEqual({ version: "0.66b0", invalid: false });
    expect(resolveVersion(releases, "9.9")).toEqual({ version: "0.66b2", invalid: true });
  });

  it("returns null for a package with no releases", () => {
    expect(resolveVersion([], "0.66b0")).toBeNull();
  });
});
