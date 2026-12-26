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
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { dataContentId } from "./data-content-id.ts";
import { parseManifest, releaseAssetUrl, type EcosystemPin } from "./data-manifest.ts";
import { readTarGz, type TarEntry } from "./tar-reader.ts";

export interface HttpResponse {
  status: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type HttpGet = (url: string, init: { signal: AbortSignal }) => Promise<HttpResponse>;

export interface FetchOptions {
  dataDir: string;
  stagingRoot: string;
  force: boolean;
  only?: string[];
  get?: HttpGet;
  retryDelaysMs?: number[];
  timeoutMs?: number;
}

export interface Outcome {
  ecosystem: string;
  status: "fetched" | "up-to-date" | "kept" | "failed";
  detail: string;
}

export interface CliOptions {
  manifestPath: string;
  dataDir: string;
  stagingRoot: string;
  force: boolean;
  only: string[];
}

interface Download {
  get: HttpGet;
  retryDelaysMs: number[];
  timeoutMs: number;
}

const USAGE =
  "usage: bun scripts/fetch-database.ts [--manifest <path>] [--data-dir <dir>/public/data] [--ecosystem <name>]... [--force]";

const INSTALLED_DIR = ".data-installed";
const DIGEST = /^[0-9a-f]{64}$/;
const INSTALLED_RECORD = /^([0-9a-f]{64})\n$/;

const fetchGet: HttpGet = (url, init) => fetch(url, init);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransient(status: number): boolean {
  return status === 429 || status >= 500;
}

function exists(target: string): boolean {
  return lstatSync(target, { throwIfNoEntry: false }) !== undefined;
}

function existingDigest(target: string): string | undefined {
  const stats = lstatSync(target, { throwIfNoEntry: false });
  if (!stats) {
    return undefined;
  }
  if (!stats.isDirectory()) {
    return "a non-directory";
  }
  try {
    return dataContentId(target);
  } catch (error) {
    return `a tree that cannot be digested (${errorMessage(error)})`;
  }
}

function installedDigest(stagingRoot: string, ecosystem: string): string | undefined {
  try {
    const record = readFileSync(path.join(stagingRoot, INSTALLED_DIR, ecosystem), "utf8");
    return INSTALLED_RECORD.exec(record)?.[1];
  } catch {
    return undefined;
  }
}

function recordInstalled(
  status: "fetched" | "up-to-date",
  pin: EcosystemPin,
  stagingRoot: string
): Outcome {
  const directory = path.join(stagingRoot, INSTALLED_DIR);
  const temporary = path.join(directory, `.${pin.ecosystem}`);
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(temporary, `${pin.contentDigest}\n`);
    renameSync(temporary, path.join(directory, pin.ecosystem));
  } catch (error) {
    return {
      ecosystem: pin.ecosystem,
      status,
      detail: `${pin.releaseTag}; install record not written: ${errorMessage(error)}`,
    };
  }
  return { ecosystem: pin.ecosystem, status, detail: pin.releaseTag };
}

async function download(url: string, { get, retryDelaysMs, timeoutMs }: Download) {
  const problems: string[] = [];
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    if (attempt > 0) {
      await sleep(retryDelaysMs[attempt - 1]);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await get(url, { signal: controller.signal });
      if (response.status === 200) {
        return new Uint8Array(await response.arrayBuffer());
      }
      problems.push(`HTTP ${response.status}`);
      if (!isTransient(response.status)) {
        break;
      }
    } catch (error) {
      problems.push(
        controller.signal.aborted ? `timed out after ${timeoutMs} ms` : errorMessage(error)
      );
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`download of ${url} failed: ${problems.join(", ")}`);
}

function writeTree(tree: string, entries: TarEntry[]): void {
  mkdirSync(tree);
  for (const entry of entries) {
    const file = path.join(tree, entry.path);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, entry.data, { flag: "wx" });
  }
}

function swapIntoPlace(
  tree: string,
  target: string,
  stagingRoot: string,
  ecosystem: string
): string | undefined {
  if (!exists(target)) {
    renameSync(tree, target);
    return undefined;
  }
  const aside = mkdtempSync(path.join(stagingRoot, `.fetch-${ecosystem}-old-`));
  const old = path.join(aside, "tree");
  try {
    renameSync(target, old);
    try {
      renameSync(tree, target);
    } catch (error) {
      renameSync(old, target);
      throw error;
    }
  } catch (error) {
    if (exists(target)) {
      rmSync(aside, { recursive: true, force: true });
    }
    throw error;
  }
  try {
    rmSync(aside, { recursive: true, force: true });
    return undefined;
  } catch (error) {
    return `old tree not removed from ${aside}: ${errorMessage(error)}`;
  }
}

