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
 * Returns true only when the URL uses http: or https: protocol.
 * Prevents link-based XSS from non-http(s) schemes such as javascript: or data:.
 */
export function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const SOURCE_BASE_URL =
  "https://github.com/open-telemetry/opentelemetry-java-instrumentation/tree/main/";

export function buildSourceUrl(sourcePath: string): string | null {
  if (!sourcePath || sourcePath.startsWith("/") || sourcePath.startsWith("\\")) {
    return null;
  }

  try {
    new URL(sourcePath);
    return isSafeUrl(sourcePath) ? sourcePath : null;
  } catch {
    const path = sourcePath
      .trim()
      .replaceAll("\t", "")
      .replaceAll("\n", "")
      .replaceAll("\r", "")
      .split(/[?#]/, 1)[0];
    const hasTraversalSegment = path.split(/[\\/]/).some((segment) => {
      try {
        const decoded = decodeURIComponent(segment);
        return decoded === "." || decoded === "..";
      } catch {
        return segment === "." || segment === "..";
      }
    });

    if (hasTraversalSegment) {
      return null;
    }

    try {
      const resolvedUrl = new URL(sourcePath, SOURCE_BASE_URL);
      return resolvedUrl.href.startsWith(SOURCE_BASE_URL) ? resolvedUrl.href : null;
    } catch {
      return null;
    }
  }
}
