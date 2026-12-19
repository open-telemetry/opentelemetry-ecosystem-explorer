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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { isChunkLoadError, reloadForChunkError } from "./chunk-reload";

const chunkError = () =>
  new TypeError(
    "Failed to fetch dynamically imported module: https://explorer.opentelemetry.io/assets/home-page-C72OZvFB.js"
  );

describe("isChunkLoadError", () => {
  it.each([
    "Failed to fetch dynamically imported module: https://x/a.js",
    "error loading dynamically imported module: https://x/a.js",
    "Importing a module script failed.",
    "'text/html' is not a valid JavaScript MIME type for module script 'https://x/a.js'",
  ])("matches %s", (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true);
  });

  it("ignores other errors and non-errors", () => {
    expect(isChunkLoadError(new Error("Test error"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch dynamically imported module")).toBe(false);
  });
});

describe("reloadForChunkError", () => {
  const reload = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubGlobal("location", { reload });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    reload.mockReset();
  });

  it("reloads once for a chunk error", () => {
    expect(reloadForChunkError(chunkError())).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload for other errors", () => {
    expect(reloadForChunkError(new Error("Test error"))).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload again in the same build, however much later it fails", () => {
    expect(reloadForChunkError(chunkError())).toBe(true);
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(reloadForChunkError(chunkError())).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads again once a new build is deployed", () => {
    sessionStorage.setItem("chunk-reload:previous-build", "1");
    expect(reloadForChunkError(chunkError())).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload when sessionStorage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    try {
      expect(reloadForChunkError(chunkError())).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});
