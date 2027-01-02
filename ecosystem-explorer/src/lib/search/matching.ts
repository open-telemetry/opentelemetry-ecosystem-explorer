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
 * Ecosystem-agnostic matching engine: case-insensitive substring matching,
 * per-term fallback matching, and relevance ranking. Knows nothing about any
 * ecosystem — it operates purely on the generic `SearchResult` shape, so every
 * source ranks by the same rules.
 */

import type { SearchResult } from "./types";

/** Canonical comparison form for every substring scan: trimmed + lowercased. */
export function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

export function isPathKeyword(keyword: string, path: string): boolean {
  return normalizeText(keyword) === normalizeText(path);
}

function queryTerms(normalizedQuery: string): string[] {
  return normalizedQuery.split(/\s+/).filter(Boolean);
}

/**
 * Lower rank = better match. Title beats description beats keyword, and an exact title beats one
 * that starts with the query, which beats one that only contains it.
 */
function getMatchRank(result: SearchResult, normalizedQuery: string): number {
  const title = normalizeText(result.title);
  const description = normalizeText(result.description);
  const keywords = (result.keywords ?? []).map(normalizeText);
  const termKeywords = keywords.filter((keyword) => !isPathKeyword(keyword, result.path));

  if (title === normalizedQuery) return 0;
  if (title.startsWith(normalizedQuery)) return 1;
  if (title.includes(normalizedQuery)) return 2;
  if (description.includes(normalizedQuery)) return 3;
  if (keywords.some((keyword) => keyword.includes(normalizedQuery))) return 4;

  const terms = queryTerms(normalizedQuery);
  const termRanks = terms.map((term) => {
    if (title.includes(term)) return 0;
    if (description.includes(term)) return 1;
    if (termKeywords.some((keyword) => keyword.includes(term))) return 2;
    return Number.POSITIVE_INFINITY;
  });
  return termRanks.every(Number.isFinite)
    ? 5 + termRanks.reduce((total, rank) => total + rank, 0)
    : Number.MAX_SAFE_INTEGER;
}

/** Sorts by match rank, breaking ties alphabetically by title. Mutates in place. */
export function sortResults(results: SearchResult[], normalizedQuery: string): SearchResult[] {
  const rankedResults = results.map((result) => ({
    result,
    rank: getMatchRank(result, normalizedQuery),
  }));
  rankedResults.sort((left, right) => {
    const rankDifference = left.rank - right.rank;
    return rankDifference || left.result.title.localeCompare(right.result.title);
  });

  for (let index = 0; index < rankedResults.length; index++) {
    results[index] = rankedResults[index].result;
  }
  return results;
}

/**
 * True when the full query appears in any value or every query term appears in
 * at least one value. Matching is case-insensitive.
 */
export function matchesSearch(query: string, ...values: Array<string | null | undefined>): boolean {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return true;

  const fields = values.map((value) => normalizeText(value ?? ""));
  if (fields.some((field) => field.includes(normalizedQuery))) return true;

  const terms = queryTerms(normalizedQuery);
  return terms.every((term) => fields.some((field) => field.includes(term)));
}
