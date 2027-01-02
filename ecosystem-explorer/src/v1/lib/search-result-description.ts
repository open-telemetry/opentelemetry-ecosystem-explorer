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
import type { TFunction } from "i18next";
import type { SearchResult } from "@/lib/search";
import { stripMarkdownLinks } from "@/v1/lib/strip-markdown-links";

/**
 * A result's description, or its ecosystem's translated fallback when it has none. Results are
 * cached across language changes, so the fallback is translated here, not stored on them.
 */
export function searchResultDescription(result: SearchResult, t: TFunction<"home">): string {
  return (
    (result.description && stripMarkdownLinks(result.description)) ||
    (result.ecosystem
      ? t(`homeV1.search.fallbackDescriptions.${result.ecosystem}`, { defaultValue: "" })
      : "")
  );
}

/** The same description for a `title` attribute, which shows backticks literally. */
export function searchResultHoverTitle(result: SearchResult, t: TFunction<"home">): string {
  return searchResultDescription(result, t).replace(/`([^`]+)`/g, "$1");
}
