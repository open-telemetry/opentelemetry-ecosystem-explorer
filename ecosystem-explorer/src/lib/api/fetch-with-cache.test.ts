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
import { fetchWithCache } from "./fetch-with-cache";
import { loadVersions as loadCollectorVersions } from "./collector-data";
import * as idbCache from "./idb-cache";
import { STORES } from "./idb-cache";

declare const global: typeof globalThis;

describe("fetchWithCache", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
    idbCache.closeDB();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await idbCache.clearAllCached();
    idbCache.closeDB();
    vi.unstubAllEnvs();
  });

  it("should fetch and cache on cache miss", async () => {
    const data = { test: "value" };
    const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
    const setCachedSpy = vi.spyOn(idbCache, "setCached").mockResolvedValue();

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => data,
    });

    const result = await fetchWithCache<typeof data>("key", "/url", idbCache.STORES.METADATA);

    expect(result).toEqual(data);
    expect(getCachedSpy).toHaveBeenCalledWith("key", idbCache.STORES.METADATA, {
      immutable: false,
    });
    expect(global.fetch).toHaveBeenCalledWith("/url");
    expect(setCachedSpy).toHaveBeenCalledWith("key", data, idbCache.STORES.METADATA);
  });

  it("passes immutable to the primary cache lookup", async () => {
    const getCachedSpy = vi.spyOn(idbCache, "getCached").mockResolvedValue({ test: "cached" });

    await fetchWithCache("key", "/url", idbCache.STORES.INSTRUMENTATIONS, { immutable: true });

    expect(getCachedSpy).toHaveBeenCalledWith("key", idbCache.STORES.INSTRUMENTATIONS, {
      immutable: true,
    });
  });

  it("serves an entry written by a previous build when the network fails", async () => {
    vi.stubEnv("DATA_CONTENT_ID", "previous-build");
    await idbCache.setCached("key", { test: "stale" }, idbCache.STORES.METADATA);
    vi.stubEnv("DATA_CONTENT_ID", "next-build");
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("offline"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await fetchWithCache("key", "/url", idbCache.STORES.METADATA, {
      retryCount: 1,
    });

    expect(result).toEqual({ test: "stale" });
    expect(warn).toHaveBeenCalledWith(
      "Network error, serving stale cache:",
      "key",
      expect.any(Error)
    );
  });

  it("should return cached data on cache hit without fetching", async () => {
    const data = { test: "cached" };
    vi.spyOn(idbCache, "getCached").mockResolvedValue(data);
    vi.spyOn(idbCache, "setCached");

    const result = await fetchWithCache<typeof data>("key", "/url", idbCache.STORES.METADATA);

    expect(result).toEqual(data);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("should propagate fetch errors", async () => {
    vi.spyOn(idbCache, "getCached").mockResolvedValue(null);

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
    });

    await expect(fetchWithCache("key", "/url", idbCache.STORES.METADATA)).rejects.toThrow(
      "Failed to load key from /url: 404 Not Found"
    );
  });

  it("should deduplicate concurrent requests", async () => {
    vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
    vi.spyOn(idbCache, "setCached").mockResolvedValue();

    const data = { test: "dedup" };
    let fetchResolve: (value: unknown) => void;
    const fetchPromise = new Promise((resolve) => {
      fetchResolve = resolve;
    });

    (global.fetch as ReturnType<typeof vi.fn>).mockReturnValue(fetchPromise);

    const r1 = fetchWithCache("same-key", "/url", idbCache.STORES.METADATA);
    const r2 = fetchWithCache("same-key", "/url", idbCache.STORES.METADATA);

    await vi.waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    fetchResolve!({ ok: true, json: async () => data });

    const [result1, result2] = await Promise.all([r1, r2]);
    expect(result1).toEqual(data);
    expect(result2).toEqual(data);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("should work without IDB available", async () => {
    const data = { test: "no-idb" };
    vi.spyOn(idbCache, "isIDBAvailable").mockReturnValue(false);

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => data,
    });

    const result = await fetchWithCache<typeof data>("key", "/url", idbCache.STORES.METADATA);

    expect(result).toEqual(data);
    expect(global.fetch).toHaveBeenCalledWith("/url");
  });

  it("returns null when allow404 is true and response is 404", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response("not found", { status: 404, statusText: "Not Found" })
      ) as unknown as typeof fetch;
    const result = await fetchWithCache("test-404-soft", "/missing.json", STORES.CONFIGURATION, {
      allow404: true,
    });
    expect(result).toBeNull();
  });

  it("throws on 404 when allow404 is not set", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response("not found", { status: 404, statusText: "Not Found" })
      ) as unknown as typeof fetch;
    await expect(
      fetchWithCache("test-404-hard", "/missing.json", STORES.CONFIGURATION)
    ).rejects.toThrow(/404/);
  });

  it("throws on 500 even when allow404 is true", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response("boom", { status: 500, statusText: "Internal Server Error" })
      ) as unknown as typeof fetch;
    await expect(
      fetchWithCache("test-500-soft", "/broken.json", STORES.CONFIGURATION, { allow404: true })
    ).rejects.toThrow(/500/);
  });

  describe("validate option", () => {
    it("returns cached data when validate passes", async () => {
      const data = { versions: [{ version: "1.0.0", is_latest: true }] };
      vi.spyOn(idbCache, "getCached").mockResolvedValue(data);

      const result = await fetchWithCache("key", "/url", STORES.METADATA, {
        validate: (d: unknown) =>
          Array.isArray((d as typeof data).versions) && (d as typeof data).versions.length > 0,
      });

      expect(result).toEqual(data);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("bypasses cache and re-fetches when validate fails", async () => {
      const staleData = { versions: [] };
      const freshData = { versions: [{ version: "1.0.0", is_latest: true }] };

      vi.spyOn(idbCache, "getCached").mockResolvedValue(staleData);
      vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => freshData,
      });

      const result = await fetchWithCache("key", "/url", STORES.METADATA, {
        validate: (d: unknown) =>
          Array.isArray((d as typeof staleData).versions) &&
          (d as typeof staleData).versions.length > 0,
      });

      expect(result).toEqual(freshData);
      expect(global.fetch).toHaveBeenCalledWith("/url");
    });

    it("fetches from network when no cached data exists and validate is provided", async () => {
      const freshData = { versions: [{ version: "2.0.0", is_latest: true }] };
      vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
      vi.spyOn(idbCache, "setCached").mockResolvedValue();

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => freshData,
      });

      const result = await fetchWithCache("key", "/url", STORES.METADATA, {
        validate: (d: unknown) => Array.isArray((d as typeof freshData).versions),
      });

      expect(result).toEqual(freshData);
      expect(global.fetch).toHaveBeenCalledWith("/url");
    });
  });

  it("recovers from a transient 404 via an unconditional cache-busting reload", async () => {
    vi.spyOn(idbCache, "getCached").mockResolvedValue(null);
    vi.spyOn(idbCache, "setCached").mockResolvedValue();

    const data = { test: "fresh-after-reload" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("not found", { status: 404, statusText: "Not Found" }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(data), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await fetchWithCache("test-transient-404", "/url", STORES.CONFIGURATION);

    expect(result).toEqual(data);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/url");
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/url", { cache: "reload" });
  });

  it("surfaces a genuine 404 when the cache-busting reload also returns 404", async () => {
    vi.spyOn(idbCache, "getCached").mockResolvedValue(null);

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("nope", { status: 404, statusText: "Not Found" }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchWithCache("test-genuine-404", "/url", STORES.CONFIGURATION)).rejects.toThrow(
      /404/
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/url", { cache: "reload" });
  });

  it("serves stale cache when response is 200 but content-type is text/html", async () => {
    const staleData = { test: "stale-html-fallback" };
    vi.spyOn(idbCache, "getCached").mockImplementation(async (_key, _store, options) => {
      if (options?.allowExpired) return staleData;
      return null;
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("<!doctype html><html></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      })
    ) as unknown as typeof fetch;

    const result = await fetchWithCache("test-html", "/data.json", STORES.CONFIGURATION);
    expect(result).toEqual(staleData);
  });

  describe("cache maintenance", () => {
    const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

    function mockJsonResponse(data: unknown) {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => data,
      });
    }

    it("prunes stale entries in a session that only loads collector data", async () => {
      const db = await idbCache.initDB();
      const staleAt = Date.now() - TEN_DAYS_MS;
      await db.put(STORES.INSTRUMENTATIONS, {
        key: "stale-java-entry",
        data: {},
        cachedAt: staleAt,
        lastAccessedAt: staleAt,
      });
      mockJsonResponse({ versions: [{ version: "0.150.0", is_latest: true }] });

      await loadCollectorVersions();

      await vi.waitFor(async () => {
        expect(await db.get(STORES.INSTRUMENTATIONS, "stale-java-entry")).toBeUndefined();
      });
    });

    it("keeps loading data and reports once when storage quota is exceeded", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      });
      mockJsonResponse({ test: "value" });

      for (const key of ["quota-1", "quota-2", "quota-3"]) {
        expect(await fetchWithCache(key, "/url", STORES.METADATA)).toEqual({ test: "value" });
      }

      await vi.waitFor(() => expect(consoleError).toHaveBeenCalled());
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining("quota exceeded"),
        expect.any(DOMException)
      );
    });
  });
});
