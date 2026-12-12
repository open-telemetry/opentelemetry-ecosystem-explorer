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

import type { JavascriptIndexPackage } from "@/types/javascript";
import type { DensityMode } from "@/v1/lib/list-filters";

export type JavascriptPlatformFacet = "browser";
export type JavascriptBundleFacet = "included" | "not-included";
export type JavascriptSortMode = "name" | "releases";

export interface JavascriptListFilters {
  platforms: JavascriptPlatformFacet[];
  bundles: JavascriptBundleFacet[];
  q: string;
  sort: JavascriptSortMode;
  density: DensityMode;
  page: number;
}

export const DEFAULT_JS_FILTERS: JavascriptListFilters = {
  platforms: [],
  bundles: [],
  q: "",
  sort: "name",
  density: "compact",
  page: 1,
};

export const JS_PLATFORMS: readonly JavascriptPlatformFacet[] = ["browser"];
export const JS_BUNDLES: readonly JavascriptBundleFacet[] = ["included", "not-included"];
export const JS_SORTS: readonly JavascriptSortMode[] = ["name", "releases"];
const DENSITIES: readonly DensityMode[] = ["cards", "compact", "table"];

export interface JavascriptFacetCounts {
  platforms: Record<JavascriptPlatformFacet, number>;
  bundles: Record<JavascriptBundleFacet, number>;
}

function parseCsv<T extends string>(raw: readonly string[], allowed: readonly T[]): T[] {
  const seen = new Set<T>();
  for (const part of raw) {
    for (const token of part.split(",")) {
      const trimmed = token.trim().toLowerCase();
      if (!trimmed) continue;
      if ((allowed as readonly string[]).includes(trimmed)) {
        seen.add(trimmed as T);
      }
    }
  }
  return Array.from(seen).sort();
}

function parseEnum<T extends string>(raw: string | null, allowed: readonly T[], fallback: T): T {
  if (!raw) return fallback;
  const lower = raw.trim().toLowerCase();
  return (allowed as readonly string[]).includes(lower) ? (lower as T) : fallback;
}

function parsePage(raw: string | null): number {
  if (!raw) return 1;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return n;
}

export function parseJavascriptFilters(input: string | URLSearchParams): JavascriptListFilters {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input;
  return {
    platforms: parseCsv(params.getAll("platform"), JS_PLATFORMS),
    bundles: parseCsv(params.getAll("bundle"), JS_BUNDLES),
    q: params.get("q")?.trim() ?? "",
    sort: parseEnum(params.get("sort"), JS_SORTS, DEFAULT_JS_FILTERS.sort),
    density: parseEnum(params.get("density"), DENSITIES, DEFAULT_JS_FILTERS.density),
    page: parsePage(params.get("page")),
  };
}

function csv<T extends string>(values: readonly T[]): string | undefined {
  if (values.length === 0) return undefined;
  return Array.from(new Set(values)).sort().join(",");
}

export function serializeJavascriptFilters(
  filters: Partial<JavascriptListFilters>,
  options?: { preserveExplicitDensity?: boolean }
): URLSearchParams {
  const merged: JavascriptListFilters = { ...DEFAULT_JS_FILTERS, ...filters };
  const params = new URLSearchParams();
  const set = (key: string, value: string | undefined) => {
    if (value) params.set(key, value);
  };
  set("platform", csv(merged.platforms));
  set("bundle", csv(merged.bundles));
  const q = merged.q.trim();
  if (q) set("q", q);
  if (merged.sort !== DEFAULT_JS_FILTERS.sort) set("sort", merged.sort);
  if (options?.preserveExplicitDensity || merged.density !== DEFAULT_JS_FILTERS.density) {
    set("density", merged.density);
  }
  if (merged.page > 1) set("page", String(merged.page));
  return params;
}

export function activeJavascriptFilterCount(filters: JavascriptListFilters): number {
  return filters.platforms.length + filters.bundles.length + (filters.q.trim().length > 0 ? 1 : 0);
}

export function packageDisplayTitle(
  pkg: Pick<JavascriptIndexPackage, "name" | "npm_package">
): string {
  return pkg.npm_package?.trim() || pkg.name;
}

export function npmPackageUrl(npmPackage: string | null | undefined): string | null {
  const trimmed = npmPackage?.trim();
  if (!trimmed) return null;
  const encoded = trimmed
    .split("/")
    .map((segment, index) =>
      index === 0 && segment.startsWith("@")
        ? `@${encodeURIComponent(segment.slice(1))}`
        : encodeURIComponent(segment)
    )
    .join("/");
  return `https://www.npmjs.com/package/${encoded}`;
}

/** Returns bundled module names matching `query` (case-insensitive substring). */
export function matchedModuleNames(
  pkg: Pick<JavascriptIndexPackage, "module_names">,
  query: string
): string[] {
  const q = query.trim().toLowerCase();
  if (!q || !pkg.module_names?.length) return [];
  return pkg.module_names.filter((mod) => mod.toLowerCase().includes(q));
}

export function filterJavascriptPackages(
  packages: readonly JavascriptIndexPackage[],
  filters: JavascriptListFilters
): JavascriptIndexPackage[] {
  const q = filters.q.trim().toLowerCase();
  return packages.filter((pkg) => {
    if (filters.platforms.length > 0) {
      if (!pkg.platform || !filters.platforms.includes(pkg.platform)) return false;
    }
    if (filters.bundles.length > 0) {
      const bucket: JavascriptBundleFacet = pkg.in_auto_instrumentations_node
        ? "included"
        : "not-included";
      if (!filters.bundles.includes(bucket)) return false;
    }
    if (q.length > 0) {
      const modulesText = (pkg.module_names ?? []).join(" ");
      const hay =
        `${pkg.npm_package ?? ""} ${pkg.name} ${pkg.description ?? ""} ${modulesText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortJavascriptPackages(
  packages: readonly JavascriptIndexPackage[],
  sort: JavascriptSortMode
): JavascriptIndexPackage[] {
  const sorted = packages.slice();
  if (sort === "releases") {
    sorted.sort(
      (a, b) =>
        b.releases.length - a.releases.length ||
        packageDisplayTitle(a).localeCompare(packageDisplayTitle(b))
    );
  } else {
    sorted.sort((a, b) => packageDisplayTitle(a).localeCompare(packageDisplayTitle(b)));
  }
  return sorted;
}

export function safeHttpUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function computeJavascriptFacetCounts(
  packages: readonly JavascriptIndexPackage[],
  filters: JavascriptListFilters = DEFAULT_JS_FILTERS
): JavascriptFacetCounts {
  const counts: JavascriptFacetCounts = {
    platforms: { browser: 0 },
    bundles: { included: 0, "not-included": 0 },
  };

  // Cross-filter counts: each facet reflects the active query and all OTHER
  // facets so users never see non-zero counts that yield zero results.
  const forPlatforms = filterJavascriptPackages(packages, { ...filters, platforms: [] });
  for (const pkg of forPlatforms) {
    if (pkg.platform === "browser") counts.platforms.browser += 1;
  }

  const forBundles = filterJavascriptPackages(packages, { ...filters, bundles: [] });
  for (const pkg of forBundles) {
    if (pkg.in_auto_instrumentations_node) counts.bundles.included += 1;
    else counts.bundles["not-included"] += 1;
  }

  return counts;
}
