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
 * A tab opened before a deploy still references the previous build's hashed
 * chunks, which the deploy removed. Lazy routes then fail to load: the request
 * 404s, or the host's SPA fallback serves index.html in place of the script.
 * Reloading picks up the new build.
 */

// One reload per build. Keying on the build, rather than a cooldown, stops a
// reload loop when a chunk is broken in the current build however slowly the
// page loads: the second failure in the same build shows the error instead.
// A later deploy changes the key, so a long-lived tab can still recover again.
const RELOAD_KEY = `chunk-reload:${__APP_VERSION__}`;

// Chromium, Firefox, Safari, and the MIME error from an HTML fallback page.
const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /is not a valid JavaScript MIME type/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(error.message));
}

/**
 * Reloads the page for a chunk load error, once per build. Returns true when a
 * reload was started. Returns false when the error is something else, this
 * build already reloaded once in this tab, or sessionStorage is unavailable to
 * record the attempt (without it there is no loop guard).
 */
export function reloadForChunkError(error: unknown): boolean {
  if (!isChunkLoadError(error)) return false;
  try {
    if (sessionStorage.getItem(RELOAD_KEY)) return false;
    sessionStorage.setItem(RELOAD_KEY, "1");
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
