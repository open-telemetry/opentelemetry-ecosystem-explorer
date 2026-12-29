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
import type { SearchResult, SearchResultEcosystem } from "@/lib/search";

const SEARCH_PATH = "/search";
export const SEARCH_PAGE_SIZE = 25;

// Listed in display order. Keying by the union makes a new ecosystem fail typecheck until it is
// added here.
const ECOSYSTEMS: Record<SearchResultEcosystem, true> = {
  "java-agent": true,
  collector: true,
  python: true,
  page: true,
};

export const SEARCH_ECOSYSTEMS = Object.keys(ECOSYSTEMS) as SearchResultEcosystem[];

export interface SearchPageParams {
  q: string;
  ecosystem: SearchResultEcosystem | null;
  page: number;
}

function isEcosystem(value: string): value is SearchResultEcosystem {
  return Object.hasOwn(ECOSYSTEMS, value);
}

export function parseSearchPageParams(params: URLSearchParams): SearchPageParams {
  const ecosystem = params.get("ecosystem") ?? "";
  const page = params.get("page") ?? "";
  return {
    q: params.get("q") ?? "",
    ecosystem: isEcosystem(ecosystem) ? ecosystem : null,
    page: /^\d+$/.test(page) && Number(page) >= 1 ? Number(page) : 1,
  };
}

// `q` is stored as typed, not trimmed: the page's input reads it back from the URL, so trimming
// here would delete a trailing space while the user is still typing the next word.
export function serializeSearchPageParams({ q, ecosystem, page }: SearchPageParams) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q);
  if (ecosystem) params.set("ecosystem", ecosystem);
  if (page > 1) params.set("page", String(page));
  return params;
}

export function searchPageHref(q: string): string {
  const qs = serializeSearchPageParams({ q: q.trim(), ecosystem: null, page: 1 }).toString();
  return qs ? `${SEARCH_PATH}?${qs}` : SEARCH_PATH;
}

export function countByEcosystem(results: SearchResult[]): Record<SearchResultEcosystem, number> {
  const counts: Record<SearchResultEcosystem, number> = {
    "java-agent": 0,
    collector: 0,
    python: 0,
    page: 0,
  };
  for (const result of results) {
    if (result.ecosystem) counts[result.ecosystem] += 1;
  }
  return counts;
}
