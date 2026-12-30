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
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vite-plus/test";
import { tarGz } from "./tar-fixtures.ts";
import { readTarGz } from "./tar-reader.ts";

const PACKED_BY_ARCHIVE_WRITER =
  "H4sIAAAAAAAC/+3WwQqDIBzHcc97Cml305KEnfYAvURbMtqWDi0YjL37imAQI3ayoH6fi+JVvn9lMYuPuTWXvDI3EgYfTK08EeK7H86VkorQnMyg9U3hKCUbdbb1wxptGh8XC2FXbw2B1d5/H3Um5WT/XGTj/lOusoRQjv6De0X3bvhHh8a1+r1DD1tTmVI/A0/gv/3z9Of97xb0P0f/iH7TfHuKnS7KWrO6XKx/Oe5f8KT//6P/8PbUYQAAAAAAAAAAAAAAAACsyAfBX/jEACgAAA==";

const LONG_PATH = "components/" + "a".repeat(120) + ".json";

function decode(data: Uint8Array): string {
  return new TextDecoder().decode(data);
}

describe("readTarGz", () => {
  it("reads what archive_writer.pack() writes, long names included", () => {
    const entries = readTarGz(Buffer.from(PACKED_BY_ARCHIVE_WRITER, "base64"));
    expect(entries.map((entry) => [entry.path, decode(entry.data)])).toEqual([
      [LONG_PATH, '{"long":true}\n'],
      ["index.json", "{}\n"],
      ["sub/readme.md", "# r\n"],
    ]);
  });

  it("reads a tarGz fixture padded to 10240 bytes", () => {
    const archive = tarGz(
      [
        { name: "index.json", body: "{}\n" },
        { name: LONG_PATH, body: "x" },
      ],
      { padTo: 10240 }
    );
    expect(gunzipSync(archive).length % 10240).toBe(0);
    const entries = readTarGz(archive);
    expect(entries.map((entry) => entry.path)).toEqual(["index.json", LONG_PATH]);
    expect(decode(entries[1].data)).toBe("x");
  });

  it("reads a long path with a multibyte character across byte 100", () => {
    const name = "c/" + "a".repeat(97) + "é.json";
    const entries = readTarGz(tarGz([{ name, body: "x" }]));
    expect(entries.map((entry) => entry.path)).toEqual([name]);
  });

  it.each(["5", "2", "1", "x", "g", "K"])("rejects typeflag %s", (typeflag) => {
    expect(() => readTarGz(tarGz([{ name: "a", typeflag }]))).toThrow(/typeflag/);
  });

  it.each(["/abs.json", "a/../b.json", "../x.json", "a//b.json", "./a.json", "a\\b.json"])(
    "rejects the path %j",
    (name) => {
      expect(() => readTarGz(tarGz([{ name, body: "x" }]))).toThrow(/path/);
    }
  );

  it("rejects a duplicate path", () => {
    expect(() => readTarGz(tarGz([{ name: "a.json" }, { name: "a.json" }]))).toThrow(
      /duplicate path/
    );
  });

  it("rejects a header with a wrong checksum", () => {
    expect(() => readTarGz(tarGz([{ name: "a.json", body: "x", checksum: 1 }]))).toThrow(
      /checksum/
    );
  });

  it("rejects an archive cut inside a file", () => {
    const tar = gunzipSync(tarGz([{ name: "a.json", body: "x".repeat(600) }]));
    const cut = new Uint8Array(gzipSync(tar.subarray(0, 512 + 100)));
    expect(() => readTarGz(cut)).toThrow(/truncated/);
  });

  it("rejects an archive without end blocks", () => {
    const tar = gunzipSync(tarGz([{ name: "a.json", body: "x" }]));
    const cut = new Uint8Array(gzipSync(tar.subarray(0, 1024)));
    expect(() => readTarGz(cut)).toThrow(/truncated/);
  });

  it("rejects non-zero bytes after the end blocks", () => {
    const archive = tarGz([{ name: "a.json" }], { trailing: new Uint8Array([0, 0, 1]) });
    expect(() => readTarGz(archive)).toThrow(/non-zero/);
  });

  it("rejects a long name not followed by a regular file", () => {
    const entries = [{ name: "././@LongLink", typeflag: "L", body: "a.json\0" }];
    expect(() => readTarGz(tarGz(entries))).toThrow(/long name/);
    expect(() => readTarGz(tarGz([...entries, { name: "d", typeflag: "5" }]))).toThrow(/typeflag/);
  });

  it("rejects input that is not gzip", () => {
    expect(() => readTarGz(new Uint8Array([1, 2, 3, 4]))).toThrow();
  });
});
