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
import { openDB, type IDBPDatabase } from "idb";
import { trackEvent, trackMeasurement } from "@/lib/telemetry";

const DB_NAME = "otel-explorer-cache";
const DB_VERSION = 32;
const CACHE_EXPIRATION_MS = 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;
const QUOTA_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const PRUNE_KEY = "__internal_last_pruned_at";
const ACCESS_REFRESH_INTERVAL_MS = 60 * 60 * 1000;

export const STORES = {
  METADATA: "metadata",
  INSTRUMENTATIONS: "instrumentations",
  CONFIGURATION: "configuration",
  GLOBAL_CONFIGURATIONS: "global-configurations",
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

interface CacheEntry<T> {
  key: string;
  data: T;
  cachedAt: number;
  lastAccessedAt?: number;
  contentId?: string;
}

let dbInstance: IDBPDatabase | null = null;
let dbInitPromise: Promise<IDBPDatabase> | null = null;
let dbInitFailed = false;
let nextPruneAt = 0;
let cacheSizeReported = false;
let scheduledPrune: Promise<boolean> | null = null;
let quotaPrune: Promise<void> | null = null;
// Limits how often a full profile pays for a quota prune and retry. Writes in
// between still get one attempt, since a smaller payload may fit.
let nextQuotaPruneAt = 0;
let quotaReported = false;

function isExpired(cachedAt: number): boolean {
  const now = Date.now();
  if (cachedAt > now) return true;
  return now - cachedAt > CACHE_EXPIRATION_MS;
}

function currentContentId(): string {
  return import.meta.env.DATA_CONTENT_ID;
}

function hasCurrentContentId(entry: CacheEntry<unknown>): boolean {
  const contentId = currentContentId();
  return Boolean(contentId) && entry.contentId === contentId;
}

/**
 * Returns true when an error is the benign consequence of the database
 * connection being closed underneath an in-flight operation — for example when
 * the page unloads, or when test teardown calls closeDB() while a fire-and-forget
 * prune is still running. The browser surfaces these as InvalidStateError (the
 * connection is closing) or AbortError (an open transaction was aborted). They
 * are not actionable for a best-effort background task, so callers swallow them.
 */
/**
 * After initDB() fails it logs once, and every later cache call rethrows that
 * failure. Logging each of those floods error reporting from a single broken
 * browser profile, so callers stay quiet while the failure is sticky.
 */
function logCacheError(message: string, ...details: unknown[]): void {
  if (dbInitFailed || !isIDBAvailable()) return;
  console.error(message, ...details);
}

function isConnectionClosedError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "InvalidStateError" || error.name === "AbortError")
  );
}

function isQuotaError(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === "QuotaExceededError";
}

function reportQuotaExceeded(error: unknown): void {
  if (quotaReported) return;
  quotaReported = true;
  trackEvent("idb_cache_quota_exceeded");
  console.error("Browser storage quota exceeded; some data will not be cached:", error);
}

/**
 * Concurrent writers that hit the quota share one prune, and reuse a scheduled
 * prune that is already running unless it ends without a full sweep.
 */
function pruneForQuota(): Promise<void> {
  if (!quotaPrune) {
    nextQuotaPruneAt = Date.now() + QUOTA_PRUNE_INTERVAL_MS;
    quotaPrune = (async () => {
      const swept = await scheduledPrune;
      if (!swept) await pruneOldEntries(7, { force: true });
    })().finally(() => {
      quotaPrune = null;
    });
  }
  return quotaPrune;
}

/** Runs in the background, so it must not reject. */
async function recoverFromQuota(
  db: IDBPDatabase,
  store: StoreName,
  entry: CacheEntry<unknown>,
  quotaError: unknown
): Promise<void> {
  if (!quotaPrune && Date.now() < nextQuotaPruneAt) {
    reportQuotaExceeded(quotaError);
    return;
  }
  await pruneForQuota();
  try {
    await db.put(store, entry);
  } catch (error) {
    if (isQuotaError(error)) {
      reportQuotaExceeded(error);
    } else if (!isConnectionClosedError(error)) {
      logCacheError(`Failed to cache data for %s:`, entry.key, error);
    }
  }
  // A completed quota prune replaces the scheduled one, which would have reported.
  await reportCacheSize();
}

