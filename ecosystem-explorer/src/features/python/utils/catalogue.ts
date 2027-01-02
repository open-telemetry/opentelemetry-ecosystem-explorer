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

/*
 * Pure catalogue logic for the Python instrumentation list and detail pages, shared by
 * LegacyApp and V1App so both read the same URLs and apply the same filters.
 *
 * Nothing here is derived from data the database does not have: the title is the display name
 * the database publishes (the package name when it has none), null flags stay "unknown"
 * rather than becoming false, and a package has no libraries to match when the index predates
 * `instrumented_libraries`.
 */

import type { PythonIndexPackage, PythonPackage, PythonRelease } from "@/types/python";

export const PYTHON_LIST_PATH = "/python/instrumentation";

/** 51 packages today; a page size just above that keeps the catalogue on one page. */
export const PAGE_SIZE = 60;

export type MetricsFacet = "supported" | "unsupported" | "unknown";
export const METRICS_FACETS: readonly MetricsFacet[] = ["supported", "unsupported", "unknown"];

/** Value of the semantic-convention facet for a package whose status is null. */
export const UNKNOWN_SEMCONV = "unknown";

export type DensityMode = "cards" | "compact" | "table";
export const DENSITIES: readonly DensityMode[] = ["cards", "compact", "table"];

export interface PythonRow {
  /** The package name, which is also the URL key. */
  name: string;
  /** What to show as the title: the library's name, or the package name when there is none. */
  displayName: string;
  description: string | null;
  version: string;
  releaseCount: number;
  metrics: MetricsFacet;
  /** The status string, or UNKNOWN_SEMCONV when the registry has none. */
  semconv: string;
  /** Names of the libraries the package instruments. Empty when the index has none. */
  libraries: string[];
  href: string;
}

export interface PythonFilters {
  q: string;
  /** Text matched against the instrumented library names. Empty means no library filter. */
  library: string;
  metrics: MetricsFacet[];
  /** Status strings plus UNKNOWN_SEMCONV; lowercased. */
  semconv: string[];
  page: number;
  density: DensityMode;
}

export const DEFAULT_FILTERS: PythonFilters = {
  q: "",
  library: "",
  metrics: [],
  semconv: [],
  page: 1,
  density: "compact",
};

export function detailPath(name: string): string {
  return `${PYTHON_LIST_PATH}/${encodeURIComponent(name)}`;
}

export function metricsFacet(value: boolean | null | undefined): MetricsFacet {
  if (value === true) return "supported";
  if (value === false) return "unsupported";
  return "unknown";
}

export function semconvFacet(value: string | null | undefined): string {
  const trimmed = typeof value === "string" ? value.trim().toLowerCase() : "";
  return trimmed || UNKNOWN_SEMCONV;
}

/**
 * The title to show for a package. An index built before display names existed has no
 * `display_name`, so a missing or blank one falls back to the package name.
 */
export function displayNameOf(entry: Pick<PythonIndexPackage, "name" | "display_name">): string {
  return entry.display_name?.trim() || entry.name;
}

export function toRow(entry: PythonIndexPackage): PythonRow {
  return {
    name: entry.name,
    displayName: displayNameOf(entry),
    description: entry.description?.trim() || null,
    version: entry.version,
    releaseCount: entry.releases?.length ?? 0,
    metrics: metricsFacet(entry.supports_metrics),
    semconv: semconvFacet(entry.semantic_convention_status),
    libraries: entry.instrumented_libraries ?? [],
    href: detailPath(entry.name),
  };
}

function parseCsv(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const part of raw) {
    for (const token of part.split(",")) {
      const trimmed = token.trim().toLowerCase();
      if (trimmed) seen.add(trimmed);
    }
  }
  return Array.from(seen).sort();
}

function parsePage(raw: string | null): number {
  if (!raw) return 1;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return 1;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}

/** Reads the filters from a query string. Unknown or malformed values fall back to defaults. */
export function parseFilters(input: string | URLSearchParams): PythonFilters {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input;
  const density = params.get("density")?.trim().toLowerCase() ?? "";
  return {
    q: params.get("q")?.trim() ?? "",
    library: params.get("library")?.trim() ?? "",
    metrics: parseCsv(params.getAll("metrics")).filter((v): v is MetricsFacet =>
      (METRICS_FACETS as readonly string[]).includes(v)
    ),
    semconv: parseCsv(params.getAll("semconv")),
    page: parsePage(params.get("page")),
    density: (DENSITIES as readonly string[]).includes(density)
      ? (density as DensityMode)
      : DEFAULT_FILTERS.density,
  };
}

/** Writes the filters to a query string, omitting empty values and defaults. */
export function serializeFilters(filters: Partial<PythonFilters>): URLSearchParams {
  const merged: PythonFilters = { ...DEFAULT_FILTERS, ...filters };
  const params = new URLSearchParams();
  const q = merged.q.trim();
  if (q) params.set("q", q);
  const library = merged.library.trim();
  if (library) params.set("library", library);
  if (merged.metrics.length > 0)
    params.set("metrics", [...new Set(merged.metrics)].sort().join(","));
  if (merged.semconv.length > 0)
    params.set("semconv", [...new Set(merged.semconv)].sort().join(","));
  if (merged.density !== DEFAULT_FILTERS.density) params.set("density", merged.density);
  if (merged.page > 1) params.set("page", String(merged.page));
  return params;
}

export function activeFilterCount(filters: PythonFilters): number {
  return (
    filters.metrics.length +
    filters.semconv.length +
    (filters.q.trim() ? 1 : 0) +
    (filters.library.trim() ? 1 : 0)
  );
}

