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

import { loadIndex } from "@/lib/api/python-data";
import type { PythonIndexPackage } from "@/types/python";
import type { SearchResult, SearchSource } from "../types";

/**
 * Maps a Python index entry to a search result. Exported for unit tests.
 *
 * The path carries no `?version=`: the package page opens the latest release when none is
 * given, so the link stays the canonical one.
 */
export function toPythonResult(
  entry: PythonIndexPackage,
  resultType: SearchResult["type"] = "item"
): SearchResult {
  const displayName = entry.display_name?.trim() || entry.name;
  return {
    title: displayName,
    // Empty when the package has none: the search box fills in a translated fallback, so the
    // cached index stays independent of the interface language.
    description: entry.description?.trim() ?? "",
    path: `/python/instrumentation/${encodeURIComponent(entry.name)}`,
    type: resultType,
    // The ecosystem name is not in the title or description, so searching "python" needs it here.
    keywords: [entry.name, displayName, "python"],
    ecosystem: "python",
    facets: [],
    version: entry.version,
  };
}

async function loadPythonSearchResults(): Promise<SearchResult[]> {
  // One fetch for `index.json`, which already carries everything a result needs. The package
  // files are loaded lazily by the package page.
  const index = await loadIndex();
  return index.packages.map((entry) => toPythonResult(entry));
}

export const pythonSearchSource: SearchSource = {
  id: "python",
  load: loadPythonSearchResults,
};
