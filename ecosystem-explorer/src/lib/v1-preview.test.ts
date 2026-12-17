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
import {
  isV1PreviewAvailable,
  isV1PreviewEnabled,
  setV1Preview,
  shouldRenderV1,
} from "./v1-preview";

const STORAGE_KEY = "explorer-v1-preview";

function visit(path: string) {
  window.history.replaceState(null, "", path);
}

describe("v1 preview", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "");
    window.localStorage.clear();
    visit("/");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    window.localStorage.clear();
    visit("/");
  });

  it("is off by default", () => {
    expect(isV1PreviewEnabled()).toBe(false);
    expect(shouldRenderV1()).toBe(false);
  });

  it("turns on with ?v1=on and remembers it after the param is gone", () => {
    visit("/collector?v1=on");
    expect(shouldRenderV1()).toBe(true);

    visit("/collector");
    expect(shouldRenderV1()).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("on");
  });

  it("turns off with ?v1=off", () => {
    window.localStorage.setItem(STORAGE_KEY, "on");
    visit("/?v1=off");
    expect(shouldRenderV1()).toBe(false);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("renders V1 when the build flag is on, whatever the visitor chose", () => {
    vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", "true");
    visit("/?v1=off");
    expect(shouldRenderV1()).toBe(true);
    expect(isV1PreviewAvailable()).toBe(false);
  });

  it("is available only on builds without the V1 flag", () => {
    expect(isV1PreviewAvailable()).toBe(true);
  });

  it("treats unavailable storage as off", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(isV1PreviewEnabled()).toBe(false);
  });

  function mockNavigation(href: string) {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ href, reload } as unknown as Location);
    const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    return { reload, replaceState };
  }

  it("persists the choice and reloads without the param", () => {
    const { reload, replaceState } = mockNavigation("http://localhost/java-agent?v1=off&tab=x");

    setV1Preview(true);

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("on");
    expect(replaceState).toHaveBeenCalledWith(
      window.history.state,
      "",
      "http://localhost/java-agent?tab=x"
    );
    expect(reload).toHaveBeenCalled();
  });

  it("keeps the choice in the URL when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const { reload, replaceState } = mockNavigation("http://localhost/java-agent?tab=x");

    setV1Preview(true);

    expect(replaceState).toHaveBeenCalledWith(
      window.history.state,
      "",
      "http://localhost/java-agent?tab=x&v1=on"
    );
    expect(reload).toHaveBeenCalled();
  });
});
