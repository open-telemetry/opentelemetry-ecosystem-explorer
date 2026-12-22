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

/**
 * Build step (runs after `vite build`, alongside generate-agent-docs) that emits:
 *   - dist/seo/routes.json — canonical pathname -> { title, description } for every
 *     static route and every latest-version detail page. Consumed by the edge
 *     function to inject per-page metadata for social scrapers / non-JS crawlers.
 *   - dist/sitemap.xml — the full crawlable URL set (~500 URLs), absolute against
 *     the production origin. Overwrites the copy Vite emits from public/.
 *
 * Metadata text comes from the shared, dependency-free helper in src/lib/seo so
 * the generator, the client <Seo> component, and the edge all agree per URL.
 * Bun resolves the .ts import directly.
 */

import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { SITE_ORIGIN } from "../src/lib/seo/constants.ts";
import {
  activeStaticRouteMeta,
  collectorDetailPath,
  instrumentationDetailPath,
  javascriptDetailPath,
  pythonInstrumentationDetailPath,
  rubyGemDetailPath,
  deriveCollectorMeta,
  deriveInstrumentationMeta,
  deriveJavascriptMeta,
  derivePythonPackageMeta,
  deriveRubyGemMeta,
} from "../src/lib/seo/derive.ts";

const isTruthyEnv = (value) => ["true", "1", "yes"].includes((value ?? "").toLowerCase());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");
const publicDir = path.join(rootDir, "public");
const distDir = path.join(rootDir, "dist");

// Per-route sitemap hints. Anything not listed (i.e. detail pages) uses the
// detail defaults below.
const STATIC_SITEMAP_HINTS = {
  "/": { changefreq: "daily", priority: "1.0" },
  "/collector": { changefreq: "daily", priority: "0.9" },
  "/java-agent": { changefreq: "daily", priority: "0.9" },
  "/collector/components": { changefreq: "daily", priority: "0.8" },
  "/java-agent/instrumentation": { changefreq: "daily", priority: "0.8" },
  "/python/instrumentation": { changefreq: "daily", priority: "0.8" },
  "/javascript/instrumentation": { changefreq: "daily", priority: "0.8" },
  "/ruby/components": { changefreq: "daily", priority: "0.8" },
  "/java-agent/configuration": { changefreq: "weekly", priority: "0.7" },
  "/java-agent/configuration/builder": { changefreq: "weekly", priority: "0.6" },
  "/java-agent/releases": { changefreq: "weekly", priority: "0.7" },
  "/about": { changefreq: "monthly", priority: "0.5" },
};
const DETAIL_SITEMAP_HINT = { changefreq: "weekly", priority: "0.6" };

// Machine-readable documentation resources referenced by llms.txt. Listed in the
// sitemap so the sitemap and llms.txt reference a consistent URL set (this is what
// the Fern agent-score checks; a mismatch is flagged as "links not in sitemap").
const DOC_RESOURCE_URLS = [
  "/llms.txt",
  "/llms-full.txt",
  "/agent/collector/index.md",
  "/agent/collector/versions.md",
  "/agent/javaagent/index.md",
  "/agent/javaagent/versions.md",
  "/schemas/collector-component.schema.json",
  "/schemas/javaagent-instrumentation.schema.json",
];
const DOC_RESOURCE_HINT = { changefreq: "weekly", priority: "0.5" };

const readJson = async (publicPath, relPath) =>
  JSON.parse(await fs.readFile(path.join(publicPath, relPath), "utf-8"));

const latestVersion = (versionsIndex) => versionsIndex.versions.find((v) => v.is_latest)?.version;

/** Resolves the latest-version Collector components to canonical path -> meta. */
async function collectorRoutes(publicPath) {
  const routes = {};
  const versionsIndex = await readJson(publicPath, "data/collector/versions-index.json");
  const version = latestVersion(versionsIndex);
  if (!version) {
    console.warn("[WARN] No latest Collector version found; skipping collector detail routes.");
    return routes;
  }

  const manifest = await readJson(publicPath, `data/collector/versions/${version}-index.json`);
  const index = await readJson(publicPath, "data/collector/index.json");
  const byId = new Map(index.components.map((c) => [c.id, c]));

  for (const id of Object.keys(manifest.components || {})) {
    const component = byId.get(id);
    if (!component) {
      console.warn(`[WARN] Collector component in ${version} manifest missing from index: ${id}`);
      continue;
    }
    routes[collectorDetailPath(component)] = deriveCollectorMeta(component);
  }
  return routes;
}

/** Resolves the latest-version Java instrumentations to canonical path -> meta. */
async function javaAgentRoutes(publicPath) {
  const routes = {};
  const versionsIndex = await readJson(publicPath, "data/javaagent/versions-index.json");
  const version = latestVersion(versionsIndex);
  if (!version) {
    console.warn("[WARN] No latest Java agent version found; skipping instrumentation routes.");
    return routes;
  }

  const manifest = await readJson(publicPath, `data/javaagent/versions/${version}-index.json`);
  const index = await readJson(publicPath, "data/javaagent/index.json");
  const byName = new Map(index.components.map((c) => [c.name, c]));

  const names = [
    ...Object.keys(manifest.instrumentations || {}),
    ...Object.keys(manifest.custom_instrumentations || {}),
  ];
  for (const name of names) {
    const instrumentation = byName.get(name) ?? { name };
    routes[instrumentationDetailPath(instrumentation)] = deriveInstrumentationMeta(instrumentation);
  }
  return routes;
}

