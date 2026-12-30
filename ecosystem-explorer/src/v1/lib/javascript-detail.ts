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

/*
 * Pure helpers for the JavaScript package detail page: URLs, release resolution
 * and the list filters carried over from the list page.
 *
 * Every external URL is built from registry strings, so each one goes through
 * `safeHttpUrl` and only `http:`/`https:` URLs reach an `href`.
 */

import { javascriptDetailPath } from "@/lib/seo/derive";
import type {
  JavascriptIndex,
  JavascriptIndexPackage,
  JavascriptRelatedPackage,
} from "@/types/javascript";
import { npmPackageUrl, safeHttpUrl } from "@/v1/lib/javascript-filters";

export const JAVASCRIPT_LIST_PATH = "/javascript/instrumentation";

/** Router state key the list page uses to hand its filters to a detail page. */
const LIST_SEARCH_STATE_KEY = "javascriptListSearch";

export interface JavascriptListReturnState {
  [LIST_SEARCH_STATE_KEY]: string;
}

/** Router state for a list-to-detail link, so the detail breadcrumb can restore the filters. */
export function listReturnState(search: string): JavascriptListReturnState {
  return { [LIST_SEARCH_STATE_KEY]: search };
}

/**
 * The list page URL to return to from a detail page. Uses the list query string
 * carried in router state when it is a plain `?query`, otherwise the bare list.
 */
export function javascriptListHref(state: unknown): string {
  if (state && typeof state === "object" && LIST_SEARCH_STATE_KEY in state) {
    const search = (state as Record<string, unknown>)[LIST_SEARCH_STATE_KEY];
    if (typeof search === "string" && /^\?[^#]*$/.test(search) && search.length > 1) {
      return `${JAVASCRIPT_LIST_PATH}${search}`;
    }
  }
  return JAVASCRIPT_LIST_PATH;
}

/**
 * Detail URL for a package release. The latest release drops `version` so the
 * canonical URL stays version-less. Other query parameters in `baseSearch` are kept.
 */
export function javascriptReleaseHref(
  name: string,
  version: string,
  latestVersion: string,
  baseSearch = ""
): string {
  const params = new URLSearchParams(baseSearch);
  if (version === latestVersion) {
    params.delete("version");
  } else {
    params.set("version", version);
  }
  const qs = params.toString();
  return `${javascriptDetailPath({ name })}${qs ? `?${qs}` : ""}`;
}

export type ResolvedRelease =
  | { status: "found"; version: string; hash: string; isLatest: boolean }
  | { status: "unknown"; requested: string; latest: string };

/**
 * Resolves `?version=` against a package's releases. No value (or `latest`) means
 * the newest release. A value that is not one of the releases is reported as
 * unknown instead of silently showing a different release.
 */
export function resolveRelease(
  entry: Pick<JavascriptIndexPackage, "releases">,
  requested: string | null
): ResolvedRelease | null {
  const latest = entry.releases[0];
  if (!latest) return null;
  const wanted = requested?.trim();
  if (!wanted || wanted === "latest") {
    return { status: "found", version: latest.version, hash: latest.hash, isLatest: true };
  }
  const match = entry.releases.find((r) => r.version === wanted);
  if (!match) {
    return { status: "unknown", requested: wanted, latest: latest.version };
  }
  return {
    status: "found",
    version: match.version,
    hash: match.hash,
    isLatest: match.version === latest.version,
  };
}

const GITHUB_REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GIT_REF = /^[A-Za-z0-9_.\-/]+$/;

function isSafeRepository(repository: string | null | undefined): repository is string {
  if (!repository || !GITHUB_REPOSITORY.test(repository)) return false;
  return !repository.split("/").some((part) => part === "." || part === "..");
}

function encodePath(path: string): string | null {
  const parts = path.split("/").filter((part) => part.length > 0);
  if (parts.length === 0 || parts.some((part) => part === "." || part === "..")) return null;
  return parts.map(encodeURIComponent).join("/");
}

/** `https://github.com/{owner}/{repo}` for an `owner/repo` string, or null. */
export function githubRepositoryUrl(repository: string | null | undefined): string | null {
  if (!isSafeRepository(repository)) return null;
  return safeHttpUrl(`https://github.com/${repository}`);
}

/**
 * GitHub URL for a path in a repository at `ref` (default branch `main`).
 * `kind` is `tree` for directories and `blob` for files.
 */
export function githubPathUrl(
  repository: string | null | undefined,
  path: string | null | undefined,
  options: { ref?: string; kind?: "tree" | "blob" } = {}
): string | null {
  const ref = options.ref ?? "main";
  if (!isSafeRepository(repository) || !path || !GIT_REF.test(ref)) return null;
  const encoded = encodePath(path.trim());
  if (!encoded) return null;
  const refPath = encodePath(ref);
  if (!refPath) return null;
  return safeHttpUrl(
    `https://github.com/${repository}/${options.kind ?? "tree"}/${refPath}/${encoded}`
  );
}

/** GitHub URL for a repository at `ref`, optionally inside directory `dir`. */
export function githubRefUrl(
  repository: string | null | undefined,
  ref: string | null | undefined,
  dir?: string | null
): string | null {
  if (!isSafeRepository(repository) || !ref || !GIT_REF.test(ref)) return null;
  if (dir?.trim()) return githubPathUrl(repository, dir, { ref });
  const refPath = encodePath(ref);
  return refPath ? safeHttpUrl(`https://github.com/${repository}/tree/${refPath}`) : null;
}

/** npm page for a package, pinned to `version` when given. */
export function npmReleaseUrl(
  npmPackage: string | null | undefined,
  version?: string | null
): string | null {
  const base = npmPackageUrl(npmPackage);
  if (!base) return null;
  const v = version?.trim();
  return safeHttpUrl(v ? `${base}/v/${encodeURIComponent(v)}` : base);
}

export type RelatedTarget =
  | { kind: "internal"; href: string; label: string }
  | { kind: "external"; href: string; label: string }
  | { kind: "text"; label: string };

/**
 * Where a related package should link: its own detail page when it is in the
 * catalogue, its npm page otherwise, or plain text when neither is available.
 */
export function relatedTarget(
  item: Pick<JavascriptRelatedPackage, "npm_package">,
  index: Pick<JavascriptIndex, "packages"> | null | undefined
): RelatedTarget {
  const label = item.npm_package?.trim() ?? "";
  const catalogued = index?.packages.find((p) => p.npm_package?.trim() === label);
  if (label && catalogued) {
    return { kind: "internal", href: javascriptDetailPath(catalogued), label };
  }
  const npm = npmPackageUrl(label);
  if (npm) return { kind: "external", href: npm, label };
  return { kind: "text", label };
}
