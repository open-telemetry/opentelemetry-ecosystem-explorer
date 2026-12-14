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

import type {
  JavascriptIndex,
  JavascriptPackage,
  JavascriptPackageConformance,
} from "@/types/javascript";
import { fetchWithCache, resolveDataPath } from "./fetch-with-cache";
import { STORES } from "./idb-cache";
import { createPackageIndexLoaders } from "./package-index-data";

const BASE_DIR = "data/javascript";

const loaders = createPackageIndexLoaders<JavascriptIndex, JavascriptPackage>(
  "javascript",
  "JavaScript"
);

/**
 * Loads `index.json`: every package, its latest metadata and its releases.
 *
 * It is the only manifest for this ecosystem (there is no versions index), so a
 * response without a packages list is rejected rather than cached.
 */
export const loadIndex = loaders.loadIndex;

/**
 * Loads one release of a package, or its latest release when `version` is omitted.
 *
 * The release is resolved through `index.json` to its content-addressed package
 * file, which is cached without expiry. See `createPackageIndexLoaders`.
 *
 * @param index Optional pre-loaded index, so a page that already holds it does not
 *   look it up again.
 */
export const loadPackage = loaders.loadPackage;

/**
 * Loads the unversioned scenario-level conformance file for a JavaScript package,
 * or returns `null` when the index entry has no conformance pointer.
 *
 * Conformance files are content-addressed under `conformance/{name}/{name}-{hash}.json`
 * and cached immutably.
 */
export async function loadConformance(
  name: string,
  index?: JavascriptIndex
): Promise<JavascriptPackageConformance | null> {
  const resolvedIndex = index ?? (await loadIndex());
  const entry = resolvedIndex.packages.find((p) => p.name === name);
  if (!entry) {
    throw new Error(`JavaScript package "${name}" not found`);
  }
  if (!entry.conformance) {
    return null;
  }

  const hash = entry.conformance.hash;
  const data = await fetchWithCache<JavascriptPackageConformance>(
    `javascript-conformance-${name}-${hash}`,
    resolveDataPath(BASE_DIR, "conformance", name, `${name}-${hash}.json`),
    STORES.INSTRUMENTATIONS,
    {
      immutable: true,
      validate: (d) =>
        d !== null &&
        typeof d === "object" &&
        d.name === name &&
        (d.package_version === null || typeof d.package_version === "string") &&
        d.source !== null &&
        typeof d.source === "object" &&
        d.registry !== null &&
        typeof d.registry === "object" &&
        typeof d.registry.ref === "string" &&
        d.target !== null &&
        typeof d.target === "object" &&
        typeof d.target.id === "string",
    }
  );
  if (!data) throw new Error(`JavaScript conformance for "${name}" returned null unexpectedly`);
  return data;
}
