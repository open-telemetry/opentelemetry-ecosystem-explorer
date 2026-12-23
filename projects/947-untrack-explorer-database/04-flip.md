---
title: "Phase 4: The flip"
issue: 947
type: plan
phase: 4
status: planning
last_updated: "2026-12-22"
---

> [!NOTE]
>
> The sequence and the gates live in [`NEXT-STEPS.md`](./NEXT-STEPS.md). The decisions behind the
> whole initiative are in [`design-decisions.md`](./design-decisions.md); the ones taken for this
> phase are below.

## Phase 4: The flip

## TL;DR

The generated database leaves git: everything the builder writes under
`ecosystem-explorer/public/data/` is untracked and ignored. The nightly pull request then changes
one file, `data-manifest.json`, and is reviewed through its change report.

## Goal

Production already builds from the pinned releases, so the committed copy, about 3,200 files, serves
only the checks that compare against it and the nightly diff. This phase removes the copy and
everything that needs it.

Untracking does not rewrite history. A full clone stays the size it is; what goes away is the
nightly churn and the files in every checkout.

## Two pull requests

1. **The review script.** `.ai/skills/database-build-review/diff_build_pr.py` reads both sides from
   git, which stops working at the flip. It changes first, while its output can still be compared
   with the git version. It is reversible and waits for no gate.
2. **The flip.** It waits for the gates in [`NEXT-STEPS.md`](./NEXT-STEPS.md).

## The review script

The script takes two directories, `--base-dir` and `--head-dir`, as `change_report.py` does, and its
git code goes. `SKILL.md` explains how to fill them: read `data-manifest.json` at each ref with
`git show` and download its releases with `fetch-database.ts --manifest --data-dir`. A local build
can be the head directory.

`SKILL.md` also shows how to compare the two directories with `git diff --no-index`. The change
report names what changed but not how, and the script does not read `python` or `configuration`, so
this is where a reviewer sees the content of a change. In
[#1458](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1458), for example,
a new `has_events` field in 12 bundles shows up only there.

## What the flip changes

| Where                                                 | Change                                                                                                                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.gitignore`                                          | `ecosystem-explorer/public/data/*`, with an exception for each directory maintained by hand: `announcements/`, `defaults/` and `semantic-conventions/`            |
| `ecosystem-explorer/public/data/`                     | `git rm -r --cached` of `javaagent`, `collector`, `configuration`, `javascript` and `python`                                                                      |
| `build-explorer-database.yml`                         | A change is a digest that differs from the manifest (`changed` in the archive plan). The comparison with git goes, and only the manifest is staged                |
| `db-builder-integration.yml`                          | The "Tree digests agree with git" step and its path filter go. The independent digest and the round trip stay                                                     |
| `.github/scripts/check-digest-consistency.sh`         | Deleted                                                                                                                                                           |
| `database-equivalence.yml`                            | Deleted. It compares with the committed tree, and after the flip every "Build and Test" run downloads and verifies all the pinned releases into an empty checkout |
| `build-and-test.yml`, `typecheck-without-database`    | The step that removes the database becomes a check that none of it is tracked                                                                                     |
| `CONTRIBUTING.md`                                     | After switching to or from a branch older than the flip, run `bun run fetch-database --force`                                                                     |
| `AGENTS.md` files, `SKILL.md`, `docs/`, code comments | Sentences that call the data committed                                                                                                                            |

## Decisions taken in this phase

### 1. Everything under `public/data` is ignored except what is maintained by hand

Listing the generated directories instead would leave out the next ecosystem, and a pull request
adding one would commit its data without anyone noticing. A new directory maintained by hand needs
one more line, and `git add` says so.

### 2. A check stops generated files from coming back

A branch from before the flip that adds generated files merges those additions without a conflict,
and ignore rules do not apply to files that are already tracked. `fetch-database` then keeps the
partial tree, because it did not install it. The check fails when
`git ls-files -ci --exclude-standard -- ':(top)ecosystem-explorer/public/data'` prints anything.

It is not a required check, and it has not run on a pull request whose last run is older than the
flip. Open pull requests that carry generated data drop it and are updated from `main` before they
merge.

### 3. The change report still does not stop the nightly

[`03c-change-report.md`](./03c-change-report.md#where-it-runs) lets the run continue when the report
cannot be built, so that a release on `main` that cannot be read does not hold back good data. That
still holds. A pull request without a report is not approved until the linked run shows why and the
two sides have been compared by hand, if necessary against the last release that can be read.

### 4. The nightly is not paused

The workflow change and the untracking land in one squash commit, so no run can see one without the
other. It is enough to merge while no run is in progress and no nightly pull request is open.

## When something goes wrong

- **The flip itself is not reverted.** Problems are fixed with a new pull request. The site does not
  depend on the committed copy.
- **Bad data reached production.** Revert the nightly pull request: the manifest pins the previous
  releases again, and they are never deleted. The next nightly proposes the same data until its
  cause is fixed.
- **A release asset is missing or altered.** Builds fail and the site stays on its last deploy. The
  archive is rebuilt from the `registry_commit` in its manifest block and uploaded again. Its
  checksum must match `archive_sha256`, because every commit that pins the release checks it. If the
  original bytes cannot be reproduced, `archive_sha256` is updated on `main` together with the new
  asset, and older commits that pin the release no longer build.

## Out of scope

- Removing `previous_digest` and `snapshot_digests` from the builder, which nothing reads after the
  flip. They join the hygiene follow-up in [`NEXT-STEPS.md`](./NEXT-STEPS.md).
- The committed inventory and `accepted-removals.txt` from
  [`design-decisions.md` §6](./design-decisions.md#6-reviewability). The change report agreed on
  2026-12-03 replaces them.
- Rewriting git history.

## Testing before merge

- The review script, old and new, gives the same output on
  [#1490](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1490) for
  `collector`, which rewrites older versions, and on
  [#1558](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1558) for
  `collector` and `javascript`.
- In a new clone of the flip branch: `typecheck` and the unit tests pass without the data, then
  `test:integration`, `build` and `test:edge` pass, and `git status` is clean.
- The check from decision 2 fails when a generated file is force-added, in a known directory and in
  a new one.
- The nightly workflow runs twice on a fork whose `main` holds the flip. With a manifest that
  matches the build it opens no pull request. With the `javascript` pin set back to the previous
  release it opens one that changes only `data-manifest.json`. The release, tag, branch and pull
  request it leaves on the fork are then deleted.

## Merging

1. The gates are met, no nightly run is in progress and no nightly pull request is open.
2. The pull request has two commits, the changes and the removal, so that the first can be read on
   its own. Its description says that the flip is not to be reverted, and why.
3. After the merge, the production deploy succeeds, one nightly run started by hand passes, and the
   first nightly pull request changes only the manifest.
