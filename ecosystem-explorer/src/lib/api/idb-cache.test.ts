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
import {
  initDB,
  getCached,
  setCached,
  clearAllCached,
  closeDB,
  pruneOldEntries,
  schedulePrune,
  STORES,
} from "./idb-cache";
import { trackEvent, trackMeasurement } from "@/lib/telemetry";

vi.mock("@/lib/telemetry", () => ({ trackEvent: vi.fn(), trackMeasurement: vi.fn() }));

describe("idb-cache", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    closeDB();

    await new Promise<void>((resolve) => {
      const deleteRequest = indexedDB.deleteDatabase("otel-explorer-cache");
      deleteRequest.onsuccess = () => resolve();
      deleteRequest.onerror = () => resolve();
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    closeDB();
    vi.unstubAllEnvs();
  });

  describe("initDB", () => {
    it("should create database with correct name and version and stores", async () => {
      const db = await initDB();

      expect(db.name).toBe("otel-explorer-cache");

      const storeNames = Array.from(db.objectStoreNames);
      expect(storeNames).toContain("metadata");
      expect(storeNames).toContain("instrumentations");
      expect(storeNames).toContain("configuration");
    });

    it("should reinitialize after closeDB is called", async () => {
      const db1 = await initDB();

      closeDB();
      const db2 = await initDB();

      expect(db1).not.toBe(db2);
      expect(db2.name).toBe("otel-explorer-cache");
    });
  });

  describe("when the database cannot be opened", () => {
    it("logs the failure once and falls back silently afterwards", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      const open = vi.spyOn(indexedDB, "open").mockImplementation(() => {
        throw new DOMException("Internal error opening backing store", "UnknownError");
      });
      try {
        // Concurrent callers share the failing init, then later calls hit the sticky failure.
        await Promise.all([getCached("a", STORES.METADATA), setCached("b", 1, STORES.METADATA)]);
        expect(await getCached("c", STORES.METADATA)).toBeNull();
        await setCached("d", 1, STORES.METADATA);
        await clearAllCached();
        await pruneOldEntries();

        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(consoleError).toHaveBeenCalledWith(
          "Failed to initialize IndexedDB:",
          expect.any(DOMException)
        );
      } finally {
        open.mockRestore();
        consoleError.mockRestore();
      }
    });
  });

  describe("schema upgrades from another tab", () => {
    it("closes the connection so a newer version is not blocked", async () => {
      await initDB();

      const outcome = await new Promise<string>((resolve) => {
        const request = indexedDB.open("otel-explorer-cache", 999);
        request.onblocked = () => resolve("blocked");
        request.onerror = () => resolve("error");
        request.onsuccess = () => {
          request.result.close();
          resolve("upgraded");
        };
      });

      expect(outcome).toBe("upgraded");
    });
  });

  describe("setCached and getCached", () => {
    it("should store and retrieve data from instrumentations store", async () => {
      const key = "test-instrumentation";
      const data = { name: "akka-actor", version: "1.0.0" };

      await setCached(key, data, STORES.INSTRUMENTATIONS);
      const result = await getCached<typeof data>(key, STORES.INSTRUMENTATIONS);

      expect(result).toEqual(data);
    });

    it("should store and retrieve data from metadata store", async () => {
      const key = "versions-index";
      const data = { versions: [{ version: "2.10.0", is_latest: true }] };

      await setCached(key, data, STORES.METADATA);
      const result = await getCached<typeof data>(key, STORES.METADATA);

      expect(result).toEqual(data);
    });

    it("should store and retrieve data from configuration store", async () => {
      const key = "config-1.0.0";
      const data = { controlType: "group", key: "root", label: "Root", path: "", children: [] };

      await setCached(key, data, STORES.CONFIGURATION);
      const result = await getCached<typeof data>(key, STORES.CONFIGURATION);

      expect(result).toEqual(data);
    });

    it("should return data cached within 24 hours", async () => {
      const key = "fresh-key";
      const data = { value: "fresh" };
      const now = Date.now();

      await setCached(key, data, STORES.METADATA);
      vi.setSystemTime(now + 23 * 60 * 60 * 1000); // 23 hours later
      const result = await getCached<typeof data>(key, STORES.METADATA);

      expect(result).toEqual(data);
    });

    it("should return null for entries older than 24 hours but keep them for stale fallback", async () => {
      const key = "stale-key";
      const data = { value: "stale" };
      const now = Date.now();

      await setCached(key, data, STORES.METADATA);
      vi.setSystemTime(now + 25 * 60 * 60 * 1000); // 25 hours later
      const result = await getCached<typeof data>(key, STORES.METADATA);

      expect(result).toBeNull();
      // Entry must be KEPT (not deleted) to support stale-cache fallback
      const db = await initDB();
      const raw = await db.get(STORES.METADATA, key);
      expect(raw).toBeDefined();
      expect(raw.data).toEqual(data);
    });

    it("should return stale data when allowExpired is true", async () => {
      const key = "stale-key";
      const data = { value: "stale" };
      const now = Date.now();

      await setCached(key, data, STORES.METADATA);
      vi.setSystemTime(now + 25 * 60 * 60 * 1000);
      const result = await getCached<typeof data>(key, STORES.METADATA, { allowExpired: true });

      expect(result).toEqual(data);
    });

    it("should return null for non-existent keys", async () => {
      const result = await getCached("non-existent-key", STORES.INSTRUMENTATIONS);

      expect(result).toBeNull();
    });

    it("should overwrite existing data when key is reused", async () => {
      const key = "overwrite-test";
      const oldData = { value: "old" };
      const newData = { value: "new" };

      await setCached(key, oldData, STORES.METADATA);
      await setCached(key, newData, STORES.METADATA);
      const result = await getCached<typeof newData>(key, STORES.METADATA);

      expect(result).toEqual(newData);
      expect(result).not.toEqual(oldData);
    });
  });

  describe("clearAllCached", () => {
    it("should clear all data from all stores", async () => {
      await setCached("meta-key", { data: "meta" }, STORES.METADATA);
      await setCached("inst-key", { data: "inst" }, STORES.INSTRUMENTATIONS);
      await setCached("config-key", { data: "config" }, STORES.CONFIGURATION);

      await clearAllCached();

      const metaResult = await getCached("meta-key", STORES.METADATA);
      const instResult = await getCached("inst-key", STORES.INSTRUMENTATIONS);
      const configResult = await getCached("config-key", STORES.CONFIGURATION);
      expect(metaResult).toBeNull();
      expect(instResult).toBeNull();
      expect(configResult).toBeNull();
    });

    it("should handle clearing empty stores", async () => {
      await expect(clearAllCached()).resolves.not.toThrow();
    });
  });

  describe("closeDB", () => {
    it("should allow operations after close", async () => {
      await initDB();
      closeDB();

      // should reinitialize automatically
      await expect(
        setCached("test", { data: "value" }, STORES.INSTRUMENTATIONS)
      ).resolves.not.toThrow();
      const result = await getCached("test", STORES.INSTRUMENTATIONS);
      expect(result).toEqual({ data: "value" });
    });
  });

  describe("pruneOldEntries", () => {
    it("should remove entries not accessed within the threshold", async () => {
      const now = Date.now();

      await setCached("new-key", { data: "new" }, STORES.METADATA);

      vi.setSystemTime(now - 10 * 24 * 60 * 60 * 1000); // 10 days ago
      await setCached("stale-key", { data: "stale" }, STORES.METADATA);

      vi.setSystemTime(now);
      await pruneOldEntries(7);

      const newResult = await getCached("new-key", STORES.METADATA);
      expect(newResult).not.toBeNull();

      const db = await initDB();
      expect(await db.get(STORES.METADATA, "stale-key")).toBeUndefined();
    });

    it("should NOT prune more than once per 24 hours", async () => {
      const startTime = Date.now();

      vi.setSystemTime(startTime - 10 * 24 * 60 * 60 * 1000);
      await setCached("old-1", { d: 1 }, STORES.METADATA);
      vi.setSystemTime(startTime);
      await pruneOldEntries(7);

      const db = await initDB();
      expect(await db.get(STORES.METADATA, "old-1")).toBeUndefined();

      // Immediately after: guard should block second prune
      vi.setSystemTime(startTime - 10 * 24 * 60 * 60 * 1000);
      await setCached("old-2", { d: 2 }, STORES.METADATA);
      vi.setSystemTime(startTime + 1000);
      await pruneOldEntries(7);
      expect(await db.get(STORES.METADATA, "old-2")).toBeDefined();

      // 25 hours later: guard expires, prune runs again
      vi.setSystemTime(startTime + 25 * 60 * 60 * 1000);
      await pruneOldEntries(7);
      expect(await db.get(STORES.METADATA, "old-2")).toBeUndefined();
    });

    it("does not log when the connection is closed mid-prune", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        // Seed stale data so a real prune would have work to do.
        const now = Date.now();
        vi.setSystemTime(now - 10 * 24 * 60 * 60 * 1000);
        await setCached("stale", { d: 1 }, STORES.METADATA);
        vi.setSystemTime(now);

        // Start the background prune but close the connection underneath it,
        // mirroring page unload / test teardown. It must resolve quietly.
        const pruning = pruneOldEntries(7);
        closeDB();
        await expect(pruning).resolves.toBe(false);

        expect(consoleError).not.toHaveBeenCalled();
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  describe("content id", () => {
    const HOUR = 60 * 60 * 1000;

    it("hits under the id it was written under and misses after a deploy, keeping the entry", async () => {
      vi.stubEnv("DATA_CONTENT_ID", "previous-build");
      await setCached("versions-index", { v: 1 }, STORES.METADATA);
      expect(await getCached("versions-index", STORES.METADATA)).toEqual({ v: 1 });

      vi.stubEnv("DATA_CONTENT_ID", "next-build");
      expect(await getCached("versions-index", STORES.METADATA)).toBeNull();
      expect(await getCached("versions-index", STORES.METADATA, { allowExpired: true })).toEqual({
        v: 1,
      });
    });

    it.each([undefined, ""])(
      "misses every mutable entry when the build has no content id (%j)",
      async (contentId) => {
        vi.stubEnv("DATA_CONTENT_ID", contentId);
        await setCached("versions-index", { v: 1 }, STORES.METADATA);

        expect(await getCached("versions-index", STORES.METADATA)).toBeNull();
        expect(await getCached("versions-index", STORES.METADATA, { allowExpired: true })).toEqual({
          v: 1,
        });
        expect(await getCached("versions-index", STORES.METADATA, { immutable: true })).toEqual({
          v: 1,
        });
      }
    );

    it("misses a mutable entry written before entries carried a content id", async () => {
      const db = await initDB();
      const now = Date.now();
      await db.put(STORES.METADATA, {
        key: "legacy",
        data: { v: 1 },
        cachedAt: now,
        lastAccessedAt: now,
      });

      expect(await getCached("legacy", STORES.METADATA)).toBeNull();
    });

    it("hits an immutable entry with no content id after 48 hours", async () => {
      const db = await initDB();
      const now = Date.now();
      await db.put(STORES.INSTRUMENTATIONS, {
        key: "instrumentation-abc",
        data: { name: "x" },
        cachedAt: now,
        lastAccessedAt: now,
      });
      vi.setSystemTime(now + 48 * HOUR);

      expect(
        await getCached("instrumentation-abc", STORES.INSTRUMENTATIONS, { immutable: true })
      ).toEqual({
        name: "x",
      });
    });

    it("keeps an immutable entry in use through pruning", async () => {
      const now = Date.now();
      await setCached("instrumentation-abc", { name: "x" }, STORES.INSTRUMENTATIONS);
      vi.setSystemTime(now + 6 * 24 * HOUR);
      await getCached("instrumentation-abc", STORES.INSTRUMENTATIONS, { immutable: true });

      vi.setSystemTime(now + 8 * 24 * HOUR);
      await pruneOldEntries(7);

      expect(
        await getCached("instrumentation-abc", STORES.INSTRUMENTATIONS, { immutable: true })
      ).toEqual({
        name: "x",
      });
    });
  });

  describe("when storage quota is exceeded", () => {
    beforeEach(() => {
      vi.mocked(trackEvent).mockClear();
      vi.mocked(trackMeasurement).mockClear();
    });

    function quotaError() {
      return new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }

    it("prunes stale entries and retries the write", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      const now = Date.now();
      vi.setSystemTime(now - 10 * 24 * 60 * 60 * 1000);
      await setCached("stale", { d: 1 }, STORES.METADATA);
      vi.setSystemTime(now);
      // A recent scheduled prune must not stop the quota prune from running.
      await pruneOldEntries(30);

      const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
        throw quotaError();
      });
      try {
        await setCached("fresh", { d: 2 }, STORES.METADATA);

        await vi.waitFor(async () =>
          expect(await getCached("fresh", STORES.METADATA)).toEqual({ d: 2 })
        );
        const db = await initDB();
        expect(await db.get(STORES.METADATA, "stale")).toBeUndefined();
        expect(consoleError).not.toHaveBeenCalled();
      } finally {
        put.mockRestore();
        consoleError.mockRestore();
      }
    });

    it("does not wait for the prune and retry", async () => {
      await initDB();
      const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
        throw quotaError();
      });
      try {
        await setCached("fresh", 1, STORES.METADATA);
        expect(put).toHaveBeenCalledTimes(1);

        await vi.waitFor(async () => expect(await getCached("fresh", STORES.METADATA)).toBe(1));
      } finally {
        put.mockRestore();
      }
    });

    it("reports once, throttles recovery and still attempts later writes", async () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      await initDB();
      const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
        throw quotaError();
      });
      try {
        await setCached("large", 1, STORES.METADATA);
        await vi.waitFor(() => expect(trackMeasurement).toHaveBeenCalled());

        put.mockClear();
        await setCached("large", 1, STORES.METADATA);
        await new Promise((resolve) => setTimeout(resolve, 20));
        // Inside the throttle window: one attempt, no prune marker or retry.
        expect(put).toHaveBeenCalledTimes(1);
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(trackEvent).toHaveBeenCalledWith("idb_cache_quota_exceeded");

        put.mockRestore();
        await setCached("small", 2, STORES.METADATA);
        expect(await getCached("small", STORES.METADATA)).toBe(2);
      } finally {
        put.mockRestore();
        consoleError.mockRestore();
      }
    });

    it("reuses a completed quota prune for scheduled maintenance", async () => {
      await initDB();
      // Each store scan opens one cursor.
      const openCursor = vi.spyOn(IDBObjectStore.prototype, "openCursor");
      const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
        throw quotaError();
      });
      try {
        await setCached("fresh", 1, STORES.METADATA);
        schedulePrune();
        await vi.waitFor(() => expect(trackMeasurement).toHaveBeenCalled());
        schedulePrune();
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(openCursor).toHaveBeenCalledTimes(Object.values(STORES).length);
        expect(trackMeasurement).toHaveBeenCalledTimes(1);
      } finally {
        put.mockRestore();
        openCursor.mockRestore();
      }
    });

    it("reuses a scheduled prune that is already running", async () => {
      await initDB();
      const openCursor = vi.spyOn(IDBObjectStore.prototype, "openCursor");
      const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
        throw quotaError();
      });
      try {
        schedulePrune();
        await setCached("fresh", 1, STORES.METADATA);

        await vi.waitFor(async () => expect(await getCached("fresh", STORES.METADATA)).toBe(1));
        expect(openCursor).toHaveBeenCalledTimes(Object.values(STORES).length);
      } finally {
        put.mockRestore();
        openCursor.mockRestore();
      }
    });

    it("still prunes when the running scheduled prune skips its sweep", async () => {
      await pruneOldEntries();
      const openCursor = vi.spyOn(IDBObjectStore.prototype, "openCursor");
      const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
        throw quotaError();
      });
      try {
        schedulePrune();
        await setCached("fresh", 1, STORES.METADATA);

        await vi.waitFor(async () => expect(await getCached("fresh", STORES.METADATA)).toBe(1));
        expect(openCursor).toHaveBeenCalledTimes(Object.values(STORES).length);
      } finally {
        put.mockRestore();
        openCursor.mockRestore();
      }
    });
  });

  describe("schedulePrune", () => {
    beforeEach(() => {
      vi.mocked(trackMeasurement).mockClear();
    });

    it("prunes again in the same tab once the last prune is a day old", async () => {
      const now = Date.now();
      const hour = 60 * 60 * 1000;
      try {
        vi.setSystemTime(now - 8 * 24 * hour);
        await setCached("stale", 1, STORES.INSTRUMENTATIONS);
        // The marker is 23 hours old when this tab first checks it.
        vi.setSystemTime(now - 23 * hour);
        const db = await initDB();
        await db.put(STORES.METADATA, {
          key: "__internal_last_pruned_at",
          data: now - 23 * hour,
          cachedAt: now - 23 * hour,
        });
        vi.setSystemTime(now);
        schedulePrune();
        await vi.waitFor(() => expect(trackMeasurement).toHaveBeenCalled());
        expect(await db.get(STORES.INSTRUMENTATIONS, "stale")).toBeDefined();

        vi.setSystemTime(now + 2 * hour);
        schedulePrune();
        await vi.waitFor(async () =>
          expect(await db.get(STORES.INSTRUMENTATIONS, "stale")).toBeUndefined()
        );
        expect(trackMeasurement).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("reports entry counts when the storage estimate rejects", async () => {
      vi.stubGlobal("navigator", {
        storage: { estimate: () => Promise.reject(new Error("denied")) },
      });
      try {
        await setCached("a", 1, STORES.INSTRUMENTATIONS);
        schedulePrune();
        await vi.waitFor(() =>
          expect(trackMeasurement).toHaveBeenCalledWith(
            "idb_cache_size",
            expect.objectContaining({ entries_instrumentations: 1 })
          )
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("reports entry counts and the storage estimate after pruning", async () => {
      vi.stubGlobal("navigator", {
        storage: {
          estimate: async () => ({
            usage: 5000,
            quota: 100000,
            usageDetails: { indexedDB: 4000 },
          }),
        },
      });
      try {
        await setCached("a", 1, STORES.INSTRUMENTATIONS);
        await setCached("b", 2, STORES.INSTRUMENTATIONS);

        schedulePrune();
        schedulePrune();

        await vi.waitFor(() => expect(trackMeasurement).toHaveBeenCalled());
        expect(trackMeasurement).toHaveBeenCalledTimes(1);
        expect(trackMeasurement).toHaveBeenCalledWith(
          "idb_cache_size",
          expect.objectContaining({
            entries_instrumentations: 2,
            entries_global_configurations: 0,
            origin_usage_bytes: 5000,
            origin_quota_bytes: 100000,
            indexeddb_usage_bytes: 4000,
          })
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