export async function initDB(): Promise<IDBPDatabase> {
  if (!isIDBAvailable()) {
    throw new Error("IndexedDB is not available in this environment");
  }
  if (dbInitFailed) {
    throw new Error("IndexedDB initialization previously failed");
  }
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    let opened: IDBPDatabase | undefined;
    try {
      const db = await openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          for (const storeName of Object.values(STORES)) {
            if (db.objectStoreNames.contains(storeName)) {
              db.deleteObjectStore(storeName);
            }
            db.createObjectStore(storeName, { keyPath: "key" });
          }
        },
        // Another tab is upgrading to a newer DB_VERSION. Hold the connection
        // open and its upgrade never completes, leaving that tab waiting on a
        // promise that neither resolves nor rejects.
        blocking() {
          // closeDB() only knows the current connection. One opened by an init
          // that closeDB() interrupted is no longer tracked, so close it here.
          opened?.close();
          closeDB();
        },
      });
      opened = db;
      dbInstance = db;
      dbInitPromise = null;
      return db;
    } catch (error) {
      dbInitFailed = true;
      dbInitPromise = null;
      console.error("Failed to initialize IndexedDB:", error);
      throw error;
    }
  })();

  return dbInitPromise;
}

export async function getCached<T>(
  key: string,
  store: StoreName,
  options?: { allowExpired?: boolean; immutable?: boolean }
): Promise<T | null> {
  try {
    const db = await initDB();
    const entry = await db.get(store, key);
    if (!entry) return null;

    const cacheEntry = entry as CacheEntry<T>;
    const usable =
      options?.immutable ||
      options?.allowExpired ||
      (!isExpired(cacheEntry.cachedAt) && hasCurrentContentId(cacheEntry));
    if (!usable) return null;

    const now = Date.now();
    if (now - (cacheEntry.lastAccessedAt ?? 0) > ACCESS_REFRESH_INTERVAL_MS) {
      cacheEntry.lastAccessedAt = now;
      db.put(store, cacheEntry).catch(() => {});
    }
    return cacheEntry.data;
  } catch (error) {
    logCacheError(`Failed to get cached data for %s:`, key, error);
    return null;
  }
}

export async function setCached<T>(key: string, data: T, store: StoreName): Promise<void> {
  try {
    const db = await initDB();
    const entry: CacheEntry<T> = {
      key,
      data,
      cachedAt: Date.now(),
      lastAccessedAt: Date.now(),
      contentId: currentContentId(),
    };
    try {
      await db.put(store, entry);
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      // Not awaited: the caller already has its data.
      void recoverFromQuota(db, store, entry, error);
    }
  } catch (error) {
    logCacheError(`Failed to cache data for %s:`, key, error);
  }
}

export async function clearAllCached(): Promise<void> {
  try {
    const db = await initDB();
    await Promise.all(Object.values(STORES).map((store) => db.clear(store)));
  } catch (error) {
    logCacheError("Failed to clear cache:", error);
  }
}

/**
 * Removes entries not accessed within `maxAgeDays` days.
 * A 24-hour frequency guard prevents excessive disk I/O on every navigation;
 * `force` skips the guard to free space after a quota error. Resolves to whether
 * every store was swept.
 */
