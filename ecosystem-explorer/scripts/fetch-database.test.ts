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
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { dataContentId } from "./data-content-id.ts";
import { releaseAssetUrl, type EcosystemPin } from "./data-manifest.ts";
import {
  fetchDatabase,
  resolveCliOptions,
  type FetchOptions,
  type HttpGet,
  type HttpResponse,
} from "./fetch-database.ts";
import { tarGz } from "./tar-fixtures.ts";

type Files = Record<string, string>;
type Snapshot = string | Files | undefined;
type Reply = number | "hang";

interface Release {
  pin: EcosystemPin;
  archive: Uint8Array;
  files: Files;
}

const PYTHON_FILES: Files = {
  "index.json": '{"python":true}\n',
  "libraries/flask.json": '{"name":"flask"}\n',
};
const PYTHON_V2_FILES: Files = { "index.json": '{"python":2}\n' };
const JAVASCRIPT_FILES: Files = { "index.json": '{"javascript":true}\n' };
const OLD_TREE: Files = { "index.json": '{"old":true}\n', "stale.json": "{}\n" };
const WRONG_DIGEST = "0".repeat(64);
const CAN_LOCK_DIRECTORIES = process.platform !== "win32" && process.getuid?.() !== 0;

let tmp: string;
let dataDir: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "fetch-database-"));
  dataDir = join(tmp, "public", "data");
  mkdirSync(dataDir, { recursive: true });
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function writeTree(dir: string, files: Files): void {
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
}

function pinFor(
  ecosystem: string,
  archive: Uint8Array,
  contentDigest: string,
  version = "test"
): EcosystemPin {
  return {
    ecosystem,
    releaseTag: `data-${ecosystem}-${version}`,
    asset: `${ecosystem}.tar.gz`,
    contentDigest,
    archiveSha256: sha256(archive),
  };
}

function release(ecosystem: string, files: Files, version = "test"): Release {
  const source = join(tmp, "sources", ecosystem, version);
  writeTree(source, files);
  const archive = tarGz(Object.entries(files).map(([name, body]) => ({ name, body })));
  return { pin: pinFor(ecosystem, archive, dataContentId(source), version), archive, files };
}

function block(pin: EcosystemPin) {
  return {
    release_tag: pin.releaseTag,
    asset: pin.asset,
    content_digest: pin.contentDigest,
    archive_sha256: pin.archiveSha256,
    registry_commit: "deadbeef",
  };
}

function manifest(pins: EcosystemPin[], extra: Record<string, unknown> = {}): string {
  const ecosystems = Object.fromEntries(pins.map((pin) => [pin.ecosystem, block(pin)]));
  return JSON.stringify({ schema_version: 1, ecosystems: { ...ecosystems, ...extra } });
}

function respond(status: number, body: Uint8Array): HttpResponse {
  return { status, arrayBuffer: async () => body.slice().buffer };
}

