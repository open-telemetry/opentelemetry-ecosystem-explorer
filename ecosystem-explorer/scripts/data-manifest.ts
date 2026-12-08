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

export const MANIFEST_SCHEMA_VERSION = 1;
export const RELEASES_ORIGIN =
  "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/releases/download";

const ECOSYSTEM_KEY = /^[a-z][a-z0-9-]*$/;
const DIGEST = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{7,40}$/;

export interface EcosystemPin {
  ecosystem: string;
  releaseTag: string;
  asset: string;
  contentDigest: string;
  archiveSha256: string;
}

export interface InvalidPin {
  ecosystem: string;
  reason: string;
}

export interface ParsedManifest {
  pins: EcosystemPin[];
  invalid: InvalidPin[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePin(ecosystem: string, block: unknown): EcosystemPin | string {
  if (!ECOSYSTEM_KEY.test(ecosystem)) {
    return "ecosystem key must match ^[a-z][a-z0-9-]*$";
  }
  if (!isRecord(block)) {
    return "block must be an object";
  }
  const { release_tag, asset, content_digest, archive_sha256, registry_commit } = block;
  if (typeof release_tag !== "string" || release_tag === "") {
    return "release_tag must be a non-empty string";
  }
  if (asset !== `${ecosystem}.tar.gz`) {
    return `asset must equal ${ecosystem}.tar.gz`;
  }
  if (typeof content_digest !== "string" || !DIGEST.test(content_digest)) {
    return "content_digest must be 64 lowercase hex characters";
  }
  if (typeof archive_sha256 !== "string" || !DIGEST.test(archive_sha256)) {
    return "archive_sha256 must be 64 lowercase hex characters";
  }
  if (typeof registry_commit !== "string" || !COMMIT.test(registry_commit)) {
    return "registry_commit must be 7 to 40 lowercase hex characters";
  }
  return {
    ecosystem,
    releaseTag: release_tag,
    asset,
    contentDigest: content_digest,
    archiveSha256: archive_sha256,
  };
}

export function parseManifest(text: string): ParsedManifest {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch (error) {
    throw new Error("manifest is not valid JSON", { cause: error });
  }
  if (!isRecord(document)) {
    throw new Error("manifest must be a JSON object");
  }
  if (document.schema_version !== MANIFEST_SCHEMA_VERSION) {
    throw new Error(`manifest schema_version must be ${MANIFEST_SCHEMA_VERSION}`);
  }
  if (!isRecord(document.ecosystems)) {
    throw new Error("manifest ecosystems must be an object");
  }

  const pins: EcosystemPin[] = [];
  const invalid: InvalidPin[] = [];
  for (const [ecosystem, block] of Object.entries(document.ecosystems)) {
    const result = parsePin(ecosystem, block);
    if (typeof result === "string") {
      invalid.push({ ecosystem, reason: result });
    } else {
      pins.push(result);
    }
  }
  pins.sort((a, b) => a.ecosystem.localeCompare(b.ecosystem));
  return { pins, invalid };
}

export function releaseAssetUrl(pin: EcosystemPin): string {
  return `${RELEASES_ORIGIN}/${encodeURIComponent(pin.releaseTag)}/${encodeURIComponent(pin.asset)}`;
}