async function javascriptRoutes(publicPath) {
  const index = await readJson(publicPath, "data/javascript/index.json");
  if (!Array.isArray(index.packages)) {
    throw new Error("JavaScript index does not contain a packages array");
  }

  return Object.fromEntries(
    index.packages.map((pkg) => [
      javascriptDetailPath(pkg),
      { ...deriveJavascriptMeta(pkg), versions: pkg.releases.map((release) => release.version) },
    ])
  );
}

async function pythonRoutes(publicPath) {
  const index = await readJson(publicPath, "data/python/index.json");
  if (!Array.isArray(index.packages)) {
    throw new Error("Python index does not contain a packages array");
  }

  return Object.fromEntries(
    index.packages.map((pkg) => [
      pythonInstrumentationDetailPath(pkg),
      derivePythonPackageMeta(pkg),
    ])
  );
}

async function rubyRoutes(publicPath) {
  const index = await readJson(publicPath, "data/ruby/index.json");
  if (!Array.isArray(index.packages)) {
    throw new Error("Ruby index does not contain a packages array");
  }

  return Object.fromEntries(
    index.packages.map((gem) => [rubyGemDetailPath(gem), deriveRubyGemMeta(gem)])
  );
}

const xmlEscape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function semanticConventionsDocUrls(outputDir) {
  try {
    const raw = await fs.readFile(
      path.join(outputDir, "data/semantic-conventions/accepted-history.json"),
      "utf-8"
    );
    const history = JSON.parse(raw);
    const laneUrls = (history.lanes ?? []).map(
      (lane) => `/agent/semantic-conventions/${lane.id}.md`
    );
    return [
      "/agent/semantic-conventions/index.md",
      "/data/semantic-conventions/accepted-history.json",
      "/schemas/semantic-conventions-history.schema.json",
      ...laneUrls,
    ];
  } catch {
    console.warn(
      "[WARN] No semantic-conventions accepted-history.json in dist; skipping semantic-conventions sitemap entries."
    );
    return [];
  }
}

function buildSitemap(pathnames, docResourceSet) {
  const urls = pathnames
    .map((pathname) => {
      const hint = docResourceSet.has(pathname)
        ? DOC_RESOURCE_HINT
        : (STATIC_SITEMAP_HINTS[pathname] ?? DETAIL_SITEMAP_HINT);
      return [
        "  <url>",
        `    <loc>${xmlEscape(SITE_ORIGIN + pathname)}</loc>`,
        `    <changefreq>${hint.changefreq}</changefreq>`,
        `    <priority>${hint.priority}</priority>`,
        "  </url>",
      ].join("\n");
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export async function generateSeo(publicPath = publicDir, outputDir = distDir) {
  console.log("Generating SEO manifest and sitemap...");

  const javascriptEnabled = isTruthyEnv(process.env.VITE_FEATURE_FLAG_V1_REDESIGN);
  const routes = {
    ...activeStaticRouteMeta(javascriptEnabled),
    ...(javascriptEnabled ? await javascriptRoutes(publicPath) : {}),
    ...(await collectorRoutes(publicPath)),
    ...(await javaAgentRoutes(publicPath)),
    ...(await pythonRoutes(publicPath)),
    ...(await rubyRoutes(publicPath)),
  };

  // routes.json — sorted keys for stable diffs.
  const sortedRoutes = Object.fromEntries(
    Object.keys(routes)
      .sort()
      .map((k) => [k, routes[k]])
  );
  await fs.mkdir(path.join(outputDir, "seo"), { recursive: true });
  await fs.writeFile(
    path.join(outputDir, "seo/routes.json"),
    `${JSON.stringify(sortedRoutes, null, 2)}\n`
  );
  console.log(` - Generated dist/seo/routes.json (${Object.keys(sortedRoutes).length} routes)`);

  // Sitemap: app routes + machine-readable doc resources. Home first, then
  // everything else sorted for stable diffs.
  const docResourceUrls = [...DOC_RESOURCE_URLS, ...(await semanticConventionsDocUrls(outputDir))];
  const docResourceSet = new Set(docResourceUrls);
  const pathnames = [...new Set([...Object.keys(routes), ...docResourceUrls])].sort((a, b) => {
    if (a === "/") return -1;
    if (b === "/") return 1;
    return a.localeCompare(b);
  });
  await fs.writeFile(path.join(outputDir, "sitemap.xml"), buildSitemap(pathnames, docResourceSet));
  console.log(` - Generated dist/sitemap.xml (${pathnames.length} URLs)`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  generateSeo().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
