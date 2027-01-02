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
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as collectorData from "@/lib/api/collector-data";
import type { IndexComponent, VersionsIndex } from "@/types/collector";
import { CollectorListPageV1 } from "@/v1/features/list/list-page";

vi.mock("@/lib/api/collector-data", () => ({
  loadVersions: vi.fn(),
  loadAllComponents: vi.fn(),
  loadDeprecationsIndex: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const mockVersions: VersionsIndex = {
  versions: [
    { version: "0.150.0", is_latest: true },
    { version: "0.149.0", is_latest: false },
  ],
};

const mockComponents: IndexComponent[] = [
  {
    id: "core-otlpreceiver",
    name: "otlpreceiver",
    type: "receiver",
    distribution: "core",
    display_name: "OTLP Receiver",
    description: "Receives OTLP telemetry.",
    stability: "stable",
    signals: ["traces", "metrics", "logs"],
  },
];

describe("CollectorListPageV1 real-hooks loading transitions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("never flashes the empty state while loading a valid ?version=", async () => {
    const versionsDeferred = deferred<VersionsIndex>();
    const componentsDeferred = deferred<IndexComponent[]>();

    vi.mocked(collectorData.loadVersions).mockReturnValue(versionsDeferred.promise);
    vi.mocked(collectorData.loadAllComponents).mockReturnValue(componentsDeferred.promise);

    const { container } = render(
      <MemoryRouter initialEntries={["/collector/components?version=0.150.0"]}>
        <Routes>
          <Route path="/collector/components" element={<CollectorListPageV1 />} />
        </Routes>
      </MemoryRouter>
    );

    let sawEmptyState = false;
    let sawZeroCount = false;
    const inspectDom = () => {
      const text = container.textContent ?? "";
      if (text.includes("No matching components")) sawEmptyState = true;
      if (text.includes("Showing 0 of 0")) sawZeroCount = true;
    };

    inspectDom();
    const observer = new MutationObserver(inspectDom);
    observer.observe(container, { childList: true, subtree: true, characterData: true });

    try {
      expect(screen.getByRole("status")).toHaveTextContent("Loading components…");
      expect(collectorData.loadAllComponents).not.toHaveBeenCalled();

      // Resolve versions index first — useCollectorComponents transitions from null -> "0.150.0".
      await act(async () => {
        versionsDeferred.resolve(mockVersions);
        await versionsDeferred.promise;
      });

      expect(collectorData.loadAllComponents).toHaveBeenCalledWith("0.150.0");
      expect(screen.getByRole("status")).toHaveTextContent("Loading components…");
      expect(screen.queryByText("No matching components")).not.toBeInTheDocument();

      // Resolve components payload.
      await act(async () => {
        componentsDeferred.resolve(mockComponents);
        await componentsDeferred.promise;
      });

      expect(screen.getByText("OTLP Receiver")).toBeInTheDocument();
      expect(screen.getByText("Showing 1 of 1 (1 total)")).toBeInTheDocument();
      expect(sawEmptyState).toBe(false);
      expect(sawZeroCount).toBe(false);
    } finally {
      observer.disconnect();
    }
  });
});
