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
import { gzipSync } from "node:zlib";

export interface FixtureEntry {
  name: string;
  body?: string;
  typeflag?: string;
  checksum?: number;
}

const BLOCK = 512;
const RECORD_LIKE_MODE = "0000644";

const encoder = new TextEncoder();

function octal(value: number, width: number): string {
  return value.toString(8).padStart(width - 1, "0");
}

function header(name: Uint8Array, size: number, typeflag: string, checksum?: number): Uint8Array {
  const block = new Uint8Array(BLOCK);
  block.set(name.subarray(0, 100), 0);
  block.set(encoder.encode(RECORD_LIKE_MODE), 100);
  block.set(encoder.encode(octal(0, 8)), 108);
  block.set(encoder.encode(octal(0, 8)), 116);
  block.set(encoder.encode(octal(size, 12)), 124);
  block.set(encoder.encode(octal(0, 12)), 136);
  block.fill(0x20, 148, 156);
  block[156] = typeflag.charCodeAt(0);
  block.set(encoder.encode("ustar  "), 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.set(encoder.encode(octal(checksum ?? sum, 7)), 148);
  block[155] = 0x20;
  return block;
}

function padded(body: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(body.length / BLOCK) * BLOCK);
  out.set(body);
  return out;
}

function member(
  name: Uint8Array,
  body: Uint8Array,
  typeflag: string,
  checksum?: number
): Uint8Array[] {
  return [header(name, body.length, typeflag, checksum), padded(body)];
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function tarGz(
  entries: FixtureEntry[],
  options: { trailing?: Uint8Array; padTo?: number } = {}
): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const body = encoder.encode(entry.body ?? "");
    if (name.length > 100) {
      const longName = concat([name, new Uint8Array(1)]);
      parts.push(...member(encoder.encode("././@LongLink"), longName, "L"));
    }
    parts.push(...member(name, body, entry.typeflag ?? "0", entry.checksum));
  }
  parts.push(new Uint8Array(2 * BLOCK));
  if (options.trailing) {
    parts.push(options.trailing);
  }
  let tar = concat(parts);
  if (options.padTo) {
    const padding = (options.padTo - (tar.length % options.padTo)) % options.padTo;
    tar = concat([tar, new Uint8Array(padding)]);
  }
  return new Uint8Array(gzipSync(tar, { level: 9 }));
}
