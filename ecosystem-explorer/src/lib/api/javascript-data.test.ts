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
import { webcrypto } from "node:crypto";
import * as javascriptData from "./javascript-data";
import * as idbCache from "./idb-cache";
import type {
  JavascriptIndex,
  JavascriptPackage,
  JavascriptPackageConformance,
} from "@/types/javascript";

declare const global: typeof globalThis;

const mockIndex: JavascriptIndex = {
  ecosystem: "javascript",
  packages: [
    {
      name: "instrumentation-express",
      npm_package: "@opentelemetry/instrumentation-express",
      description: "Express instrumentation",
      in_auto_instrumentations_node: true,
      version: "0.70.0",
      releases: [
        { version: "0.70.0", hash: "newhash00001" },
        // Two releases sharing one file: only the version was bumped.
        { version: "0.69.0", hash: "oldhash00001" },
        { version: "0.68.0", hash: "oldhash00001" },
      ],
    },
  ],
};

const newExpress: JavascriptPackage = {
  name: "instrumentation-express",
  npm_package: "@opentelemetry/instrumentation-express",
  node_engine: ">=20",
};

const oldExpress: JavascriptPackage = {
  name: "instrumentation-express",
  npm_package: "@opentelemetry/instrumentation-express",
  node_engine: ">=18",
};

