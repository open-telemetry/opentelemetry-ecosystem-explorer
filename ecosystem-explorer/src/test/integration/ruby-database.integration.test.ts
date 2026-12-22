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

import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";
import { loadIndex, loadPackage } from "@/lib/api/ruby-data";
import { COMPONENT_TYPES } from "@/features/ruby/utils/catalogue";
import { gemLinks } from "@/lib/ruby-links";

beforeAll(() => installFetchInterceptor());
afterAll(() => uninstallFetchInterceptor());

describe("ruby database", () => {
  it("gives every gem a known type and lists its latest release first", async () => {
    const index = await loadIndex();

    expect(index.ecosystem).toBe("ruby");
    expect(index.packages.length).toBeGreaterThan(0);
    for (const gem of index.packages) {
      expect(COMPONENT_TYPES).toContain(gem.component_type);
      expect(gem.version).toBe(gem.releases[0].version);
    }
  });

  it("resolves every release to a gem file with a source link", async () => {
    const index = await loadIndex();

    for (const { name, releases } of index.packages) {
      for (const { version } of releases) {
        const gem = await loadPackage(name, version, index);
        expect(gem.name).toBe(name);
        expect(gem).not.toHaveProperty("version");
        expect(gemLinks(gem, version).source).not.toBeNull();
      }
    }
  });
});
