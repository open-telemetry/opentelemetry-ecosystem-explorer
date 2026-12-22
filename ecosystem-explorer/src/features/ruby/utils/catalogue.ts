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
 * Logic for the Ruby list and detail pages, shared by LegacyApp and V1App so a link opens the same
 * view in either.
 */

import type { RubyComponentType, RubyIndexGem } from "@/types/ruby";
import { rubyGemDetailPath } from "@/lib/seo/derive";

export const RUBY_LIST_PATH = "/ruby/components";

/** Display order of the type filter. */
export const COMPONENT_TYPES: readonly RubyComponentType[] = [
  "instrumentation",
  "exporter",
  "propagator",
  "resource-detector",
  "sampler",
  "processor",
  "api",
  "sdk",
  "utility",
];

export type DensityMode = "cards" | "compact" | "table";
export const DENSITIES: readonly DensityMode[] = ["cards", "compact", "table"];
const DEFAULT_DENSITY: DensityMode = "compact";

export interface RubyFilters {
  q: string;
  types: RubyComponentType[];
  /** V1 only; the legacy list has a single layout. */
  density: DensityMode;
}

/** Reads the filters from a query string, dropping values it doesn't know. */
export function parseFilters(params: URLSearchParams): RubyFilters {
  const requested = new Set(
    params
      .getAll("type")
      .flatMap((value) => value.split(","))
      .map((value) => value.trim().toLowerCase())
  );
  const density = params.get("density");
  return {
    q: params.get("q")?.trim() ?? "",
    types: COMPONENT_TYPES.filter((type) => requested.has(type)),
    density: DENSITIES.find((mode) => mode === density) ?? DEFAULT_DENSITY,
  };
}

/** Writes the filters to a query string, leaving out defaults. */
export function serializeFilters({ q, types, density }: RubyFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  const selected = COMPONENT_TYPES.filter((type) => types.includes(type));
  if (selected.length > 0) params.set("type", selected.join(","));
  if (density !== DEFAULT_DENSITY) params.set("density", density);
  return params;
}

export function filterGems(gems: readonly RubyIndexGem[], filters: RubyFilters): RubyIndexGem[] {
  const q = filters.q.trim().toLowerCase();
  return gems
    .filter(
      (gem) =>
        (filters.types.length === 0 || filters.types.includes(gem.component_type)) &&
        (!q || `${gem.name} ${gem.description ?? ""}`.toLowerCase().includes(q))
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Counts over every gem, so a filter shows what selecting it would add. */
export function countTypes(gems: readonly RubyIndexGem[]): Record<RubyComponentType, number> {
  const counts = Object.fromEntries(COMPONENT_TYPES.map((type) => [type, 0])) as Record<
    RubyComponentType,
    number
  >;
  for (const gem of gems) counts[gem.component_type] += 1;
  return counts;
}

/** Detail page path. The latest release has no query, so it has one canonical URL. */
export function releasePath(gem: RubyIndexGem, version: string): string {
  const path = rubyGemDetailPath(gem);
  return version === gem.version ? path : `${path}?version=${encodeURIComponent(version)}`;
}