function respondWith(body: unknown) {
  return {
    ok: true,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

/** Serves the mock index and the two package files by URL. */
function serveFixtures() {
  (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
    if (url.endsWith("/index.json")) return respondWith(mockIndex);
    if (url.endsWith("instrumentation-express-newhash00001.json")) return respondWith(newExpress);
    if (url.endsWith("instrumentation-express-oldhash00001.json")) return respondWith(oldExpress);
    return { ok: false, status: 404, headers: new Headers() };
  });
}

describe("javascript-data", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    global.fetch = vi.fn();
    await idbCache.clearAllCached();
    idbCache.closeDB();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    idbCache.closeDB();
  });

  describe("loadIndex", () => {
    it("loads index.json from the javascript data directory", async () => {
      serveFixtures();

      await expect(javascriptData.loadIndex()).resolves.toEqual(mockIndex);
      expect(global.fetch).toHaveBeenCalledWith("/data/javascript/index.json");
    });

    it("keeps module names available without loading package files", async () => {
      const index: JavascriptIndex = {
        ...mockIndex,
        packages: [
          mockIndex.packages[0],
          {
            ...mockIndex.packages[0],
            name: "browser-instrumentation",
            module_names: ["fetch", "xhr"],
          },
        ],
      };
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(respondWith(index));

      const loaded = await javascriptData.loadIndex();
      expect(loaded.packages[1].module_names).toEqual(["fetch", "xhr"]);
      expect(loaded.packages[0].module_names).toBeUndefined();
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("rejects a response without a packages list", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
        respondWith({ ecosystem: "javascript" })
      );

      await expect(javascriptData.loadIndex()).rejects.toThrow();
    });
  });

  describe("loadPackage", () => {
    it("loads the latest release when no version is given", async () => {
      serveFixtures();

      await expect(javascriptData.loadPackage("instrumentation-express")).resolves.toEqual(
        newExpress
      );
      expect(global.fetch).toHaveBeenCalledWith(
        "/data/javascript/packages/instrumentation-express/instrumentation-express-newhash00001.json"
      );
    });

    it("loads the file a specific release points at", async () => {
      serveFixtures();

      await expect(
        javascriptData.loadPackage("instrumentation-express", "0.68.0")
      ).resolves.toEqual(oldExpress);
    });

    it("fetches a file shared by two releases only once", async () => {
      serveFixtures();

      await javascriptData.loadPackage("instrumentation-express", "0.69.0");
      await javascriptData.loadPackage("instrumentation-express", "0.68.0");

      const fileFetches = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
        String(url).endsWith("oldhash00001.json")
      );
      expect(fileFetches).toHaveLength(1);
    });

    it("uses a pre-loaded index instead of fetching it again", async () => {
      serveFixtures();

      await javascriptData.loadPackage("instrumentation-express", undefined, mockIndex);

      expect(global.fetch).not.toHaveBeenCalledWith("/data/javascript/index.json");
    });

    it("throws for a package that is not in the index", async () => {
      serveFixtures();

      await expect(javascriptData.loadPackage("instrumentation-nope")).rejects.toThrow(
        'JavaScript package "instrumentation-nope" not found'
      );
    });

    it("throws for a version the package never released", async () => {
      serveFixtures();

      await expect(javascriptData.loadPackage("instrumentation-express", "9.9.9")).rejects.toThrow(
        "has no release 9.9.9"
      );
    });

    it("refuses a name that would escape the data directory", async () => {
      const index: JavascriptIndex = {
        ecosystem: "javascript",
        packages: [{ ...mockIndex.packages[0], name: "../secrets" }],
      };

      await expect(javascriptData.loadPackage("../secrets", undefined, index)).rejects.toThrow(
        "Invalid path segment"
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("rejects a package file whose name does not match the request", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
        respondWith({ ...newExpress, name: "instrumentation-koa" })
      );

      await expect(
        javascriptData.loadPackage("instrumentation-express", undefined, mockIndex)
      ).rejects.toThrow();
    });

    it("serves a cached package file without fetching, even a day later", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      await idbCache.setCached(
        "javascript-package-instrumentation-express-newhash00001",
        newExpress,
        idbCache.STORES.INSTRUMENTATIONS
      );
      vi.advanceTimersByTime(48 * 60 * 60 * 1000);
      (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("offline"));

      await expect(
        javascriptData.loadPackage("instrumentation-express", undefined, mockIndex)
      ).resolves.toEqual(newExpress);
      expect(global.fetch).not.toHaveBeenCalled();
      vi.useRealTimers();
    });
  });

  describe("loadConformance", () => {
    beforeEach(() => vi.stubGlobal("crypto", webcrypto));
    afterEach(() => vi.unstubAllGlobals());

    const mockConformance: JavascriptPackageConformance = {
      name: "browser-instrumentation",
      npm_package: "@opentelemetry/browser-instrumentation",
      package_version: null,
      source: {
        repository: "open-telemetry/semantic-conventions-conformance",
        revision: "8ab2635b4dfbf3470016f2a4fcb85c35f7630565",
        report_path: "docs/data/conformance.json",
        digest: `sha256:${"a".repeat(64)}`,
        schema_version: 1,
      },
      registry: {
        repository: "open-telemetry/semantic-conventions",
        ref: "v1.45.0",
        dir: "model",
      },
      target: {
        id: "browser/js/chrome/opentelemetry-browser-instrumentation",
        path: "scenarios/browser/js/chrome/opentelemetry-browser-instrumentation",
        domain: "browser",
        language: "js",
        instrumented_library: "chrome",
        runner: "http-conformance",
        scenario_classes: ["console", "errors", "web_vitals"],
        summary: {
          findings: 3,
          required: { declared: 4, emitted: 4 },
          recommended: { declared: 4, emitted: 3 },
        },
        signals: [],
        findings: [
          { id: "missing_attribute", signal_type: "log", message: "Missing event.name" },
          { id: "missing_attribute", signal_type: "resource", message: "Missing service.name" },
          { id: "missing_attribute", message: "Attribute missing" },
        ],
      },
    };

    const indexWithConformance: JavascriptIndex = {
      ecosystem: "javascript",
      packages: [
        ...mockIndex.packages,
        {
          name: "browser-instrumentation",
          npm_package: "@opentelemetry/browser-instrumentation",
          description: "Browser instrumentations",
          in_auto_instrumentations_node: false,
          platform: "browser",
          version: "0.13.0",
          releases: [{ version: "0.13.0", hash: "browserhash1" }],
          conformance: {
            hash: "c95c73b43940",
            registry_ref: "v1.45.0",
            scenario_classes: ["console", "errors", "web_vitals"],
            summary: mockConformance.target.summary,
          },
        },
      ],
    };

    it("returns null when a package has no conformance reference", async () => {
      await expect(
        javascriptData.loadConformance("instrumentation-express", indexWithConformance)
      ).resolves.toBeNull();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("loads and caches the content-addressed conformance file", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(respondWith(mockConformance));

      await expect(
        javascriptData.loadConformance("browser-instrumentation", indexWithConformance)
      ).resolves.toEqual(mockConformance);
      expect(global.fetch).toHaveBeenCalledWith(
        "/data/javascript/conformance/browser-instrumentation/browser-instrumentation-c95c73b43940.json"
      );

      // Second read comes straight from immutable cache.
      await javascriptData.loadConformance("browser-instrumentation", indexWithConformance);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("throws when the package is missing or path validation fails", async () => {
      await expect(
        javascriptData.loadConformance("does-not-exist", indexWithConformance)
      ).rejects.toThrow('JavaScript package "does-not-exist" not found');

      const unsafeIndex: JavascriptIndex = {
        ecosystem: "javascript",
        packages: [
          {
            ...indexWithConformance.packages[1],
            conformance: {
              ...indexWithConformance.packages[1].conformance!,
              hash: "../escape",
            },
          },
        ],
      };
      await expect(
        javascriptData.loadConformance("browser-instrumentation", unsafeIndex)
      ).rejects.toThrow("Invalid path segment");
    });

    it.each([
      { target: { ...mockConformance.target, scenario_classes: undefined } },
      { target: { ...mockConformance.target, domain: "gen-ai" } },
      { target: { ...mockConformance.target, signals: [null] } },
      { target: { ...mockConformance.target, findings: [null, null, null] } },
      { target: { ...mockConformance.target, summary: { findings: 14 } } },
      { source: { ...mockConformance.source, revision: "main" } },
      { registry: { ...mockConformance.registry, ref: "old" } },
      { npm_package: "wrong" },
    ])("rejects a partial or mismatched report before caching (%#)", async (change) => {
      const fetch = vi.mocked(global.fetch);
      fetch.mockResolvedValueOnce(respondWith({ ...mockConformance, ...change }) as Response);
      fetch.mockResolvedValueOnce(respondWith(mockConformance) as Response);
      const load = () =>
        javascriptData.loadConformance("browser-instrumentation", indexWithConformance);
      await expect(load()).rejects.toThrow();
      await expect(load()).resolves.toEqual(mockConformance);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("rejects fresh and cached reports whose content does not match the index hash", async () => {
      const tampered = {
        ...mockConformance,
        target: {
          ...mockConformance.target,
          findings: mockConformance.target.findings.map((finding) => ({
            ...finding,
            message: "Changed without changing the summary",
          })),
        },
      };
      const key = "javascript-conformance-browser-instrumentation-c95c73b43940";
      await idbCache.setCached(key, tampered, idbCache.STORES.INSTRUMENTATIONS);
      const fetch = vi.mocked(global.fetch);
      fetch.mockResolvedValueOnce(respondWith(tampered) as Response);
      fetch.mockResolvedValueOnce(respondWith(mockConformance) as Response);

      const load = () =>
        javascriptData.loadConformance("browser-instrumentation", indexWithConformance);
      await expect(load()).rejects.toThrow("Failed to validate fresh response");
      await expect(load()).resolves.toEqual(mockConformance);
      await expect(load()).resolves.toEqual(mockConformance);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("rejects a correctly hashed report missing its source schema version", async () => {
      const invalid = structuredClone(mockConformance);
      Reflect.deleteProperty(invalid.source, "schema_version");
      const entry = indexWithConformance.packages[1];
      const index = {
        ...indexWithConformance,
        packages: [{ ...entry, conformance: { ...entry.conformance!, hash: "54219e2e82d1" } }],
      };
      vi.mocked(global.fetch).mockResolvedValue(respondWith(invalid) as Response);

      await expect(javascriptData.loadConformance(entry.name, index)).rejects.toThrow(
        "Failed to validate fresh response"
      );
    });

    it("rejects a conformance payload whose package name does not match", async () => {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
        respondWith({ ...mockConformance, name: "other-package" })
      );

      await expect(
        javascriptData.loadConformance("browser-instrumentation", indexWithConformance)
      ).rejects.toThrow();
    });
  });
});