/** Python package names treat `-`, `_` and `.` as the same character (PEP 503). */
function normalizeLibrary(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}

/**
 * Applies the search and facets. The search text also matches the instrumented library names,
 * and the library filter matches only those.
 *
 * An index built before `instrumented_libraries` existed has no library names at all. The
 * library filter is skipped then, rather than hiding every package.
 */
export function applyFilters(rows: PythonRow[], filters: PythonFilters): PythonRow[] {
  const q = filters.q.trim().toLowerCase();
  const library = normalizeLibrary(filters.library.trim());
  const filterByLibrary = library !== "" && rows.some((row) => row.libraries.length > 0);
  return rows.filter((row) => {
    if (filters.metrics.length > 0 && !filters.metrics.includes(row.metrics)) return false;
    if (filters.semconv.length > 0 && !filters.semconv.includes(row.semconv)) return false;
    if (
      filterByLibrary &&
      !row.libraries.some((name) => normalizeLibrary(name).includes(library))
    ) {
      return false;
    }
    if (
      q &&
      !`${row.displayName} ${row.name} ${row.description ?? ""} ${row.libraries.join(" ")}`
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Name order, ignoring case, is the only sort the data supports; there is no per-package
 * timestamp. By default it sorts by display name, so the order matches the titles on screen. A
 * caller that shows package names as titles passes `"name"`. The package name breaks ties so the
 * order is stable.
 */
export function sortRows(
  rows: PythonRow[],
  by: "displayName" | "name" = "displayName"
): PythonRow[] {
  return rows
    .slice()
    .sort(
      (a, b) =>
        a[by].localeCompare(b[by], undefined, { sensitivity: "base" }) ||
        a.name.localeCompare(b.name)
    );
}

export interface FacetCounts {
  metrics: Record<MetricsFacet, number>;
  semconv: Record<string, number>;
}

/** Counts over the unfiltered rows, so a facet shows what selecting it would add. */
export function computeCounts(rows: PythonRow[]): FacetCounts {
  const counts: FacetCounts = {
    metrics: { supported: 0, unsupported: 0, unknown: 0 },
    semconv: {},
  };
  for (const row of rows) {
    counts.metrics[row.metrics] += 1;
    counts.semconv[row.semconv] = (counts.semconv[row.semconv] ?? 0) + 1;
  }
  return counts;
}

/**
 * The semantic-convention values present in the data, with "unknown" last. Empty when no package
 * has a known status: a facet offering only "unknown" would filter nothing.
 */
export function semconvOptions(rows: PythonRow[]): string[] {
  const present = new Set(rows.map((r) => r.semconv));
  const known = [...present].filter((v) => v !== UNKNOWN_SEMCONV).sort();
  if (known.length === 0) return [];
  return present.has(UNKNOWN_SEMCONV) ? [...known, UNKNOWN_SEMCONV] : known;
}

/**
 * Every instrumented library name in the data, sorted, for the library filter's suggestions.
 * Empty when no package has any, so the filter is not offered for an index that predates them.
 */
export function libraryOptions(rows: PythonRow[]): string[] {
  return [...new Set(rows.flatMap((row) => row.libraries))].sort();
}

export function paginate<T>(
  items: T[],
  page: number
): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return {
    items: items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    page: safePage,
    totalPages,
  };
}

const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PATH_SEGMENT = /^[A-Za-z0-9_.-]+$/;

/**
 * The package's directory on GitHub, built from `repository` and `source_path`.
 *
 * The raw `homepage` is not used: it is copied verbatim from upstream and is malformed for a
 * few packages, while these two fields are reliable. Returns null unless both are present and
 * well formed, so a bad value can never become a link.
 */
export function sourceUrl(pkg: Pick<PythonPackage, "repository" | "source_path">): string | null {
  const { repository, source_path: sourcePath } = pkg;
  if (!repository || !sourcePath || !REPOSITORY.test(repository)) return null;
  const segments = sourcePath.split("/");
  if (segments.some((s) => !PATH_SEGMENT.test(s) || s === "." || s === "..")) return null;
  return `https://github.com/${repository}/tree/main/${segments.join("/")}`;
}

/** The PyPI page of one release of a package. */
export function pypiUrl(name: string, version: string): string {
  return `https://pypi.org/project/${encodeURIComponent(name)}/${encodeURIComponent(version)}/`;
}

export interface ReleaseRow extends PythonRelease {
  /** True when this release's metadata file is the same as the latest release's. */
  sameAsLatest: boolean;
  isLatest: boolean;
}

export function describeReleases(releases: PythonRelease[]): ReleaseRow[] {
  const latestHash = releases[0]?.hash;
  return releases.map((release, i) => ({
    ...release,
    isLatest: i === 0,
    sameAsLatest: i > 0 && release.hash === latestHash,
  }));
}

export interface ResolvedVersion {
  /** The release to show: the requested one if it exists, otherwise the latest. */
  version: string;
  /** True when a version was requested but is not a release of this package. */
  invalid: boolean;
}

/** Validates a `?version=` value against a package's releases, falling back to the latest. */
export function resolveVersion(
  releases: PythonRelease[],
  requested: string | null
): ResolvedVersion | null {
  const latest = releases[0]?.version;
  if (!latest) return null;
  if (!requested || requested === "latest") return { version: latest, invalid: false };
  return releases.some((r) => r.version === requested)
    ? { version: requested, invalid: false }
    : { version: latest, invalid: true };
}
