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
import { describe, it, expect, vi, beforeEach } from "vite-plus/test";
import { renderHook, waitFor } from "@testing-library/react";
import {
  useInstrumentation,
  useInstrumentations,
  useLibraryReadme,
} from "./use-javaagent-data";

vi.mock("@/lib/api/javaagent-data", () => ({
  loadLibraryReadme: vi.fn(),
  loadInstrumentation: vi.fn(),
  loadAllInstrumentations: vi.fn(),
}));

import * as javaagentData from "@/lib/api/javaagent-data";
import type { InstrumentationData, InstrumentationListEntry } from "@/types/javaagent";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useLibraryReadme", () => {
  it("should start in loading state so callers don't render an empty/error state first", () => {
    (javaagentData.loadLibraryReadme as ReturnType<typeof vi.fn>).mockReturnValue(
      new Promise(() => {})
    );

    const { result } = renderHook(() => useLibraryReadme("some-library", "abc123"));

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("should load the readme successfully", async () => {
    (javaagentData.loadLibraryReadme as ReturnType<typeof vi.fn>).mockResolvedValue(
      "# Readme content"
    );

    const { result } = renderHook(() => useLibraryReadme("some-library", "abc123"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.data).toBe("# Readme content");
    expect(result.current.error).toBeNull();
  });

  it("should not return the previous readme on the first render after the request changes", async () => {
    vi.mocked(javaagentData.loadLibraryReadme).mockImplementation((_name, hash) =>
      hash === "abc123" ? Promise.resolve("# Readme A") : new Promise(() => {})
    );

    const renders: Array<{ hash: string; data: string | null }> = [];
    const { result, rerender } = renderHook(
      ({ hash }) => {
        const state = useLibraryReadme("some-library", hash);
        renders.push({ hash, data: state.data });
        return state;
      },
      { initialProps: { hash: "abc123" } }
    );

    await waitFor(() => expect(result.current.data).toBe("# Readme A"));
    rerender({ hash: "def456" });

    const rendersForB = renders.filter((render) => render.hash === "def456");
    expect(rendersForB.length).toBeGreaterThan(0);
    expect(rendersForB.every((render) => render.data === null)).toBe(true);
    expect(result.current.loading).toBe(true);
  });
});

describe("useInstrumentation", () => {
  it("should not return the previous instrumentation on the first render after the request changes", async () => {
    const instrumentationA = { name: "a" } as InstrumentationData;
    vi.mocked(javaagentData.loadInstrumentation).mockImplementation((_name, version) =>
      version === "1.0.0" ? Promise.resolve(instrumentationA) : new Promise(() => {})
    );

    const renders: Array<{ version: string; data: InstrumentationData | null }> = [];
    const { result, rerender } = renderHook(
      ({ name, version }) => {
        const state = useInstrumentation(name, version);
        renders.push({ version, data: state.data });
        return state;
      },
      { initialProps: { name: "a", version: "1.0.0" } }
    );

    await waitFor(() => expect(result.current.data).toBe(instrumentationA));
    rerender({ name: "b", version: "2.0.0" });

    const rendersForB = renders.filter((render) => render.version === "2.0.0");
    expect(rendersForB.length).toBeGreaterThan(0);
    expect(rendersForB.every((render) => render.data === null)).toBe(true);
    expect(result.current.loading).toBe(true);
  });
});

describe("useInstrumentations", () => {
  const loadAll = () => javaagentData.loadAllInstrumentations as ReturnType<typeof vi.fn>;
  const inventoryA = [{ name: "a" }] as unknown as InstrumentationListEntry[];
  const inventoryB = [{ name: "b" }] as unknown as InstrumentationListEntry[];

  it("should not return the previous version's data on the first render after a version change", async () => {
    loadAll().mockImplementation((version: string) =>
      version === "1.0.0" ? Promise.resolve(inventoryA) : new Promise(() => {})
    );

    // Record every render: act() flushes the effect before result.current can be
    // read, so asserting on result.current alone would miss the stale render.
    const renders: Array<{ version: string; data: InstrumentationListEntry[] | null }> = [];
    const { result, rerender } = renderHook(
      ({ version }) => {
        const state = useInstrumentations(version);
        renders.push({ version, data: state.data });
        return state;
      },
      { initialProps: { version: "1.0.0" } }
    );

    await waitFor(() => {
      expect(result.current.data).toBe(inventoryA);
    });

    rerender({ version: "2.0.0" });

    const rendersForB = renders.filter((r) => r.version === "2.0.0");
    expect(rendersForB.length).toBeGreaterThan(0);
    expect(rendersForB.every((r) => r.data === null)).toBe(true);
    expect(result.current.loading).toBe(true);
  });

  it("should load the new version's data after a version change", async () => {
    loadAll().mockImplementation((version: string) =>
      Promise.resolve(version === "1.0.0" ? inventoryA : inventoryB)
    );

    const { result, rerender } = renderHook(({ version }) => useInstrumentations(version), {
      initialProps: { version: "1.0.0" },
    });

    await waitFor(() => {
      expect(result.current.data).toBe(inventoryA);
    });

    rerender({ version: "2.0.0" });

    await waitFor(() => {
      expect(result.current.data).toBe(inventoryB);
    });
    expect(result.current.loading).toBe(false);
  });

  it("should report not loading when no version is selected", async () => {
    const { result } = renderHook(() => useInstrumentations(""));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.data).toBeNull();
    expect(loadAll()).not.toHaveBeenCalled();
  });
});