export async function pruneOldEntries(
  maxAgeDays = 7,
  options?: { force?: boolean }
): Promise<boolean> {
  let swept = false;
  try {
    const db = await initDB();
    const now = Date.now();

    const lastPruneEntry = options?.force ? null : await db.get(STORES.METADATA, PRUNE_KEY);
    if (lastPruneEntry) {
      const lastPrunedAt = (lastPruneEntry as CacheEntry<number>).data;
      if (now - lastPrunedAt < PRUNE_INTERVAL_MS) {
        nextPruneAt = lastPrunedAt + PRUNE_INTERVAL_MS;
        return false;
      }
    }

    const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;

    for (const store of Object.values(STORES)) {
      // The connection may have been closed underneath us between stores (e.g.
      // page unload or test teardown calling closeDB() during this background
      // task). closeDB() nulls/replaces dbInstance, so a mismatch means our
      // handle is stale — stop quietly rather than throwing InvalidStateError.
      if (dbInstance !== db) return false;
      const tx = db.transaction(store, "readwrite");
      let cursor = await tx.store.openCursor();

      while (cursor) {
        const entry = cursor.value as CacheEntry<unknown>;
        if (entry.key === PRUNE_KEY) {
          cursor = await cursor.continue();
          continue;
        }
        // Coalesce: prefer lastAccessedAt, fall back to cachedAt for older entries
        const lastAccessed = entry.lastAccessedAt ?? entry.cachedAt;
        if (now - lastAccessed > maxAgeMs) {
          await cursor.delete();
        }
        cursor = await cursor.continue();
      }
      await tx.done;
    }

    // Set before the marker write, which can itself fail on a full profile.
    swept = true;
    nextPruneAt = now + PRUNE_INTERVAL_MS;
    await db.put(STORES.METADATA, {
      key: PRUNE_KEY,
      data: now,
      cachedAt: now,
      lastAccessedAt: now,
    });
  } catch (error) {
    // A closed connection mid-prune is expected and harmless for this
    // best-effort background task; only surface genuine failures.
    if (isConnectionClosedError(error)) return swept;
    if (isQuotaError(error)) {
      reportQuotaExceeded(error);
      return swept;
    }
    logCacheError("Failed to prune old cache entries:", error);
  }
  return swept;
}

/**
 * Starts the background prune when one is due. Called from the shared fetch
 * layer so every ecosystem's pages trigger it.
 */
export function schedulePrune(): void {
  // A running quota prune does the same work. If it is interrupted, nextPruneAt
  // stays due and a later fetch gets here again.
  if (quotaPrune || Date.now() < nextPruneAt || !isIDBAvailable()) return;
  nextPruneAt = Date.now() + PRUNE_INTERVAL_MS;
  scheduledPrune = pruneOldEntries().finally(() => {
    scheduledPrune = null;
  });
  void scheduledPrune.then(reportCacheSize);
}

/**
 * Sends cache entry counts and the browser's storage estimate to Faro, once. The
 * estimate covers the whole origin and is padded by browsers; only Chromium
 * breaks out IndexedDB, through the non-standard `usageDetails`.
 */
async function reportCacheSize(): Promise<void> {
  // Report on the open connection only, so this never reopens a closed database.
  const db = dbInstance;
  if (!db || cacheSizeReported) return;
  cacheSizeReported = true;
  try {
    const values: Record<string, number> = {};
    for (const store of Object.values(STORES)) {
      values[`entries_${store.replaceAll("-", "_")}`] = await db.count(store);
    }
    const estimate: (StorageEstimate & { usageDetails?: { indexedDB?: number } }) | undefined =
      await navigator.storage?.estimate?.().catch(() => undefined);
    if (estimate?.usage !== undefined) values.origin_usage_bytes = estimate.usage;
    if (estimate?.quota !== undefined) values.origin_quota_bytes = estimate.quota;
    const idbBytes = estimate?.usageDetails?.indexedDB;
    if (idbBytes !== undefined) values.indexeddb_usage_bytes = idbBytes;
    trackMeasurement("idb_cache_size", values);
  } catch {
    // Best-effort telemetry.
  }
}

export function closeDB(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  dbInitPromise = null;
  dbInitFailed = false;
  nextPruneAt = 0;
  cacheSizeReported = false;
  scheduledPrune = null;
  quotaPrune = null;
  nextQuotaPruneAt = 0;
  quotaReported = false;
}

export function isIDBAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}
