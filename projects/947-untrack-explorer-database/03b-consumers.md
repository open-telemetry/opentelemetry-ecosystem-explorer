---
title: "Phase 3b: Consumers"
issue: 947
type: plan
phase: 3
status: in-progress
last_updated: "2026-12-22"
---

> [!NOTE]
>
> The sequence and the gates live in [`NEXT-STEPS.md`](./NEXT-STEPS.md). The decisions behind the
> whole initiative are in [`design-decisions.md`](./design-decisions.md); the ones taken for this
> pull request are below.

## Phase 3b: Consumers

## TL;DR

The Netlify builds download the pinned releases every time, so production data comes from the
releases. `serve`, `build` and `test:integration` run the same script first and download only what
is missing or outdated. The data stays committed until the flip, so reverting this pull request
restores the previous behaviour.

## Goal

After the flip a checkout has no generated data, and everything that needs it must fetch it. This
pull request puts that in place while the committed tree is still there to go back to.

## Scope (in)

- Two changes to `ecosystem-explorer/scripts/fetch-database.ts`, in decisions 1 and 2, and their
  tests.
- The scripts in `ecosystem-explorer/package.json`.
- Contributor docs: where the data comes from, how to preview a local build, and the order for pull
  requests that change builder output and the frontend together.

## Out of scope

- Untracking the data, the ignore rules, and the nightly's git-based staging. That is phase 4.
- Changes to workflows. They reach the data through the `package.json` scripts (see "What runs the
  fetch").
- `bun run test` and `bun run typecheck`, which run without the generated data since phase 1.

## Dependencies

Phase 3a, merged on 2026-12-08. On 2026-12-22 the five archives pinned on `main` downloaded and
unpacked in 2.4 s, identical to the committed tree; a second run, with nothing to download, took 0.1
s.

## Approaches

- **Chain the fetch in the `package.json` scripts.** Chosen. One place covers local development, CI
  and Netlify, and `&&` stops the build when a download fails.
- **Add a fetch step to each workflow and to `netlify.toml`.** More places to keep in step, nothing
  for local development, and the command block in `netlify.toml` has no `set -e`, so a failed
  download would not stop the deploy
  ([`design-decisions.md` §3](./design-decisions.md#3-how-consumers-obtain-the-data)).

## Decisions taken in this phase

Two, on 2026-12-22.

### 1. A local build is kept, with a warning

[`03a-fetch.md`](./03a-fetch.md) made the script stop when a tree differs from the pin and the
script did not install it. Chained in front of `serve`, that would stop anyone who built the
database locally from looking at it. It would also stop `test:integration` in
`build-explorer-database.yml` and `db-builder-integration.yml`, which run it on data they have just
built.

The script now keeps such a tree, prints a line that names the ecosystem and says how to replace it,
and exits 0. The committed tree is treated the same way when it is ahead of the manifest, as after
[#1477](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1477).

Everything else still fails: a target that is not a directory or cannot be digested, a tree that
changes during the download, and every download or verification error.

### 2. `--force` always downloads

Today `--force` skips a tree that already matches the pin. Every checkout matches until the flip, so
Netlify would never touch a release and the gate on a production deploy could not be met. With this
change `--force` downloads and replaces every selected ecosystem. No second flag is needed.

## What runs the fetch

| Script                                       | Runs first               | Used by                                                                                                                   |
| -------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `netlify-build:preview`, `:production`       | `fetch-database --force` | Netlify                                                                                                                   |
| `build`                                      | `fetch-database`         | local, `build-and-test.yml`, `nightly-declarative-config-test.yml`, `screenshots-baseline.yml`, `screenshots-capture.yml` |
| `serve`                                      | `fetch-database`         | local                                                                                                                     |
| `test:integration`, `test:integration:watch` | `fetch-database`         | local, `build-and-test.yml`, `build-explorer-database.yml`, `db-builder-integration.yml`                                  |

## What changes for contributors

- A pull request that commits generated files ahead of the manifest no longer shows them in its
  deploy preview, and they reach production only with the next nightly pull request. CI still tests
  the committed files, so if the same pull request also changes the frontend, a green run does not
  cover what Netlify ships. The order below avoids that, and the case disappears at the flip.
- A change to builder output and the frontend lands as a builder pull request, then the nightly,
  then the frontend pull request.
- If a download fails, the Netlify deploy fails and the previous one stays live.
- Without a network, `serve` works unless an ecosystem is missing or outdated. In that case
  `bunx vp dev` starts the server without the fetch.

## Testing before merge

- Unit tests: a different tree is kept and reported; a non-directory and a tree that cannot be
  digested still fail; `--force` downloads a tree that already matches; a failed download under
  `--force` leaves the tree as it was.
- With the five directories removed: `build` and `test:integration` pass, and `git status` shows no
  change under `public/data`.
- With a locally modified tree: `build` keeps it, prints the warning and exits 0.
- With an unreachable release in the manifest: `netlify-build:production` exits non-zero before
  `vp build` runs.
- The pull request's own deploy preview log shows five fetched ecosystems.

After merge, the first production deploy log is checked the same way and recorded in
[`NEXT-STEPS.md`](./NEXT-STEPS.md), which meets that gate for phase 4.
