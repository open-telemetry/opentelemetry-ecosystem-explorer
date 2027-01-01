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

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const STYLES_DIR = dirname(fileURLToPath(import.meta.url));

function readStyles(dir: string): string {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(join(dir, file), "utf8"))
    .join("\n");
}

describe("v1 color tokens", () => {
  // The browser drops a declaration that reads an undefined token, without an error anywhere.
  it("defines every color the v1 stylesheets use", () => {
    const v1 = readStyles(STYLES_DIR);
    const all = v1 + readStyles(join(STYLES_DIR, "../../styles"));
    const defined = new Set(Array.from(all.matchAll(/(--[\w-]+-hsl):/g), (match) => match[1]));
    const used = new Set(Array.from(v1.matchAll(/var\((--[\w-]+-hsl)/g), (match) => match[1]));

    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((token) => !defined.has(token))).toEqual([]);
  });

  it("uses solid contrast-safe colors instead of gradient text for title accents", () => {
    const coverBlock = readFileSync(join(STYLES_DIR, "cover-block.css"), "utf8");

    expect(coverBlock).not.toMatch(/background-clip:\s*text/);
    expect(coverBlock).toMatch(
      /\.td-cover-block__title-accent\s*\{[^}]*color:\s*hsl\(var\(--otel-orange-hsl\)\)/
    );
    expect(coverBlock).toMatch(
      /\[data-theme="light"\]\s+\.td-cover-block__title-accent\s*\{[^}]*color:\s*hsl\(var\(--otel-blue-hsl\)\)/
    );
    expect(coverBlock).toMatch(
      /\.td-cover-block\s+\.td-cover-block__title-accent\s*\{[^}]*color:\s*hsl\(var\(--otel-orange-hsl\)\)/
    );
  });
});