function server(releases: Release[], replies: Record<string, Reply[]> = {}) {
  const calls: string[] = [];
  const get: HttpGet = async (url, init) => {
    calls.push(url);
    const found = releases.find((candidate) => releaseAssetUrl(candidate.pin) === url);
    if (!found) {
      return respond(404, new Uint8Array());
    }
    const attempt = calls.filter((call) => call === url).length - 1;
    const reply = replies[found.pin.ecosystem]?.[attempt] ?? 200;
    if (reply === "hang") {
      return new Promise<HttpResponse>((_, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    }
    return respond(reply, found.archive);
  };
  return { get, calls };
}

function run(text: string, get: HttpGet, options: Partial<FetchOptions> = {}) {
  return fetchDatabase(text, {
    dataDir,
    stagingRoot: tmp,
    force: false,
    get,
    retryDelaysMs: [0, 0],
    ...options,
  });
}

function target(ecosystem: string): string {
  return join(dataDir, ecosystem);
}

function installedRecord(ecosystem: string): string {
  return join(tmp, ".data-installed", ecosystem);
}

function snapshot(path: string): Snapshot {
  const stats = lstatSync(path, { throwIfNoEntry: false });
  if (!stats) {
    return undefined;
  }
  if (!stats.isDirectory()) {
    return readFileSync(path, "utf8");
  }
  const files = readdirSync(path, { recursive: true, encoding: "utf8" })
    .filter((name) => statSync(join(path, name)).isFile())
    .sort();
  return Object.fromEntries(
    files.map((name) => [name.split(sep).join("/"), readFileSync(join(path, name), "utf8")])
  );
}

function fetchEntries(): string[] {
  return readdirSync(tmp)
    .filter((name) => name.startsWith(".fetch-"))
    .sort();
}

function observe(ecosystem: string) {
  const before = snapshot(target(ecosystem));
  const leftovers = fetchEntries();
  return () => {
    expect(snapshot(target(ecosystem))).toEqual(before);
    expect(fetchEntries()).toEqual(leftovers);
  };
}

describe("fetchDatabase", () => {
  it("fetches an absent ecosystem and leaves no .fetch- directory", async () => {
    const python = release("python", PYTHON_FILES);
    const { get } = server([python]);

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toEqual([
      { ecosystem: "python", status: "fetched", detail: expect.any(String) },
    ]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it("requests only the literal releases URL", async () => {
    const python = release("python", PYTHON_FILES);
    const { get, calls } = server([python], { python: [503] });

    await run(manifest([python.pin]), get);

    const literal =
      "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/releases/download/data-python-test/python.tar.gz";
    expect(calls).toEqual([literal, literal]);
    expect(calls.every((url) => url === releaseAssetUrl(python.pin))).toBe(true);
  });

  it("skips a tree that already matches without downloading", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), PYTHON_FILES);
    const { get, calls } = server([python]);

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "up-to-date" }]);
    expect(calls).toEqual([]);
  });

  it("downloads a tree that already matches with --force", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), PYTHON_FILES);
    const { get, calls } = server([python]);

    const outcomes = await run(manifest([python.pin]), get, { force: true });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(calls).toEqual([releaseAssetUrl(python.pin)]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it("leaves the tree in place when a download fails under --force", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), PYTHON_FILES);
    const unchanged = observe("python");
    const { get } = server([]);

    const outcomes = await run(manifest([python.pin]), get, { force: true });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "failed" }]);
    unchanged();
  });

  it("keeps a different tree without --force", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), OLD_TREE);
    const found = dataContentId(target("python"));
    const unchanged = observe("python");
    const { get, calls } = server([python]);

    const [outcome] = await run(manifest([python.pin]), get);

    expect(outcome.status).toBe("kept");
    expect(outcome.detail).toContain(python.pin.contentDigest);
    expect(outcome.detail).toContain(found);
    expect(calls).toEqual([]);
    unchanged();
  });

  it("replaces a different tree with --force, removing files the archive omits", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), OLD_TREE);
    const { get } = server([python]);

    const outcomes = await run(manifest([python.pin]), get, { force: true });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it("fails on a regular file at the target path", async () => {
    const python = release("python", PYTHON_FILES);
    writeFileSync(target("python"), "not a directory\n");
    const unchanged = observe("python");
    const { get, calls } = server([python]);

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "failed" }]);
    expect(calls).toEqual([]);
    unchanged();
  });

  it("replaces a regular file at the target path with --force", async () => {
    const python = release("python", PYTHON_FILES);
    writeFileSync(target("python"), "not a directory\n");
    const { get } = server([python]);

    const outcomes = await run(manifest([python.pin]), get, { force: true });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it("replaces a tree it installed for an earlier pin without --force", async () => {
    const v1 = release("python", PYTHON_FILES, "v1");
    const v2 = release("python", PYTHON_V2_FILES, "v2");
    const { get } = server([v1, v2]);
    await run(manifest([v1.pin]), get);

    const outcomes = await run(manifest([v2.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_V2_FILES);
    expect(snapshot(installedRecord("python"))).toBe(`${v2.pin.contentDigest}\n`);
    expect(fetchEntries()).toEqual([]);
  });

  it("records an up-to-date tree and later replaces it without --force", async () => {
    const v1 = release("python", PYTHON_FILES, "v1");
    const v2 = release("python", PYTHON_V2_FILES, "v2");
    writeTree(target("python"), PYTHON_FILES);
    const { get, calls } = server([v1, v2]);

    const first = await run(manifest([v1.pin]), get);

    expect(first).toMatchObject([{ ecosystem: "python", status: "up-to-date" }]);
    expect(calls).toEqual([]);
    expect(snapshot(installedRecord("python"))).toBe(`${v1.pin.contentDigest}\n`);

    const second = await run(manifest([v2.pin]), get);

    expect(second).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_V2_FILES);
  });

  it("keeps a tree changed after the script installed it", async () => {
    const v1 = release("python", PYTHON_FILES, "v1");
    const v2 = release("python", PYTHON_V2_FILES, "v2");
    const { get, calls } = server([v1, v2]);
    await run(manifest([v1.pin]), get);
    writeFileSync(join(target("python"), "index.json"), '{"local":true}\n');
    const found = dataContentId(target("python"));
    const unchanged = observe("python");

    const [outcome] = await run(manifest([v2.pin]), get);

    expect(outcome.status).toBe("kept");
    expect(outcome.detail).toContain(found);
    expect(outcome.detail).toContain(v2.pin.contentDigest);
    expect(calls).toEqual([releaseAssetUrl(v1.pin)]);
    unchanged();
  });

  it("refuses a tree that appears while the archive downloads", async () => {
    const python = release("python", PYTHON_FILES);
    const { get } = server([python]);
    const racing: HttpGet = async (url, init) => {
      writeTree(target("python"), OLD_TREE);
      return get(url, init);
    };

    const [outcome] = await run(manifest([python.pin]), racing);

    expect(outcome.status).toBe("failed");
    expect(outcome.detail).toContain("changed while the archive was downloading");
    expect(snapshot(target("python"))).toEqual(OLD_TREE);
    expect(fetchEntries()).toEqual([]);
  });

  it("refuses a tree it installed that changes while the archive downloads", async () => {
    const v1 = release("python", PYTHON_FILES, "v1");
    const v2 = release("python", PYTHON_V2_FILES, "v2");
    const { get } = server([v1, v2]);
    await run(manifest([v1.pin]), get);
    const local = { ...PYTHON_FILES, "index.json": '{"local":true}\n' };
    const racing: HttpGet = async (url, init) => {
      writeTree(target("python"), local);
      return get(url, init);
    };

    const [outcome] = await run(manifest([v2.pin]), racing);

    expect(outcome.status).toBe("failed");
    expect(outcome.detail).toContain("changed while the archive was downloading");
    expect(snapshot(target("python"))).toEqual(local);
    expect(fetchEntries()).toEqual([]);
  });

  it("replaces a tree that changes while the archive downloads under --force", async () => {
    const python = release("python", PYTHON_FILES);
    const { get } = server([python]);
    const racing: HttpGet = async (url, init) => {
      writeTree(target("python"), OLD_TREE);
      return get(url, init);
    };

    const outcomes = await run(manifest([python.pin]), racing, { force: true });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it.each([
    ["has trailing text", (found: string) => `${found} and more\n`],
    ["is upper case", (found: string) => `${found.toUpperCase()}\n`],
  ])("treats a record that %s as no record", async (_, malformed) => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), OLD_TREE);
    writeTree(join(tmp, ".data-installed"), { python: malformed(dataContentId(target("python"))) });
    const unchanged = observe("python");
    const { get, calls } = server([python]);

    const [outcome] = await run(manifest([python.pin]), get);

    expect(outcome.status).toBe("kept");
    expect(calls).toEqual([]);
    unchanged();
  });

  it("treats an unreadable record as no record", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), OLD_TREE);
    mkdirSync(installedRecord("python"), { recursive: true });
    const unchanged = observe("python");
    const { get, calls } = server([python]);

    const [outcome] = await run(manifest([python.pin]), get);

    expect(outcome.status).toBe("kept");
    expect(calls).toEqual([]);
    unchanged();
  });

  it("still fetches when it cannot write the record, and says so", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(installedRecord("python"), { blocker: "\n" });
    const { get } = server([python]);

    const [outcome] = await run(manifest([python.pin]), get);

    expect(outcome.status).toBe("fetched");
    expect(outcome.detail).toContain("install record not written");
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it.skipIf(!CAN_LOCK_DIRECTORIES)(
    "still records a fetched tree when it cannot remove the old one, and says so",
    async () => {
      const python = release("python", PYTHON_FILES);
      writeTree(target("python"), { ...OLD_TREE, "locked/file.json": "{}\n" });
      chmodSync(join(target("python"), "locked"), 0o555);
      const { get } = server([python]);

      try {
        const [outcome] = await run(manifest([python.pin]), get, { force: true });

        expect(outcome.status).toBe("fetched");
        expect(outcome.detail).toContain("old tree not removed");
        expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
        expect(snapshot(installedRecord("python"))).toBe(`${python.pin.contentDigest}\n`);
        expect(fetchEntries()).toHaveLength(1);
      } finally {
        for (const name of fetchEntries()) {
          const locked = join(tmp, name, "tree", "locked");
          if (existsSync(locked)) {
            chmodSync(locked, 0o755);
          }
        }
      }
    }
  );

  it("--force replaces a tree dataContentId cannot digest", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), { "bad\nname.json": "{}\n" });
    const unchanged = observe("python");
    const { get } = server([python]);

    const [refused] = await run(manifest([python.pin]), get);

    expect(refused.status).toBe("failed");
    expect(refused.detail).toContain("cannot round-trip through sha256sum");
    unchanged();

    const forced = await run(manifest([python.pin]), get, { force: true });

    expect(forced).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([]);
  });

  it("creates public/data when it does not exist", async () => {
    rmSync(join(tmp, "public"), { recursive: true });
    const python = release("python", PYTHON_FILES);
    const { get } = server([python]);

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
  });

  it("creates the staging root when the data dir's parents do not exist", async () => {
    const root = join(tmp, "new-root");
    const python = release("python", PYTHON_FILES);
    const { get } = server([python]);

    const outcomes = await run(manifest([python.pin]), get, {
      dataDir: join(root, "public", "data"),
      stagingRoot: root,
    });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(join(root, "public", "data", "python"))).toEqual(PYTHON_FILES);
  });

  it("fails a 404 after one request", async () => {
    const python = release("python", PYTHON_FILES);
    const unchanged = observe("python");
    const { get, calls } = server([python], { python: [404] });

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "failed" }]);
    expect(calls).toHaveLength(1);
    unchanged();
  });

  it.each([503, 429])("retries a %i and then succeeds", async (status) => {
    const python = release("python", PYTHON_FILES);
    const { get, calls } = server([python], { python: [status] });

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(calls).toHaveLength(2);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
  });

  it("fails after three 503s", async () => {
    const python = release("python", PYTHON_FILES);
    const unchanged = observe("python");
    const { get, calls } = server([python], { python: [503, 503, 503] });

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "failed" }]);
    expect(calls).toHaveLength(3);
    unchanged();
  });

  it("retries a request that never answers", async () => {
    const python = release("python", PYTHON_FILES);
    const unchanged = observe("python");
    const { get, calls } = server([python], { python: ["hang", "hang", "hang"] });

    const outcomes = await run(manifest([python.pin]), get, { timeoutMs: 10 });

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "failed" }]);
    expect(calls).toHaveLength(3);
    unchanged();
  });

  it("fails an archive_sha256 mismatch after one request", async () => {
    const python = release("python", PYTHON_FILES);
    const unchanged = observe("python");
    const { get, calls } = server([python]);

    const [outcome] = await run(manifest([{ ...python.pin, archiveSha256: WRONG_DIGEST }]), get);

    expect(outcome.status).toBe("failed");
    expect(outcome.detail).toContain("archive_sha256");
    expect(calls).toHaveLength(1);
    unchanged();
  });

  it("fails a content_digest mismatch and leaves the target untouched", async () => {
    const python = release("python", PYTHON_FILES);
    const unchanged = observe("python");
    const { get } = server([python]);

    const [outcome] = await run(manifest([{ ...python.pin, contentDigest: WRONG_DIGEST }]), get);

    expect(outcome.status).toBe("failed");
    expect(outcome.detail).toContain("content_digest");
    unchanged();
  });

  it("fails a content_digest mismatch under --force and leaves the existing tree byte-identical", async () => {
    const python = release("python", PYTHON_FILES);
    writeTree(target("python"), OLD_TREE);
    const unchanged = observe("python");
    const { get } = server([python]);

    const [outcome] = await run(manifest([{ ...python.pin, contentDigest: WRONG_DIGEST }]), get, {
      force: true,
    });

    expect(outcome.status).toBe("failed");
    unchanged();
  });

  it.each([[["a", "a/b"]], [["a/b", "a"]]])(
    "fails an archive whose paths %j collide in the tree",
    async (names) => {
      const archive = tarGz(names.map((name) => ({ name, body: "x" })));
      const colliding: Release = {
        pin: pinFor("python", archive, WRONG_DIGEST),
        archive,
        files: {},
      };
      writeTree(target("python"), OLD_TREE);
      const unchanged = observe("python");
      const { get } = server([colliding]);

      const [outcome] = await run(manifest([colliding.pin]), get, { force: true });

      expect(outcome.status).toBe("failed");
      expect(outcome.detail).toContain("EEXIST");
      expect(outcome.detail).not.toContain("content_digest");
      unchanged();
    }
  );

  it("rejects when the manifest's schema_version is unknown", async () => {
    const python = release("python", PYTHON_FILES);
    const unchanged = observe("python");
    const { get, calls } = server([python]);
    const text = JSON.stringify({ schema_version: 2, ecosystems: { python: block(python.pin) } });

    await expect(run(text, get)).rejects.toThrow(/schema_version/);

    expect(calls).toEqual([]);
    unchanged();
  });

  it("fails one ecosystem and still fetches the other", async () => {
    const python = release("python", PYTHON_FILES);
    const javascript = release("javascript", JAVASCRIPT_FILES);
    const unchanged = observe("javascript");
    const { get } = server([python, javascript], { javascript: [404] });

    const outcomes = await run(manifest([python.pin, javascript.pin]), get);

    expect(outcomes).toHaveLength(2);
    expect(outcomes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ecosystem: "javascript", status: "failed" }),
        expect.objectContaining({ ecosystem: "python", status: "fetched" }),
      ])
    );
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    unchanged();
  });

  it("reports an --ecosystem that is not in the manifest", async () => {
    const python = release("python", PYTHON_FILES);
    const javascript = release("javascript", JAVASCRIPT_FILES);
    const unchanged = observe("ruby");
    const { get, calls } = server([python, javascript]);

    const outcomes = await run(manifest([python.pin, javascript.pin]), get, {
      only: ["python", "ruby"],
    });

    expect(outcomes).toHaveLength(2);
    expect(outcomes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ecosystem: "ruby", status: "failed" }),
        expect.objectContaining({ ecosystem: "python", status: "fetched" }),
      ])
    );
    expect(calls).toEqual([releaseAssetUrl(python.pin)]);
    expect(existsSync(target("javascript"))).toBe(false);
    unchanged();
  });

  it("reports an invalid block as a failure for that ecosystem only", async () => {
    const python = release("python", PYTHON_FILES);
    const javascript = release("javascript", JAVASCRIPT_FILES);
    const unchanged = observe("javascript");
    const { get } = server([python, javascript]);
    const text = manifest([python.pin], {
      javascript: { ...block(javascript.pin), asset: "other.tar.gz" },
    });

    const outcomes = await run(text, get, { only: ["javascript", "python"] });

    expect(outcomes).toHaveLength(2);
    expect(outcomes).toEqual(
      expect.arrayContaining([
        { ecosystem: "javascript", status: "failed", detail: expect.stringContaining("asset") },
        expect.objectContaining({ ecosystem: "python", status: "fetched" }),
      ])
    );
    unchanged();
  });

  it("ignores .fetch- leftovers from an earlier run", async () => {
    writeTree(join(tmp, ".fetch-python-stale", "tree"), { x: "left over\n" });
    const python = release("python", PYTHON_FILES);
    const { get } = server([python]);

    const outcomes = await run(manifest([python.pin]), get);

    expect(outcomes).toMatchObject([{ ecosystem: "python", status: "fetched" }]);
    expect(snapshot(target("python"))).toEqual(PYTHON_FILES);
    expect(fetchEntries()).toEqual([".fetch-python-stale"]);
    expect(snapshot(join(tmp, ".fetch-python-stale"))).toEqual({ "tree/x": "left over\n" });
  });
});

