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
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/search", () => ({
  search: vi.fn(),
}));

import { search, type SearchResult } from "@/lib/search";
import { useSearch } from "./use-search";

const mockedSearch = vi.mocked(search);

const result: SearchResult = {
  title: "Kafka Receiver",
  description: "Receives messages from Apache Kafka",
  path: "/collector/components/contrib/kafkareceiver",
  type: "item",
  ecosystem: "collector",
};

// renderHook flushes effects inside act(), so `result.current` only shows the state after the
// search has started. Recording every render also captures the one before it, which a browser
// paints.
function renderRecorded(initialQuery: string) {
  const renders: ReturnType<typeof useSearch>[] = [];
  const hook = renderHook(
    ({ q }) => {
      const state = useSearch(q);
      renders.push(state);
      return state;
    },
    { initialProps: { q: initialQuery } }
  );
  return { renders, ...hook };
}

afterEach(() => {
  mockedSearch.mockReset();
});

describe("useSearch", () => {
  it("reports loading on the first render of a query, before the search starts", () => {
    mockedSearch.mockReturnValue(new Promise(() => {}));
    const { renders } = renderRecorded("kafka");

    expect(renders[0]).toEqual({ data: [], loading: true, error: null });
  });

  it("settles with the engine's results", async () => {
    mockedSearch.mockResolvedValue([result]);
    const { result: hook } = renderRecorded("kafka");

    await waitFor(() => expect(hook.current.loading).toBe(false));
    expect(hook.current).toMatchObject({ data: [result], loading: false, error: null });
  });

  it("settles a blank query without searching", async () => {
    const { result: hook } = renderRecorded("   ");

    await waitFor(() => expect(hook.current.loading).toBe(false));
    expect(mockedSearch).not.toHaveBeenCalled();
    expect(hook.current.data).toEqual([]);
  });

  it("does not carry an error over to the next query", async () => {
    mockedSearch.mockRejectedValueOnce(new Error("index unavailable"));
    const { renders, result: hook, rerender } = renderRecorded("kafka");
    await waitFor(() => expect(hook.current.error).not.toBeNull());

    mockedSearch.mockReturnValue(new Promise(() => {}));
    renders.length = 0;
    rerender({ q: "redis" });

    expect(renders[0]).toMatchObject({ loading: true, error: null });
  });
});
