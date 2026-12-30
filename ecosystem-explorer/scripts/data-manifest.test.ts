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
import { describe, expect, it } from "vite-plus/test";
import { parseManifest, releaseAssetUrl } from "./data-manifest";

const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);
const SHA_A = "c".repeat(64);
const SHA_B = "d".repeat(64);

function block(ecosystem: string, overrides: Record<string, unknown> = {}) {
  return {
    release_tag: `data-${ecosystem}-abc123`,
    asset: `${ecosystem}.tar.gz`,
    content_digest: DIGEST_A,
    archive_sha256: SHA_A,
    registry_commit: "deadbeef",
    ...overrides,
  };
}

function manifest(ecosystems: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ schema_version: 1, ecosystems, ...extra });
}

describe("parseManifest", () => {
  it("parses every block of a valid manifest", () => {
    const text = manifest({
      python: block("python", { content_digest: DIGEST_B, archive_sha256: SHA_B }),
      javaagent: block("javaagent"),
    });

    expect(parseManifest(text)).toEqual({
      pins: [
        {
          ecosystem: "javaagent",
          releaseTag: "data-javaagent-abc123",
          asset: "javaagent.tar.gz",
          contentDigest: DIGEST_A,
          archiveSha256: SHA_A,
        },
        {
          ecosystem: "python",
          releaseTag: "data-python-abc123",
          asset: "python.tar.gz",
          contentDigest: DIGEST_B,
          archiveSha256: SHA_B,
        },
      ],
      invalid: [],
    });
  });

  it("ignores unknown keys at the top level and inside a block", () => {
    const text = manifest(
      { python: block("python", { extra: 1 }) },
      { generated_at: "now", other: { a: 1 } }
    );

    expect(parseManifest(text).pins).toEqual([
      {
        ecosystem: "python",
        releaseTag: "data-python-abc123",
        asset: "python.tar.gz",
        contentDigest: DIGEST_A,
        archiveSha256: SHA_A,
      },
    ]);
  });

  it.each([
    ["missing schema_version", JSON.stringify({ ecosystems: {} })],
    ["schema_version 2", JSON.stringify({ schema_version: 2, ecosystems: {} })],
    ["schema_version string", JSON.stringify({ schema_version: "1", ecosystems: {} })],
    ["schema_version boolean", JSON.stringify({ schema_version: true, ecosystems: {} })],
    ["invalid JSON", "{ not json"],
    ["array document", "[]"],
    ["missing ecosystems", JSON.stringify({ schema_version: 1 })],
  ])("throws on a document error: %s", (_name, text) => {
    expect(() => parseManifest(text)).toThrow(/schema_version|JSON|ecosystems/);
  });

  it.each([
    ["uppercase digest", "python", block("python", { content_digest: "A".repeat(64) })],
    ["63-char digest", "python", block("python", { archive_sha256: "a".repeat(63) })],
    ["empty release_tag", "python", block("python", { release_tag: "" })],
    ["mismatched asset", "python", block("python", { asset: "other.tar.gz" })],
    ["missing registry_commit", "python", block("python", { registry_commit: undefined })],
    ["6-char registry_commit", "python", block("python", { registry_commit: "abcdef" })],
    ["non-hex registry_commit", "python", block("python", { registry_commit: "main" })],
    ["uppercase registry_commit", "python", block("python", { registry_commit: "DEADBEEF" })],
    ["41-char registry_commit", "python", block("python", { registry_commit: "a".repeat(41) })],
    ["null block", "python", null],
    ["path traversal key", "../x", block("../x")],
    ["uppercase key", "Java", block("Java")],
  ])("reports an invalid block and keeps its sibling: %s", (_name, key, value) => {
    const result = parseManifest(manifest({ [key]: value, javaagent: block("javaagent") }));

    expect(result.invalid).toHaveLength(1);
    expect(result.invalid[0].ecosystem).toBe(key);
    expect(result.pins.map((pin) => pin.ecosystem)).toEqual(["javaagent"]);
  });
});

describe("releaseAssetUrl", () => {
  it("builds the literal releases URL", () => {
    const url = releaseAssetUrl({
      ecosystem: "python",
      releaseTag: "data-python-e37fef096419",
      asset: "python.tar.gz",
      contentDigest: DIGEST_A,
      archiveSha256: SHA_A,
    });

    expect(url).toBe(
      "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/releases/download/data-python-e37fef096419/python.tar.gz"
    );
  });
});
