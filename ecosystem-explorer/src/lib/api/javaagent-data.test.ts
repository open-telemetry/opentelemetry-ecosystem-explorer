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
import { describe, it, expect, beforeEach, afterEach, vi } from "vite-plus/test";
import "fake-indexeddb/auto";
import * as javaagentData from "./javaagent-data";
import * as idbCache from "./idb-cache";
import type {
  VersionsIndex,
  VersionManifest,
  InstrumentationData,
  InstrumentationIndex,
} from "@/types/javaagent";

declare const global: typeof globalThis;

describe("javaagent-data", () => {
  const mockVersionsIndex: VersionsIndex = {
    versions: [
      { version: "2.10.0", is_latest: true },
      { version: "2.9.0", is_latest: false },
    ],
  };

  const mockVersionManifest: VersionManifest = {
    version: "2.10.0",
    instrumentations: {
      "akka-actor": "abc123",
      "spring-webmvc": "def456",
    },
  };

  const mockInstrumentationData: InstrumentationData = {
    name: "akka-actor",
    display_name: "Akka Actor",
    description: "Instrumentation for Akka Actor",
    minimum_java_version: 8,
    scope: {
      name: "io.opentelemetry.akka-actor",
    },
  };

  const mockBundle = [{ ...mockInstrumentationData, has_spans: true, _is_custom: false }];

  beforeEach(async () => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
    await idbCache.clearAllCached();
    idbCache.closeDB();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    idbCache.closeDB();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe("loadVersions", () => {
    it("should fetch and cache versions index on cache miss", async () => {
      const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
      const setCachedSpy = vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => mockVersionsIndex,
      });

      const result = await javaagentData.loadVersions();

      expect(result).toEqual(mockVersionsIndex);
      expect(getCachedSpy).toHaveBeenCalledWith("versions-index", idbCache.STORES.METADATA, {
        immutable: false,
      });
      expect(global.fetch).toHaveBeenCalledWith("/data/javaagent/versions-index.json");
      expect(setCachedSpy).toHaveBeenCalledWith(
        "versions-index",
        mockVersionsIndex,
        idbCache.STORES.METADATA
      );
    });

    it("should return cached data on cache hit without fetching", async () => {
      const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue(mockVersionsIndex);
      const setCachedSpy = vi.spyOn(idbCache, "setCached");

      const result = await javaagentData.loadVersions();

      expect(result).toEqual(mockVersionsIndex);
      expect(getCachedSpy).toHaveBeenCalledWith("versions-index", idbCache.STORES.METADATA, {
        immutable: false,
      });
      expect(global.fetch).not.toHaveBeenCalled();
      expect(setCachedSpy).not.toHaveBeenCalled();
    });

    it("should propagate fetch errors", async () => {
      vi.spyOn(idbCache, "getCached").mockResolvedValue(null);

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      await expect(javaagentData.loadVersions()).rejects.toThrow(
        /Failed to load versions-index from .*: 404 Not Found/
      );
    });

    it("should propagate network errors", async () => {
      vi.spyOn(idbCache, "getCached").mockResolvedValue(null);

      (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

      await expect(javaagentData.loadVersions()).rejects.toThrow("Network error");
    });

    it("should bypass cache and re-fetch when cached versions list is empty", async () => {
      const staleData: VersionsIndex = { versions: [] };
      const freshData: VersionsIndex = {
        versions: [{ version: "2.10.0", is_latest: true }],
      };

      vi.spyOn(idbCache, "getCached").mockResolvedValue(staleData);
      vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => freshData,
      });

      const result = await javaagentData.loadVersions();

      expect(result).toEqual(freshData);
      expect(global.fetch).toHaveBeenCalledWith("/data/javaagent/versions-index.json");
    });

    it("should deduplicate concurrent requests to the same resource", async () => {
      vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
      vi.spyOn(idbCache, "setCached").mockResolvedValue();

      let fetchResolve: (value: unknown) => void;
      const fetchPromise = new Promise((resolve) => {
        fetchResolve = resolve;
      });

      (global.fetch as ReturnType<typeof vi.fn>).mockReturnValue(fetchPromise);

      const request1 = javaagentData.loadVersions();
      const request2 = javaagentData.loadVersions();
      const request3 = javaagentData.loadVersions();

      await Promise.resolve(); // Allow microtasks to run
      expect(global.fetch).toHaveBeenCalledTimes(1);

      fetchResolve!({
        ok: true,
        json: async () => mockVersionsIndex,
      });

      const [result1, result2, result3] = await Promise.all([request1, request2, request3]);

      expect(result1).toEqual(mockVersionsIndex);
      expect(result2).toEqual(mockVersionsIndex);
      expect(result3).toEqual(mockVersionsIndex);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("loadVersionManifest", () => {
    it("should fetch and cache version manifest on cache miss", async () => {
      const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
      const setCachedSpy = vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => mockVersionManifest,
      });

      const result = await javaagentData.loadVersionManifest("2.10.0");

      expect(result).toEqual(mockVersionManifest);
      expect(getCachedSpy).toHaveBeenCalledWith("manifest-2.10.0", idbCache.STORES.METADATA, {
        immutable: false,
      });
      expect(global.fetch).toHaveBeenCalledWith("/data/javaagent/versions/2.10.0-index.json");
      expect(setCachedSpy).toHaveBeenCalledWith(
        "manifest-2.10.0",
        mockVersionManifest,
        idbCache.STORES.METADATA
      );
    });

    it("should return cached data on cache hit", async () => {
      vi.spyOn(idbCache, "getCached").mockResolvedValue(mockVersionManifest);

      const result = await javaagentData.loadVersionManifest("2.10.0");

      expect(result).toEqual(mockVersionManifest);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("loadIndex", () => {
    const mockIndex: InstrumentationIndex = {
      ecosystem: "javaagent",
      components: [
        {
          name: "akka-actor-2.3",
          display_name: "Akka Actor",
          description: "Akka actor instrumentation",
          has_telemetry: true,
          has_standalone_library: false,
          search_terms: ["io.opentelemetry.akka-actor-2.3"],
        },
      ],
    };

    it("should fetch and cache the index on cache miss", async () => {
      const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
      const setCachedSpy = vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => mockIndex,
      });

      const result = await javaagentData.loadIndex();

      expect(result).toEqual(mockIndex);
      expect(getCachedSpy).toHaveBeenCalledWith(
        "javaagent-instrumentation-index",
        idbCache.STORES.METADATA,
        { immutable: false }
      );
      expect(global.fetch).toHaveBeenCalledWith("/data/javaagent/index.json");
      expect(setCachedSpy).toHaveBeenCalledWith(
        "javaagent-instrumentation-index",
        mockIndex,
        idbCache.STORES.METADATA
      );
    });

    it("should return cached data on cache hit", async () => {
      vi.spyOn(idbCache, "getCached").mockResolvedValue(mockIndex);

      const result = await javaagentData.loadIndex();

      expect(result).toEqual(mockIndex);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe("loadInstrumentation", () => {
    it("should load instrumentation using manifest hash", async () => {
      const getCachedSpy = vi
        .spyOn(idbCache, "getCached")
        .mockImplementation(async (key: string) => {
          if (key === "manifest-2.10.0") return mockVersionManifest;
          if (key === "instrumentation-abc123") return mockInstrumentationData;
          return null;
        });

      const result = await javaagentData.loadInstrumentation("akka-actor", "2.10.0");

      expect(result).toEqual({ ...mockInstrumentationData, _is_custom: false });
      expect(getCachedSpy).toHaveBeenCalledWith("manifest-2.10.0", idbCache.STORES.METADATA, {
        immutable: false,
      });
      expect(getCachedSpy).toHaveBeenCalledWith(
        "instrumentation-abc123",
        idbCache.STORES.INSTRUMENTATIONS,
        { immutable: true }
      );
    });

    it("should fetch instrumentation if not cached", async () => {
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) => {
        if (key === "manifest-2.10.0") return mockVersionManifest;
        return null;
      });
      vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => mockInstrumentationData,
      });

      const result = await javaagentData.loadInstrumentation("akka-actor", "2.10.0");

      expect(result).toEqual({ ...mockInstrumentationData, _is_custom: false });
      expect(global.fetch).toHaveBeenCalledWith(
        "/data/javaagent/instrumentations/akka-actor/akka-actor-abc123.json"
      );
    });

    it("should throw error for non-existent instrumentation", async () => {
      vi.spyOn(idbCache, "getCached").mockResolvedValue(mockVersionManifest);

      await expect(javaagentData.loadInstrumentation("non-existent", "2.10.0")).rejects.toThrow(
        'Instrumentation "non-existent" not found in version 2.10.0'
      );
    });

    it("should throw error for non-existent instrumentation when manifest is provided", async () => {
      await expect(
        javaagentData.loadInstrumentation("non-existent", "2.10.0", mockVersionManifest)
      ).rejects.toThrow('Instrumentation "non-existent" not found in version 2.10.0');
    });
  });

  describe("immutable call sites", () => {
    it.each([
      {
        key: "instrumentation-abc123",
        seeded: mockInstrumentationData,
        load: () => javaagentData.loadInstrumentation("akka-actor", "2.10.0", mockVersionManifest),
        expected: { ...mockInstrumentationData, _is_custom: false },
      },
      {
        key: "bundle-2.10.0-bundlehash",
        seeded: mockBundle,
        load: () => javaagentData.loadInstrumentationBundle("2.10.0", "bundlehash"),
        expected: mockBundle,
      },
    ])(
      "keeps serving $key across a deploy and a day, without refetching",
      async ({ key, seeded, load, expected }) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.stubEnv("DATA_CONTENT_ID", "previous-build");
        await idbCache.setCached(key, seeded, idbCache.STORES.INSTRUMENTATIONS);

        vi.advanceTimersByTime(48 * 60 * 60 * 1000);
        vi.stubEnv("DATA_CONTENT_ID", "next-build");
        (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("offline"));

        const result = await load();

        expect(result).toEqual(expected);
        expect(global.fetch).not.toHaveBeenCalled();
      }
    );
  });

  describe("loadAllInstrumentations (bundle path)", () => {
    // versions-index advertising a bundle hash for 2.10.0.
    const versionsIndexWithBundle: VersionsIndex = {
      versions: [
        { version: "2.10.0", is_latest: true, bundle_hash: "bundlehash" },
        { version: "2.9.0", is_latest: false },
      ],
    };

    it("loads the single per-version bundle when the index advertises a bundle hash", async () => {
      const bundle = [
        { ...mockInstrumentationData, name: "akka-actor", has_spans: true, _is_custom: false },
      ];
      const getCachedSpy = vi
        .spyOn(idbCache, "getCached")
        .mockImplementation(async (key: string) => {
          if (key === "versions-index") return versionsIndexWithBundle;
          if (key === "bundle-2.10.0-bundlehash") return bundle;
          return null;
        });

      const result = await javaagentData.loadAllInstrumentations("2.10.0");

      expect(result).toEqual(bundle);
      expect(getCachedSpy).toHaveBeenCalledWith(
        "bundle-2.10.0-bundlehash",
        idbCache.STORES.INSTRUMENTATIONS,
        { immutable: true }
      );
      // The manifest fan-out must not run when the bundle succeeds.
      const manifestCalls = getCachedSpy.mock.calls.filter((call) => call[0] === "manifest-2.10.0");
      expect(manifestCalls).toHaveLength(0);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("falls back to the fan-out when the bundle fetch fails", async () => {
      const akkaData = {
        ...mockInstrumentationData,
        name: "akka-actor",
        scope: { name: "io.opentelemetry.akka-actor" },
      };
      const springData = {
        ...mockInstrumentationData,
        name: "spring-webmvc",
        scope: { name: "io.opentelemetry.spring-webmvc" },
      };
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) => {
        if (key === "versions-index") return versionsIndexWithBundle;
        // Bundle not cached; the network fetch (below) 404s, forcing fallback.
        if (key === "manifest-2.10.0") return mockVersionManifest;
        if (key === "instrumentation-abc123") return akkaData;
        if (key === "instrumentation-def456") return springData;
        return null;
      });
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      const result = await javaagentData.loadAllInstrumentations("2.10.0");

      expect(result).toHaveLength(2);
      expect(result).toContainEqual(
        expect.objectContaining({
          name: "akka-actor",
          scope: { name: "io.opentelemetry.akka-actor" },
          display_name: "Akka Actor",
          description: "Instrumentation for Akka Actor",
          has_spans: false,
          has_metrics: false,
          _is_custom: false,
        })
      );
      expect(result).toContainEqual(
        expect.objectContaining({
          name: "spring-webmvc",
          scope: { name: "io.opentelemetry.spring-webmvc" },
          has_spans: false,
          has_metrics: false,
          _is_custom: false,
        })
      );
    });
  });

  describe("loadAllInstrumentations (fan-out fallback)", () => {
    // versions-index WITHOUT a bundle hash forces the per-instrumentation fan-out.
    const akkaData = {
      ...mockInstrumentationData,
      name: "akka-actor",
      scope: { name: "io.opentelemetry.akka-actor" },
    };
    const springData = {
      ...mockInstrumentationData,
      name: "spring-webmvc",
      scope: { name: "io.opentelemetry.spring-webmvc" },
      telemetry: [{ when: "default", events: [{ name: "spring.webmvc.request" }] }],
    };

    it("should load all instrumentations from manifest", async () => {
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) => {
        if (key === "versions-index") return mockVersionsIndex;
        if (key === "manifest-2.10.0") return mockVersionManifest;
        if (key === "instrumentation-abc123") return akkaData;
        if (key === "instrumentation-def456") return springData;
        return null;
      });

      const result = await javaagentData.loadAllInstrumentations("2.10.0");

      expect(result).toHaveLength(2);
      expect(result).toContainEqual(
        expect.objectContaining({
          name: "akka-actor",
          scope: { name: "io.opentelemetry.akka-actor" },
          display_name: "Akka Actor",
          description: "Instrumentation for Akka Actor",
          has_spans: false,
          has_metrics: false,
          has_events: false,
          _is_custom: false,
        })
      );
      expect(result).toContainEqual(
        expect.objectContaining({
          name: "spring-webmvc",
          scope: { name: "io.opentelemetry.spring-webmvc" },
          has_spans: false,
          has_metrics: false,
          has_events: true,
          _is_custom: false,
        })
      );
    });

    it("should only load manifest once for all instrumentations", async () => {
      const getCachedSpy = vi
        .spyOn(idbCache, "getCached")
        .mockImplementation(async (key: string) => {
          if (key === "versions-index") return mockVersionsIndex;
          if (key === "manifest-2.10.0") return mockVersionManifest;
          if (key === "instrumentation-abc123") return akkaData;
          if (key === "instrumentation-def456") return springData;
          return null;
        });

      await javaagentData.loadAllInstrumentations("2.10.0");

      const manifestCalls = getCachedSpy.mock.calls.filter((call) => call[0] === "manifest-2.10.0");
      expect(manifestCalls).toHaveLength(1);
    });

    it("should handle empty manifest", async () => {
      const emptyManifest: VersionManifest = { version: "2.10.0", instrumentations: {} };
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) => {
        if (key === "versions-index") return mockVersionsIndex;
        if (key === "manifest-2.10.0") return emptyManifest;
        return null;
      });

      const result = await javaagentData.loadAllInstrumentations("2.10.0");

      expect(result).toEqual([]);
    });
  });

  describe("loadAllInstrumentationDetails", () => {
    it("keeps 64 fetches in flight and returns every instrumentation in manifest order", async () => {
      const ids = Array.from({ length: 100 }, (_, i) => `instr-${String(i).padStart(3, "0")}`);
      const manifest: VersionManifest = {
        version: "2.10.0",
        instrumentations: Object.fromEntries(ids.map((id) => [id, `hash-${id}`])),
      };
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) =>
        key === "manifest-2.10.0" ? manifest : null
      );
      vi.spyOn(idbCache, "setCached").mockResolvedValue();

      let active = 0;
      let peak = 0;
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active--;
        const id = url.split("/instrumentations/")[1].split("/")[0];
        return { ok: true, json: async () => ({ ...mockInstrumentationData, name: id }) };
      });

      const result = await javaagentData.loadAllInstrumentationDetails("2.10.0");

      expect(peak).toBe(64);
      expect(result.map((instr) => instr.name)).toEqual(ids);
    });
  });

  describe("loadLibraryReadme", () => {
    it("should load library README markdown", async () => {
      const content = "# My Library README";
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        text: async () => content,
      });

      const result = await javaagentData.loadLibraryReadme("mylib", "abc123def456");

      expect(result).toBe(content);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/markdown/mylib-abc123def456.md")
      );
    });

    it("should propagate fetch errors when loading README", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      await expect(javaagentData.loadLibraryReadme("mylib", "abc123def456")).rejects.toThrow(
        /Failed to load readme-mylib-abc123def456 from.*: 404 Not Found/
      );
    });

    it("refetches the README after a deploy even though the cached entry has not expired", async () => {
      vi.stubEnv("DATA_CONTENT_ID", "previous-build");
      await idbCache.setCached("readme-lib-h1", "stale", idbCache.STORES.METADATA);
      vi.stubEnv("DATA_CONTENT_ID", "next-build");
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "text/markdown" }),
        text: async () => "fresh",
      });

      const result = await javaagentData.loadLibraryReadme("lib", "h1");

      expect(result).toBe("fresh");
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("loadGlobalConfigurations", () => {
    it("should load global configurations", async () => {
      const config = [{ some: "config" }];
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => config,
      });

      const result = await javaagentData.loadGlobalConfigurations();

      expect(result).toEqual(config);
      expect(global.fetch).toHaveBeenCalledWith("/data/javaagent/global-configurations.json");
    });

    it("should throw error when global configurations fetch fails", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Server Error",
      });

      await expect(javaagentData.loadGlobalConfigurations()).rejects.toThrow(
        /Failed to load global-configurations from .*: 500 Server Error/
      );
    });
  });

  describe("loadInstrumentationVersions", () => {
    it("returns only releases containing the instrumentation in versions-index order", async () => {
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) => {
        if (key === "versions-index") return mockVersionsIndex;
        if (key === "manifest-2.10.0") return mockVersionManifest;
        if (key === "manifest-2.9.0") {
          return {
            ...mockVersionManifest,
            version: "2.9.0",
            instrumentations: {},
            custom_instrumentations: { "akka-actor": "customhash" },
          };
        }
        return null;
      });

      const versions = await javaagentData.loadInstrumentationVersions("akka-actor");
      expect(versions).toEqual(["2.10.0", "2.9.0"]);

      const absentVersions = await javaagentData.loadInstrumentationVersions("spring-webmvc");
      expect(absentVersions).toEqual(["2.10.0"]);
    });

    it("propagates manifest fetch errors instead of returning a partial version list", async () => {
      vi.spyOn(idbCache, "getCached").mockImplementation(async (key: string) => {
        if (key === "versions-index") return mockVersionsIndex;
        if (key === "manifest-2.10.0") return mockVersionManifest;
        return null;
      });

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
      });

      await expect(javaagentData.loadInstrumentationVersions("akka-actor")).rejects.toThrow(
        /503 Service Unavailable/
      );
    });
  });

  describe("cache lookup options", () => {
    it.each([
      {
        key: "versions-index",
        store: idbCache.STORES.METADATA,
        cached: mockVersionsIndex,
        load: () => javaagentData.loadVersions(),
        immutable: false,
      },
      {
        key: "manifest-2.10.0",
        store: idbCache.STORES.METADATA,
        cached: mockVersionManifest,
        load: () => javaagentData.loadVersionManifest("2.10.0"),
        immutable: false,
      },
      {
        key: "javaagent-instrumentation-index",
        store: idbCache.STORES.METADATA,
        cached: { ecosystem: "javaagent", components: [] },
        load: () => javaagentData.loadIndex(),
        immutable: false,
      },
      {
        key: "instrumentation-abc123",
        store: idbCache.STORES.INSTRUMENTATIONS,
        cached: mockInstrumentationData,
        load: () => javaagentData.loadInstrumentation("akka-actor", "2.10.0", mockVersionManifest),
        immutable: true,
      },
      {
        key: "bundle-2.10.0-bundlehash",
        store: idbCache.STORES.INSTRUMENTATIONS,
        cached: mockBundle,
        load: () => javaagentData.loadInstrumentationBundle("2.10.0", "bundlehash"),
        immutable: true,
      },
      {
        key: "readme-lib-h1",
        store: idbCache.STORES.METADATA,
        cached: "# README",
        load: () => javaagentData.loadLibraryReadme("lib", "h1"),
        immutable: false,
      },
      {
        key: "global-configurations",
        store: idbCache.STORES.GLOBAL_CONFIGURATIONS,
        cached: [],
        load: () => javaagentData.loadGlobalConfigurations(),
        immutable: false,
      },
    ])(
      "looks up $key with immutable $immutable",
      async ({ key, store, cached, load, immutable }) => {
        const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue(cached);

        await load();

        expect(getCachedSpy.mock.calls).toEqual([[key, store, { immutable }]]);
        expect(global.fetch).not.toHaveBeenCalled();
      }
    );
  });
});
