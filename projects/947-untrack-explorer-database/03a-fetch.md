---
title: "Phase 3a: Fetch and verify"
issue: 947
type: plan
phase: 3
status: complete
last_updated: "2026-12-03"
---

> [!NOTE]
>
> The sequence and the gates live in [`NEXT-STEPS.md`](./NEXT-STEPS.md). The decisions behind the
> whole initiative are in [`design-decisions.md`](./design-decisions.md); the ones taken for this
> pull request are below.

## Phase 3a: Fetch and verify

## TL;DR

A script, `ecosystem-explorer/scripts/fetch-database.ts`, downloads every ecosystem the manifest
pins, checks the download against `archive_sha256` and the unpacked tree against `content_digest`,
and only then puts the tree in place. A new workflow deletes the committed data, runs the script and
asserts that git sees no change; its daily run only re-verifies the pinned releases. Nothing else
calls the script yet: wiring it into `serve`, the builds and Netlify is 3b.

## Goal

Prove, while the data is still committed, that every pinned release reproduces the committed tree
byte for byte, through the same code the consumers will run from 3b on. The committed tree is the
reference copy; this pull request is the last point where a mismatch costs nothing.

## Scope (in)

- The `fetch-database` script and its tar reader, behaving as described below.
- `schema_version` in `data-manifest.json`: the builder writes it, the script refuses versions it
  does not know.
- A `fetch-database` entry in `ecosystem-explorer/package.json`, so the command is discoverable. No
  other script calls it.
- Ignore rules for the script's staging directories and install records (see "The swap").
- The equivalence workflow.
- A one-off backfill over every manifest revision on `main`, with the results recorded in this
  document.

## Out of scope

- Calling the script from `serve`, `build`, `test:integration`, the Netlify builds or any workflow
  other than the equivalence one. That is 3b, and it is the step that moves production's data
  source.
- The change report in the nightly pull request body. That is 3c, and it decides whether per
  ecosystem stats join the manifest.
