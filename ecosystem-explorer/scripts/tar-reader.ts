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
import { gunzipSync } from "node:zlib";

export interface TarEntry {
  path: string;
  data: Uint8Array;
}

const BLOCK = 512;
const NAME_END = 100;
const SIZE_OFFSET = 124;
const SIZE_LENGTH = 12;
const CHECKSUM_OFFSET = 148;
const CHECKSUM_END = 156;
const TYPEFLAG_OFFSET = 156;
const LONG_NAME_ENTRY = "././@LongLink";
const FORBIDDEN_PATH_CHARACTERS = /[\\\r\n\0]/;
const OCTAL = /^[0-7]+$/;

const utf8 = new TextDecoder("utf-8", { fatal: true });

function isZero(bytes: Uint8Array): boolean {
  return bytes.every((byte) => byte === 0);
}

function untilNul(bytes: Uint8Array): Uint8Array {
  const end = bytes.indexOf(0);
  return end === -1 ? bytes : bytes.subarray(0, end);
}

function parseOctal(field: Uint8Array, label: string): number {
  const text = Buffer.from(field)
    .toString("latin1")
    .replace(/^ +/, "")
    .replace(/[\0 ]+$/, "");
  if (!OCTAL.test(text)) {
    throw new Error(`tar: ${label} is not an octal number`);
  }
  return parseInt(text, 8);
}

function headerChecksum(header: Uint8Array): number {
  let sum = 0;
  for (let index = 0; index < BLOCK; index++) {
    sum += index >= CHECKSUM_OFFSET && index < CHECKSUM_END ? 0x20 : header[index];
  }
  return sum;
}

function validatePath(path: string): void {
  if (path === "" || path.startsWith("/") || FORBIDDEN_PATH_CHARACTERS.test(path)) {
    throw new Error(`tar: unsafe path ${JSON.stringify(path)}`);
  }
  for (const segment of path.split("/")) {
    if (segment === "" || segment === "." || segment === "..") {
      throw new Error(`tar: unsafe path ${JSON.stringify(path)}`);
    }
  }
}

function decodeName(bytes: Uint8Array): string {
  try {
    return utf8.decode(bytes);
  } catch {
    throw new Error("tar: path is not valid UTF-8");
  }
}

export function readTarGz(archive: Uint8Array): TarEntry[] {
  const tar = gunzipSync(archive);
  const entries: TarEntry[] = [];
  const seen = new Set<string>();
  let pendingName: string | undefined;
  let offset = 0;

  for (;;) {
    if (tar.length - offset < BLOCK) {
      throw new Error("tar: archive truncated before the end blocks");
    }
    const header = tar.subarray(offset, offset + BLOCK);
    if (isZero(header)) {
      const second = tar.subarray(offset + BLOCK, offset + 2 * BLOCK);
      if (second.length < BLOCK) {
        throw new Error("tar: archive truncated inside the end blocks");
      }
      if (!isZero(second)) {
        throw new Error("tar: a lone zero block is not an end marker");
      }
      if (!isZero(tar.subarray(offset + 2 * BLOCK))) {
        throw new Error("tar: non-zero bytes after the end blocks");
      }
      if (pendingName !== undefined) {
        throw new Error("tar: long name is not followed by a regular file");
      }
      return entries;
    }

    const expected = parseOctal(header.subarray(CHECKSUM_OFFSET, CHECKSUM_END), "checksum");
    if (expected !== headerChecksum(header)) {
      throw new Error("tar: header checksum mismatch");
    }
    if (header[SIZE_OFFSET] & 0x80) {
      throw new Error("tar: base-256 sizes are not supported");
    }
    const size = parseOctal(header.subarray(SIZE_OFFSET, SIZE_OFFSET + SIZE_LENGTH), "size");
    const dataStart = offset + BLOCK;
    const dataEnd = dataStart + size;
    if (dataEnd > tar.length) {
      throw new Error("tar: archive truncated inside a file");
    }
    const data = tar.subarray(dataStart, dataEnd);
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK;

    const typeflag = String.fromCharCode(header[TYPEFLAG_OFFSET]);
    const headerNameBytes = untilNul(header.subarray(0, NAME_END));

    if (typeflag === "L" && decodeName(headerNameBytes) === LONG_NAME_ENTRY) {
      if (pendingName !== undefined) {
        throw new Error("tar: long name is not followed by a regular file");
      }
      pendingName = decodeName(untilNul(data));
      continue;
    }
    if (typeflag !== "0" && typeflag !== "\0") {
      throw new Error(`tar: unsupported typeflag ${JSON.stringify(typeflag)}`);
    }

    const path = pendingName ?? decodeName(headerNameBytes);
    pendingName = undefined;
    validatePath(path);
    if (seen.has(path)) {
      throw new Error(`tar: duplicate path ${JSON.stringify(path)}`);
    }
    seen.add(path);
    entries.push({ path, data: new Uint8Array(data) });
  }
}