describe("resolveCliOptions", () => {
  const explorerRoot = join(sep, "repo", "ecosystem-explorer");
  const cwd = join(sep, "work");

  it("defaults to the explorer's manifest and data directory whatever the cwd", () => {
    expect(resolveCliOptions([], explorerRoot, cwd)).toEqual({
      manifestPath: join(explorerRoot, "public", "data-manifest.json"),
      dataDir: join(explorerRoot, "public", "data"),
      stagingRoot: explorerRoot,
      force: false,
      only: [],
    });
  });

  it("resolves relative paths against the cwd and stages two levels above the data dir", () => {
    const options = resolveCliOptions(
      ["--data-dir", "rel/public/data", "--manifest", "m.json"],
      explorerRoot,
      cwd
    );

    expect(options.dataDir).toBe(join(cwd, "rel", "public", "data"));
    expect(options.manifestPath).toBe(join(cwd, "m.json"));
    expect(options.stagingRoot).toBe(join(cwd, "rel"));
  });

  it("collects repeated --ecosystem flags and --force", () => {
    const options = resolveCliOptions(
      ["--ecosystem", "python", "--force", "--ecosystem", "javascript"],
      explorerRoot,
      cwd
    );

    expect(options.only).toEqual(["python", "javascript"]);
    expect(options.force).toBe(true);
  });

  it("throws a usage error on an unknown flag", () => {
    expect(() => resolveCliOptions(["--nope"], explorerRoot, cwd)).toThrow(/usage/);
  });

  it.each([["/tmp/explorer-db"], ["rel/data"], ["rel/public/other"], ["rel/public/data/python"]])(
    "rejects a --data-dir that does not end in public/data: %s",
    (dataDir) => {
      expect(() => resolveCliOptions(["--data-dir", dataDir], explorerRoot, cwd)).toThrow(
        /--data-dir must end in public\/data/
      );
    }
  );
});
