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

import { useEffect, useState } from "react";
import type {
  JavascriptIndex,
  JavascriptPackage,
  JavascriptPackageConformance,
} from "@/types/javascript";
import type { DataState } from "./data-state";
import * as javascriptData from "@/lib/api/javascript-data";
import { createPackageIndexHooks } from "./use-package-index-data";

const hooks = createPackageIndexHooks<JavascriptIndex, JavascriptPackage>({
  loadIndex: () => javascriptData.loadIndex(),
  loadPackage: (name, version) => javascriptData.loadPackage(name, version),
});

export const useJavascriptIndex = hooks.useIndex;

/** Loads one release of a package, or its latest release when `version` is omitted. */
export const useJavascriptPackage = hooks.usePackage;

/** The report belongs to the package in this index, independently of the release selector. */
export function useJavascriptConformance(
  name: string,
  index: JavascriptIndex | null
): DataState<JavascriptPackageConformance> {
  const entry = index?.packages.find((pkg) => pkg.name === name);
  const [result, setResult] = useState<{
    entry: typeof entry;
    data: JavascriptPackageConformance | null;
    error: Error | null;
  }>();

  useEffect(() => {
    if (!index || !entry?.conformance) return;
    let cancelled = false;
    javascriptData.loadConformance(entry.name, index).then(
      (data) => {
        if (!cancelled) setResult({ entry, data, error: null });
      },
      (error: unknown) => {
        if (!cancelled)
          setResult({
            entry,
            data: null,
            error: error instanceof Error ? error : new Error(String(error)),
          });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [entry, index]);

  if (!entry?.conformance) return { data: null, loading: false, error: null };
  if (result?.entry !== entry) return { data: null, loading: true, error: null };
  return { data: result.data, loading: false, error: result.error };
}
