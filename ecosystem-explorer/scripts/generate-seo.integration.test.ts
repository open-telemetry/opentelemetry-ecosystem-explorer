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

import { describe, it, expect } from "vite-plus/test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error -- untyped build script imported to verify generated artifacts.
import { generateSeo } from "./generate-seo.mjs";
import { SITE_ORIGIN } from "../src/lib/seo/constants";
import {
  derivePythonPackageMeta,
  pythonInstrumentationDetailPath,
} from "../src/lib/seo/derive";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, "../public");
const packages = JSON.parse(
  readFileSync(resolve(publicDir, "data/python/index.json"), "utf-8")
).packages;

describe("SEO generation: Python package pages", () => {
  it("adds package metadata to the routes manifest and package URLs to the sitemap", async () => {
    const outDir = mkdtempSync(resolve(tmpdir(), "seo-python-"));
    try {
      await generateSeo(publicDir, outDir);

      const routes = JSON.parse(readFileSync(resolve(outDir, "seo/routes.json"), "utf-8"));
      const sitemap = readFileSync(resolve(outDir, "sitemap.xml"), "utf-8");
      const detailRoutes = Object.keys(routes).filter((route) =>
        route.startsWith("/python/instrumentation/")
      );

      expect(detailRoutes).toHaveLength(packages.length);
      for (const pkg of packages) {
        const route = pythonInstrumentationDetailPath(pkg);
        expect(routes[route]).toEqual(derivePythonPackageMeta(pkg));
        expect(sitemap).toContain(`<loc>${SITE_ORIGIN}${route}</loc>`);
      }

      expect(routes["/python/instrumentation/unknown-package"]).toBeUndefined();
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