- Documenting the order for coupled builder and frontend pull requests. It is a gate before the
  flip, agreed on
  [#947](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/947#issuecomment-7385562749),
  not part of this pull request.
- Hygiene, [#1162](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1162)
  and immutable releases.

## Dependencies

Phase 2 and the split, both merged. Every ecosystem in the manifest has a published, anonymously
downloadable release: on 2026-12-03 the five current archives downloaded without a token (about 3 MB
in about 2.4 s together) and unpacked byte-identical to the committed tree.

Checked the same day, ahead of the backfill: 22 commits on `main` changed the manifest since
[#1236](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1236), pinning 30
distinct release tags. All 30 are published, each asset's sha256 equals its pinned `archive_sha256`,
and for all 90 commit and ecosystem pairs the committed tree digests to that commit's
`content_digest`. A downloaded `python.tar.gz` holds only typeflag `0` and `L` entries, zero-padded
to a multiple of 10240 bytes. All 3,040 committed ecosystem files are mode `100644`, and no two
paths differ only by case.

## Decisions taken in this phase

Four, on 2026-12-03.

### 1. A small tar reader inside the script

Three ways to unpack were considered:

- **The system `tar`.** Least code, but Linux has GNU tar and macOS has bsdtar, so checking that an
  archive holds only regular files means parsing two listing formats, or extracting first and
  checking after, by which time a symlink entry has already been written.
- **The npm `tar` package.** Robust, but a new dependency with its own update stream, and it accepts
  far more than this format needs, so strictness becomes configuration.
- **A reader in the script**, built on `node:zlib`, that accepts exactly what
  `archive_writer.pack()` writes and rejects everything else.

The reader was chosen. The producer is ours and its output is fixed, so the reader only has to
understand that output, and any other entry means the asset is not what the builder made. It behaves
the same on every platform, adds no dependency, and a bug in it cannot pass silently: the unpacked
tree is checked against `content_digest` before it is used. `Bun.Archive` exists but is not
available under Node, where the unit tests run.

### 2. A tree that differs from the pin stops the script, unless the script installed it

> [!NOTE]
>
> Changed in [`03b-consumers.md`](./03b-consumers.md): such a tree is now kept with a warning, and
> `--force` downloads even when the tree matches.

When `public/data/<ecosystem>` already exists:

- if it digests to the manifest's `content_digest`, the script leaves it alone;
- if it digests to the tree the script itself last left there, the script replaces it;
- otherwise the script stops with an error naming the ecosystem and both digests, and overwrites
  only with `--force`.

The script knows what it left there because it records the `content_digest` of every tree it leaves
in place, fetched or found up to date, in `ecosystem-explorer/.data-installed/<ecosystem>`. A
missing, malformed or unreadable record counts as no record. A tree that `dataContentId()` cannot
digest, such as one holding a file name with a newline, counts as different, so `--force` can still
replace it. Without the record the script could not refresh its own output: after the flip a
`git pull` moves only the manifest, so the tree the last fetch installed stops matching the pin, and
every nightly promotion would stop the fetch that 3b chains in front of `serve` until someone passed
`--force`, the same flag that throws away a real local build. A record the script cannot write does
not fail the ecosystem, because the tree in place is verified either way: the outcome line says the
record was not written, and the next run treats the tree as one it did not install.

The alternatives were to always overwrite, which silently throws away a contributor's local build
the first time 3b chains the fetch in front of `serve`, or to skip directories the builder marks as
local builds, which needs a builder change for a case `--force` already covers. CI and Netlify are
unaffected only if they remove the directories before fetching, which 3b settles (see
[`NEXT-STEPS.md`](./NEXT-STEPS.md#what-later-phases-must-carry)).

### 3. `schema_version` now

The manifest gains `"schema_version": 1` at the top level. The script is its first reader, so this
is the cheapest moment: once consumers parse the manifest, adding or changing the field costs a
coordinated change. The builder writes it and keeps it when it rewrites one ecosystem's block;
`update_entry` already leaves every other key untouched.

The policy, the same in the script and the builder:

- Unknown keys, at the top level or inside a block, are ignored. Adding a field, such as the per
  ecosystem stats 3c may add, does not change the version.
- The version changes only when an existing field is removed, renamed or changes meaning.
- The script rejects any version other than 1. The builder writes 1 when the field is missing, which
  covers the manifest on `main` today, and rejects any other value.

### 4. The equivalence job is not a required check

A pull request such as
[#1477](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1477) commits
generated files ahead of the manifest. Until the flip that is legitimate, and a required check would
block it. The job reports; it does not gate merges.

## Constraints carried from the design

From [`design-decisions.md` §3](./design-decisions.md#3-how-consumers-obtain-the-data):

- The download URL is a literal:
  `https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/releases/download/<release_tag>/<asset>`.
  Never resolved through `api.github.com`, whose anonymous budget is shared by Netlify's build IPs.
  The origin is the upstream repository, also when the checkout is a fork: releases exist only
  upstream.
- No token, no secret, no environment variable. Any of them would make fork deploy previews need
  manual approval.
- No fallback to a local build. A download failure is a failure.
- The ecosystem list comes from the manifest's `ecosystems` keys, never from a literal. Each key
  must match `^[a-z][a-z0-9-]*$`, as in `.github/scripts/unpack-archives.sh`, because it becomes a
  path the script removes and renames.

## The archive the reader accepts

What `archive_writer.pack()` writes: a gzip stream holding a tar archive in GNU format, with one
regular-file entry per file, no directory entries, and paths relative to the ecosystem directory.

| Entry                                                | Treatment                                    |
| ---------------------------------------------------- | -------------------------------------------- |
| Regular file (typeflag `0` or NUL)                   | Written                                      |
| GNU long name (typeflag `L`, name `././@LongLink`)   | Gives the next entry its name                |
| Anything else (directories, links, pax headers, `K`) | The whole archive is rejected                |
| A name that is absolute, has `..`, or repeats a name | The whole archive is rejected                |
| Two zero blocks                                      | End of archive; only zero padding may follow |

Long names are the normal case, not an edge case: on 2026-12-03, 97 paths were longer than the 100
bytes a plain header holds (56 in `collector`, 35 in `python`, 6 in `javaagent`).

## What the script does

For each ecosystem in the manifest, or only those given with `--ecosystem`:

1. Validate the manifest: a known `schema_version`, then for the block the five fields, both digests
   as 64 lowercase hex characters, a non-empty `release_tag`, `asset` equal to `<ecosystem>.tar.gz`,
   and `registry_commit` as 7 to 40 lowercase hex characters, the rule the builder writes it with.
2. Check the target directory, `public/data/<ecosystem>`, as in decision 2: absent, fetch; matching,
   skip and record it; the script's own earlier output, fetch and replace it; different, stop unless
   `--force`.
3. Download the literal URL. Up to three attempts with growing waits for network errors and 5xx
   responses; a 404 is not retried, because a missing asset is not transient.
4. Compare the sha256 of the downloaded bytes with `archive_sha256`. A mismatch fails at once and is
   not retried: it means the asset behind the tag was replaced.
5. Unpack into a staging directory with the reader.
6. Compare `dataContentId()` of the staging directory with `content_digest`.
7. Without `--force`, digest the target again and stop if it changed while the archive was
   downloading. This narrows the window for a local build landing mid-fetch to the swap itself.
8. Swap the staging directory into place and record its digest (below).

A failure in one ecosystem, including an invalid block or a different tree without `--force`, fails
that ecosystem only. Every ecosystem is attempted and every failure reported, one line each; the
exit status is non-zero if any failed. On failure the target is left exactly as it was and the
staging directory is removed. The script uses only Node APIs (`fetch`, `node:zlib`, `node:crypto`,
`node:fs`), so it runs under Bun and its tests run under Node.

### The swap

The staging directory is `ecosystem-explorer/.fetch-<ecosystem>-<random>`: in the same checkout as
the target, so the final rename stays on one filesystem and is atomic, but outside `public/`. Inside
`public/`, a run killed mid-swap would leave a directory that `vite build` copies into `dist` and
that `dataContentId()` hashes, since it walks dot-directories too. The old tree, if any, is renamed
aside into the same kind of directory, the new one renamed into place, and the old one removed.
Replacing the whole directory, rather than unpacking over it, matters: unpacking over an existing
tree would hide files the archive omits. If the old tree cannot be removed once the new one is in
place, the ecosystem still counts as fetched and its digest is recorded; the outcome line names the
directory left behind.

The record of decision 2 lives beside the staging directories, in
`ecosystem-explorer/.data-installed/<ecosystem>`, also outside `public/`. Each file holds one digest
and a newline, written to a temporary file in the same directory and renamed into place, so a killed
run cannot leave half a record. `ecosystem-explorer/.fetch-*` and
`ecosystem-explorer/.data-installed/` are added to `.gitignore`, so neither a leftover nor a record
can be committed.

`--data-dir`, which the backfill uses to point at another checkout, must end in `public/data`. The
staging directories and the record then sit beside that `public/`, so two data directories never
share a record, and a path such as `/tmp/explorer-db` is refused before anything is downloaded.

## The equivalence workflow

`.github/workflows/database-equivalence.yml`, with `contents: read` and no secrets:

- Triggers: pull requests and pushes to `main` that touch
  `ecosystem-explorer/public/data-manifest.json`, the workflow, the builder's `ecosystems.py`, or
  any file the script imports, the reader and `ecosystem-explorer/scripts/data-content-id.ts`
  included, so a change to the digest runs the check too; a daily schedule at 12:00 UTC, six hours
  after the nightly build; and `workflow_dispatch`.
- Setup: check out without persisted credentials and set up Bun from `.bun-version`. There is no
  `bun install`: the script and everything it imports use only Node built-ins.
- Step "Check that every committed ecosystem is pinned": fail if a directory the builder's
  `ECOSYSTEMS` names is committed but the manifest does not pin it. Without this, dropping a pin
  would leave that directory in place and the comparison would pass.
- Remove `public/data/<ecosystem>` for every key in the manifest.
- Step "Fetch and verify": run the script. A failure here means a release does not match its pin.
- Step "Compare with the committed tree": fail if
  `git status --porcelain --ignored=matching -- public/data` prints anything, and print that output
  so the mismatch is readable in the log. A failure here means the committed tree and the manifest
  disagree. `--ignored=matching` also reports a fetched file that `.gitignore` would hide, such as a
  `*.log`.
- The scheduled run skips "Check that every committed ecosystem is pinned" and "Compare with the
  committed tree". Pull requests and pushes run every step.
- Actions are pinned to the same SHAs `build-and-test.yml` already uses.

The nightly's data pull requests touch the manifest, so every promotion is checked against the
release it pins. The daily run catches an asset replaced after its tag was pinned. The nightly
re-checks a published release only when an ecosystem's content changed and its tag already exists;
for an unchanged ecosystem it prints "content unchanged, nothing to publish" and downloads nothing,
so without the daily run a replaced asset would go unnoticed until a build.

The scheduled run skips both checks against the committed tree because `main` can legitimately drift
from the manifest until the data is untracked. A pull request such as #1477 commits generated files
without touching the manifest, and the two agree again only once the nightly promotes that
ecosystem. A daily comparison would stay red for that whole window and hide the replaced-asset
signal the run exists for.

## The one-off backfill

Waiting for a nightly change in every ecosystem could take months: `configuration` has published one
release since 2026-10-05. Instead, before this pull request merges, run the script against every
commit on `main` that changed `data-manifest.json` since
[#1236](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1236): check the
commit out in a temporary worktree, add `"schema_version": 1` to its manifest (older manifests
predate the field), remove the ecosystem directories, fetch, and require an empty
`git status --porcelain --ignored=matching -- public/data`. Record one row per commit in a "What the
backfill established" section of this document. The harness is not committed. Run it again just
before merge, so nightlies that land during review are covered too.

## What the backfill established

On 2026-12-03 the script ran against all 22 commits that changed the manifest since #1236, from
`f5d7bec9` to `e352f9eb`, and every row passed: the fetch downloaded and verified every ecosystem
that commit's manifest pins, reporting each one as fetched, it exited 0, and
`git status --porcelain -- public/data` stayed empty. On 2026-12-04, after the review fixes, the
same 22 commits passed again with `registry_commit` validated and `--ignored=matching` added to the
comparison.

| Commit     | Date       | Ecosystems | Result |
| ---------- | ---------- | ---------- | ------ |
| `f5d7bec9` | 2026-10-05 | 1          | ok     |
| `2f8408d2` | 2026-10-06 | 4          | ok     |
| `bb99e699` | 2026-10-08 | 4          | ok     |
| `8bdbeca2` | 2026-10-16 | 4          | ok     |
| `e18e0ad9` | 2026-10-17 | 4          | ok     |
| `a5593d62` | 2026-10-18 | 4          | ok     |
| `4dc1f24a` | 2026-10-19 | 4          | ok     |
| `e9e3ea5a` | 2026-10-22 | 4          | ok     |
| `28051bb3` | 2026-10-25 | 4          | ok     |
| `5897f22a` | 2026-10-28 | 4          | ok     |
| `c12344a9` | 2026-11-01 | 4          | ok     |
| `73056a0c` | 2026-11-04 | 4          | ok     |
| `19ecec68` | 2026-11-05 | 4          | ok     |
| `e394eff2` | 2026-11-09 | 4          | ok     |
| `9f95e1c7` | 2026-11-10 | 4          | ok     |
| `74226909` | 2026-11-12 | 4          | ok     |
| `926195ed` | 2026-11-13 | 4          | ok     |
| `d8ac1a00` | 2026-11-20 | 5          | ok     |
| `2a42d2e8` | 2026-11-24 | 5          | ok     |
| `692eaf33` | 2026-11-27 | 5          | ok     |
| `2b738a34` | 2026-12-03 | 5          | ok     |
| `e352f9eb` | 2026-12-03 | 5          | ok     |

## Testing before merge

- Unit tests, beside the script, for:
  - the reader: a valid archive with long names; each rejected entry type; absolute, `..` and
    duplicate names; truncated input; data after the end blocks;
  - the flow, with `fetch` stubbed: success, 404, a 5xx then success, a 5xx three times,
    `archive_sha256` mismatch, `content_digest` mismatch, target absent, matching, different without
    and with `--force`; a tree the script installed for an earlier pin, or found up to date and
    recorded, replaced without `--force`; that tree refused once changed after the install; a
    malformed or unreadable record; a record that cannot be written; a tree `dataContentId()` cannot
    digest, refused without `--force` and replaced with it; a target that appears or changes while
    the archive downloads, refused without `--force` and replaced with it; an old tree that cannot
    be removed after the swap. After every failure the target is unchanged and no staging directory
    remains;
  - manifest validation, including a missing or unknown `schema_version` and a missing or malformed
    `registry_commit`;
  - the command line, including a `--data-dir` that does not end in `public/data`.
- Builder tests for `schema_version`: written on a fresh manifest, kept by `update_entry`, rejected
  when unknown.
- The equivalence workflow itself runs on this pull request, because its paths include the script,
  and downloads all five real archives.
- The backfill above.

## Tasks

1. `schema_version` in `data_manifest.py` and its tests; add it to the committed manifest.
2. The tar reader and its tests.
3. The script and its tests; the `fetch-database` package script; the `.gitignore` rules.
4. The equivalence workflow.
5. The backfill, with its results recorded here.
6. Mark 3a merged in [`NEXT-STEPS.md`](./NEXT-STEPS.md) and [`_index.md`](./_index.md).

## Acceptance criteria

- From a checkout with the five ecosystem directories removed, `bun run fetch-database` restores
  them and `git status --porcelain -- public/data` is empty.
- Every rejection case above has a test, and no failure leaves the target changed or a staging
  directory behind.
- Neither the script nor the workflow reads a token, a secret or an environment variable, or calls
  `api.github.com`.
- The equivalence workflow is green on this pull request and is not a required check. If an
  unpromoted data change is on `main` at that moment, as #1477 would be if it merged first, the
  comparison step reports exactly that drift, and 3a merges after the next promotion.
- The backfill table is complete and every row is green.
- The builder writes `schema_version` and its tests pass; the committed manifest carries it.

## Left to the builder

- How the reader and the script are split into modules, and their names.
- Argument parsing, the exact waits between attempts, and the log format.
- How test archives are produced: committed bytes written by `archive_writer.pack()` for valid
  cases, hand-built headers for rejected ones, or a small writer in the test helpers.
