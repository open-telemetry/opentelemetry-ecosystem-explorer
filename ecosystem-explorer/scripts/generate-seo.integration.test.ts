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

import { describe, it, expect, vi } from "vite-plus/test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error -- untyped build script imported to verify generated artifacts.
import { generateSeo } from "./generate-seo.mjs";
import { SITE_ORIGIN } from "../src/lib/seo/constants";
import {
  derivePythonPackageMeta,
  pythonInstrumentationDetailPath,
  deriveJavascriptMeta,
  javascriptDetailPath,
  deriveRubyGemMeta,
  rubyGemDetailPath,
} from "../src/lib/seo/derive";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, "../public");
const packages = JSON.parse(
  readFileSync(resolve(publicDir, "data/python/index.json"), "utf-8")
).packages;

describe("SEO generation: JavaScript package pages", () => {
  it.each([true, false])("gates direct links on V1=%s", async (v1) => {
    const outDir = mkdtempSync(resolve(tmpdir(), "seo-javascript-"));
    try {
      vi.stubEnv("VITE_FEATURE_FLAG_V1_REDESIGN", String(v1));
      await generateSeo(publicDir, outDir);
      const routes = JSON.parse(readFileSync(resolve(outDir, "seo/routes.json"), "utf-8"));
      const sitemap = readFileSync(resolve(outDir, "sitemap.xml"), "utf-8");
      const paths = Object.keys(routes).filter((route) => route.startsWith("/javascript/"));
      if (!v1) {
        expect(paths).toHaveLength(0);
        expect(sitemap).not.toContain("/javascript/instrumentation");
        return;
      }
      const index = JSON.parse(
        readFileSync(resolve(publicDir, "data/javascript/index.json"), "utf-8")
      );
      expect(paths).toHaveLength(index.packages.length + 1);
      expect(paths).toContain("/javascript/instrumentation");
      for (const pkg of index.packages) {
        const route = javascriptDetailPath(pkg);
        expect(routes[route]).toEqual({
          ...deriveJavascriptMeta(pkg),
          versions: pkg.releases.map((release: { version: string }) => release.version),
        });
        expect(sitemap).toContain(`<loc>${SITE_ORIGIN}${route}</loc>`);
      }
    } finally {
      vi.unstubAllEnvs();
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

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

describe("SEO generation: Ruby gem pages", () => {
  it("adds every gem to the routes manifest and the sitemap", async () => {
    const outDir = mkdtempSync(resolve(tmpdir(), "seo-ruby-"));
    try {
      await generateSeo(publicDir, outDir);

      const routes = JSON.parse(readFileSync(resolve(outDir, "seo/routes.json"), "utf-8"));
      const sitemap = readFileSync(resolve(outDir, "sitemap.xml"), "utf-8");
      const { packages: gems } = JSON.parse(
        readFileSync(resolve(publicDir, "data/ruby/index.json"), "utf-8")
      );

      expect(routes["/ruby/components"]).toBeDefined();
      for (const gem of gems) {
        const route = rubyGemDetailPath(gem);
        expect(routes[route]).toEqual(deriveRubyGemMeta(gem));
        expect(sitemap).toContain(`<loc>${SITE_ORIGIN}${route}</loc>`);
      }
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe("SEO generation: semantic-conventions resources", () => {
  it("adds index, history JSON, schema, and dynamic lane URLs once each to the sitemap", async () => {
    const outDir = mkdtempSync(resolve(tmpdir(), "seo-semconv-"));
    try {
      const semconvDir = resolve(outDir, "data/semantic-conventions");
      mkdirSync(semconvDir, { recursive: true });
      writeFileSync(
        resolve(semconvDir, "accepted-history.json"),
        JSON.stringify({
          lanes: [{ id: "gen_ai" }, { id: "http" }, { id: "custom_lane" }],
        })
      );

      await generateSeo(publicDir, outDir);

      const sitemap = readFileSync(resolve(outDir, "sitemap.xml"), "utf-8");
      const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      expect(new Set(locs).size).toBe(locs.length);

      const expectedUrls = [
        "/agent/semantic-conventions/index.md",
        "/data/semantic-conventions/accepted-history.json",
        "/schemas/semantic-conventions-history.schema.json",
        "/agent/semantic-conventions/gen_ai.md",
        "/agent/semantic-conventions/http.md",
        "/agent/semantic-conventions/custom_lane.md",
      ];

      for (const url of expectedUrls) {
        const expectedLoc = `${SITE_ORIGIN}${url}`;
        expect(locs.filter((loc) => loc === expectedLoc)).toHaveLength(1);
        expect(sitemap).toContain(
          [
            "  <url>",
            `    <loc>${expectedLoc}</loc>`,
            "    <changefreq>weekly</changefreq>",
            "    <priority>0.5</priority>",
            "  </url>",
          ].join("\n")
        );
      }
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
