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
import { describe, expect, it } from "vite-plus/test";
import type { SearchResult } from "@/lib/search";
import {
  countByEcosystem,
  parseSearchPageParams,
  searchPageHref,
  serializeSearchPageParams,
} from "./search-page-params";

const parse = (qs: string) => parseSearchPageParams(new URLSearchParams(qs));

describe("parseSearchPageParams", () => {
  it("defaults to an empty query, every ecosystem and the first page", () => {
    expect(parse("")).toEqual({ q: "", ecosystem: null, page: 1 });
  });

  it("reads a valid query, ecosystem and page", () => {
    expect(parse("q=http+client&ecosystem=collector&page=3")).toEqual({
      q: "http client",
      ecosystem: "collector",
      page: 3,
    });
  });

  it.each(["nope", "toString", "__proto__", ""])("ignores the unknown ecosystem %j", (value) => {
    expect(parse(`q=x&ecosystem=${value}`).ecosystem).toBeNull();
  });

  it.each(["0", "-1", "2abc", "1.5", "abc", ""])("falls back to page 1 for %j", (value) => {
    expect(parse(`q=x&page=${value}`).page).toBe(1);
  });
});

describe("serializeSearchPageParams", () => {
  it("omits default values and a blank query", () => {
    expect(serializeSearchPageParams({ q: "kafka", ecosystem: null, page: 1 }).toString()).toBe(
      "q=kafka"
    );
    expect(serializeSearchPageParams({ q: "  ", ecosystem: null, page: 1 }).toString()).toBe("");
  });

  it("keeps the query as typed, so a trailing space survives the URL round trip", () => {
    const params = { q: "kafka ", ecosystem: null, page: 1 };
    expect(parseSearchPageParams(serializeSearchPageParams(params)).q).toBe("kafka ");
  });

  it("round-trips through parseSearchPageParams", () => {
    const params = { q: "http client", ecosystem: "java-agent" as const, page: 2 };
    expect(parseSearchPageParams(serializeSearchPageParams(params))).toEqual(params);
  });
});

describe("searchPageHref", () => {
  it("links to the results page for a query", () => {
    expect(searchPageHref(" http client ")).toBe("/search?q=http+client");
  });

  it("links to the bare page for a blank query", () => {
    expect(searchPageHref("  ")).toBe("/search");
  });
});

describe("countByEcosystem", () => {
  it("counts every ecosystem, including those with no results", () => {
    const results = [
      { ecosystem: "collector" },
      { ecosystem: "collector" },
      { ecosystem: "java-agent" },
      {},
    ] as SearchResult[];
    expect(countByEcosystem(results)).toEqual({
      "java-agent": 1,
      collector: 2,
      python: 0,
      page: 0,
    });
  });
});