async function fetchEcosystem(
  pin: EcosystemPin,
  options: FetchOptions,
  settings: Download
): Promise<Outcome> {
  const { ecosystem } = pin;
  const target = path.join(options.dataDir, ecosystem);
  const found = existingDigest(target);
  if (!options.force && found === pin.contentDigest) {
    return recordInstalled("up-to-date", pin, options.stagingRoot);
  }
  if (
    found !== undefined &&
    !options.force &&
    found !== installedDigest(options.stagingRoot, ecosystem)
  ) {
    return {
      ecosystem,
      status: DIGEST.test(found) ? "kept" : "failed",
      detail: `${target} differs from the pin: found ${found}, pinned content_digest ${pin.contentDigest}; run "bun run fetch-database --ecosystem ${ecosystem} --force" to replace it`,
    };
  }

  const archive = await download(releaseAssetUrl(pin), settings);
  const archiveSha256 = sha256(archive);
  if (archiveSha256 !== pin.archiveSha256) {
    throw new Error(
      `archive_sha256 mismatch: pinned ${pin.archiveSha256}, downloaded ${archiveSha256}`
    );
  }
  const entries = readTarGz(archive);

  mkdirSync(options.stagingRoot, { recursive: true });
  const staging = mkdtempSync(path.join(options.stagingRoot, `.fetch-${ecosystem}-`));
  let leftover: string | undefined;
  try {
    const tree = path.join(staging, "tree");
    writeTree(tree, entries);
    const contentDigest = dataContentId(tree);
    if (contentDigest !== pin.contentDigest) {
      throw new Error(
        `content_digest mismatch: pinned ${pin.contentDigest}, unpacked ${contentDigest}`
      );
    }
    if (!options.force && existingDigest(target) !== found) {
      throw new Error(
        `${target} changed while the archive was downloading; rerun to check it again`
      );
    }
    mkdirSync(options.dataDir, { recursive: true });
    leftover = swapIntoPlace(tree, target, options.stagingRoot, ecosystem);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  const outcome = recordInstalled("fetched", pin, options.stagingRoot);
  return leftover === undefined
    ? outcome
    : { ...outcome, detail: `${outcome.detail}; ${leftover}` };
}

export async function fetchDatabase(
  manifestText: string,
  options: FetchOptions
): Promise<Outcome[]> {
  const { pins, invalid } = parseManifest(manifestText);
  const only = options.only?.length ? new Set(options.only) : undefined;
  const selected = (ecosystem: string) => only === undefined || only.has(ecosystem);
  const settings: Download = {
    get: options.get ?? fetchGet,
    retryDelaysMs: options.retryDelaysMs ?? [1000, 4000],
    timeoutMs: options.timeoutMs ?? 30_000,
  };

  const outcomes: Outcome[] = [];
  const known = new Set([...pins, ...invalid].map((entry) => entry.ecosystem));
  for (const ecosystem of only ?? []) {
    if (!known.has(ecosystem)) {
      outcomes.push({ ecosystem, status: "failed", detail: "not in the manifest" });
    }
  }
  for (const { ecosystem, reason } of invalid.filter((entry) => selected(entry.ecosystem))) {
    outcomes.push({ ecosystem, status: "failed", detail: `invalid manifest block: ${reason}` });
  }
  for (const pin of pins.filter((entry) => selected(entry.ecosystem))) {
    try {
      outcomes.push(await fetchEcosystem(pin, options, settings));
    } catch (error) {
      outcomes.push({ ecosystem: pin.ecosystem, status: "failed", detail: errorMessage(error) });
    }
  }
  return outcomes;
}

function parseFlags(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      options: {
        manifest: { type: "string" },
        "data-dir": { type: "string" },
        ecosystem: { type: "string", multiple: true },
        force: { type: "boolean" },
      },
      strict: true,
      allowPositionals: false,
    }).values;
  } catch (error) {
    throw new Error(`${errorMessage(error)}\n${USAGE}`, { cause: error });
  }
}

export function resolveCliOptions(argv: string[], explorerRoot: string, cwd: string): CliOptions {
  const values = parseFlags(argv);
  const dataDir = values["data-dir"]
    ? path.resolve(cwd, values["data-dir"])
    : path.join(explorerRoot, "public", "data");
  if (path.basename(dataDir) !== "data" || path.basename(path.dirname(dataDir)) !== "public") {
    throw new Error(`--data-dir must end in public/data, got ${dataDir}\n${USAGE}`);
  }
  return {
    manifestPath: values.manifest
      ? path.resolve(cwd, values.manifest)
      : path.join(explorerRoot, "public", "data-manifest.json"),
    dataDir,
    stagingRoot: path.resolve(dataDir, "..", ".."),
    force: values.force ?? false,
    only: values.ecosystem ?? [],
  };
}

async function main(): Promise<boolean> {
  const explorerRoot = fileURLToPath(new URL("..", import.meta.url));
  const cli = resolveCliOptions(process.argv.slice(2), explorerRoot, process.cwd());
  const outcomes = await fetchDatabase(readFileSync(cli.manifestPath, "utf8"), cli);
  for (const { ecosystem, status, detail } of outcomes) {
    console.log(`${ecosystem}: ${status} (${detail})`);
  }
  return outcomes.every((outcome) => outcome.status !== "failed");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then(
    (succeeded) => process.exit(succeeded ? 0 : 1),
    (error: unknown) => {
      console.error(errorMessage(error));
      process.exit(1);
    }
  );
}
