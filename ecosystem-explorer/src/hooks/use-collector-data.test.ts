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
  useCollectorComponents,
  useCollectorComponent,
  useCollectorDeprecations,
  useComponentVersions,
  useComponentReadme,
} from "./use-collector-data";
import type { CollectorComponent, IndexComponent } from "@/types/collector";

vi.mock("@/lib/api/collector-data", () => ({
  loadDeprecationsIndex: vi.fn(),
  loadComponentReadme: vi.fn(),
  loadComponent: vi.fn(),
  loadComponentVersions: vi.fn(),
  loadAllComponents: vi.fn(),
}));

import * as collectorData from "@/lib/api/collector-data";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useComponentReadme", () => {
  it("should start in loading state so callers don't render an empty/error state first", () => {
    (collectorData.loadComponentReadme as ReturnType<typeof vi.fn>).mockReturnValue(
      new Promise(() => {})
    );

    const { result } = renderHook(() => useComponentReadme("otlpreceiver", "abc123"));

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("should load the readme successfully", async () => {
    (collectorData.loadComponentReadme as ReturnType<typeof vi.fn>).mockResolvedValue(
      "# Readme content"
    );

    const { result } = renderHook(() => useComponentReadme("otlpreceiver", "abc123"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.data).toBe("# Readme content");
    expect(result.current.error).toBeNull();
  });

  it("should settle to a non-loading, no-data state without fetching when markdownHash is missing", async () => {
    const { result } = renderHook(() => useComponentReadme("otlpreceiver", null));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
    expect(collectorData.loadComponentReadme).not.toHaveBeenCalled();
  });

  it("should surface a fetch failure as an error rather than throwing", async () => {
    (collectorData.loadComponentReadme as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("network error")
    );

    const { result } = renderHook(() => useComponentReadme("otlpreceiver", "abc123"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it("should not return the previous readme on the first render after the request changes", async () => {
    vi.mocked(collectorData.loadComponentReadme).mockImplementation((_name, hash) =>
      hash === "abc123" ? Promise.resolve("# Readme A") : new Promise(() => {})
    );

    const renders: Array<{ hash: string; data: string | null }> = [];
    const { result, rerender } = renderHook(
      ({ hash }) => {
        const state = useComponentReadme("component", hash);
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

describe("useComponentVersions", () => {
  it("should not return the previous component's versions on the first render after the request changes", async () => {
    const versionsA = ["0.1.0"];
    vi.mocked(collectorData.loadComponentVersions).mockImplementation((_distribution, name) =>
      name === "component-a" ? Promise.resolve(versionsA) : new Promise(() => {})
    );

    const renders: Array<{ name: string; data: string[] | null }> = [];
    const { result, rerender } = renderHook(
      ({ name }) => {
        const state = useComponentVersions("contrib", name);
        renders.push({ name, data: state.data });
        return state;
      },
      { initialProps: { name: "component-a" } }
    );

    await waitFor(() => expect(result.current.data).toBe(versionsA));
    rerender({ name: "component-b" });

    const rendersForB = renders.filter((render) => render.name === "component-b");
    expect(rendersForB.length).toBeGreaterThan(0);
    expect(rendersForB.every((render) => render.data === null)).toBe(true);
    expect(result.current.loading).toBe(true);
  });
});

describe("useCollectorComponent", () => {
  it("should not return the previous component on the first render after the request changes", async () => {
    const componentA = { name: "component-a" } as CollectorComponent;
    vi.mocked(collectorData.loadComponent).mockImplementation((_distribution, name) =>
      name === "component-a" ? Promise.resolve(componentA) : new Promise(() => {})
    );

    const renders: Array<{ name: string; data: CollectorComponent | null }> = [];
    const { result, rerender } = renderHook(
      ({ name }) => {
        const state = useCollectorComponent("contrib", name, "0.1.0");
        renders.push({ name, data: state.data });
        return state;
      },
      { initialProps: { name: "component-a" } }
    );

    await waitFor(() => expect(result.current.data).toBe(componentA));
    rerender({ name: "component-b" });

    const rendersForB = renders.filter((render) => render.name === "component-b");
    expect(rendersForB.length).toBeGreaterThan(0);
    expect(rendersForB.every((render) => render.data === null)).toBe(true);
    expect(result.current.loading).toBe(true);
  });
});

describe("useCollectorDeprecations", () => {
  it("loads the deprecations index when enabled", async () => {
    const index = { ecosystem: "collector", components: [] };
    vi.mocked(collectorData.loadDeprecationsIndex).mockResolvedValue(index);

    const { result } = renderHook(() => useCollectorDeprecations(true));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(index);
  });

  it("does not fetch when disabled", async () => {
    const { result } = renderHook(() => useCollectorDeprecations(false));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(collectorData.loadDeprecationsIndex).not.toHaveBeenCalled();
  });
});

describe("useCollectorComponents", () => {
  it("stays disabled and does not fetch when version is null", async () => {
    const { result } = renderHook(() => useCollectorComponents(null));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
    expect(collectorData.loadAllComponents).not.toHaveBeenCalled();
  });

  it("loads active catalog when version is empty string or undefined", async () => {
    const mockData: IndexComponent[] = [
      { id: "core-otlp", name: "otlp", type: "receiver", distribution: "core" },
    ];
    vi.mocked(collectorData.loadAllComponents).mockResolvedValue(mockData);

    const { result } = renderHook(() => useCollectorComponents(""));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(mockData);
    expect(collectorData.loadAllComponents).toHaveBeenCalledWith();
  });

  it("loads specific version when version is provided", async () => {
    const mockData: IndexComponent[] = [
      { id: "core-otlp", name: "otlp", type: "receiver", distribution: "core" },
    ];
    vi.mocked(collectorData.loadAllComponents).mockResolvedValue(mockData);

    const { result } = renderHook(() => useCollectorComponents("0.150.0"));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(mockData);
    expect(collectorData.loadAllComponents).toHaveBeenCalledWith("0.150.0");
  });
});
