---
title: "Roadmap — untrack the explorer database"
issue: 947
type: roadmap
phase: meta
status: in-progress
last_updated: "2026-12-19"
---

## Next steps

Phase 1 merged on 2026-09-24 ([`01-test-suite.md`](./01-test-suite.md)), as did the `blocking`
handler fix from the known-defects table below. Phase 2, written up in
[`02-producer.md`](./02-producer.md), merged on 2026-10-05 as
[#1161](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1161), which also
archives a fourth ecosystem, `javascript`, added by
[#1202](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1202). What its fork
rehearsal established is recorded in that document. Its first upstream run, dispatched by hand the
same day with ecosystem `collector`, published `data-collector-95dcbb3e56e0`, so publication passed
the tag ruleset, and opened the bootstrap pull request,
[#1236](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1236), which merged
with the first `data-manifest.json`. The first nightly, on 2026-10-06, published the other three
ecosystems and force-pushed the branch of
[#1214](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1214), which merged
too, so the manifest on `main` pins all four. The `split`, planned in
[`02-cache-split.md`](./02-cache-split.md), merged on 2026-10-08 as
[#1239](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1239). `python`
became the fifth archived ecosystem on 2026-11-20, when the nightly first built it in
[#1439](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1439).

Phase 3 is under way, as three pull requests merged in the order 3a, 3c, 3b; 3a and 3c have merged
(see the sequence below and the decision log). The issue's author
[agreed on #947](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/947#issuecomment-7385562749)
that a change report in the nightly pull request body replaces the file diff for review, and that
pull requests changing builder output and the frontend together split into a builder pull request,
the nightly, and a frontend pull request. 3a is written up in [`03a-fetch.md`](./03a-fetch.md) and
3c in [`03c-change-report.md`](./03c-change-report.md); 3b and 4 have their decisions settled in
[`design-decisions.md`](./design-decisions.md) but no phase document yet.

## Sequence

Seven pull requests on the critical path. Only the last is irreversible; everything before it
reverts with a plain `git revert`.

| #     | What ships                                                                                                                                        | Reversible | Status      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| micro | Add the missing `blocking` handler to `openDB` (see known defects)                                                                                | yes        | merged      |
| 1     | Test suite runs without the generated database, plus these initiative documents                                                                   | yes        | merged      |
| 2     | Producer: builder emits reproducible per-ecosystem archives and the manifest; the nightly publishes releases and detects change by content digest | yes        | merged      |
| split | `DB_VERSION` becomes schema-only, each cache entry carries the content id, and the `sed` bump step is deleted in the same change                  | yes        | merged      |
| 3a    | `fetch-database` script verifying `archive_sha256` and the unpacked `content_digest`, plus the equivalence job. CI only, no consumer              | yes        | merged      |
| 3c    | Change report in the nightly pull request body, shadow-run against the file diff while the data is still committed                                | yes        | merged      |
| 3b    | Wire every consumer (`serve`, `build`, `test:integration`, the Netlify builds, the CI workflows), so production data comes from releases          | yes        | next        |
| 4     | **The flip** — `git rm -r --cached` plus `.gitignore`                                                                                             | **no**     | not planned |

3c used to sit outside the sequence. It is now a gate for phase 4: maintainers review the nightly
pull requests through the file diff, and `diff_build_pr.py` in `.ai/skills/database-build-review/`
reads only from git, so both stop working at the flip. The report has to shadow-run while that diff
still exists to check it against. Its decisions are settled in
[`design-decisions.md` §6](./design-decisions.md#6-reviewability). 3b goes last because it is the
step that switches production's data source; it gets its own review and its own revert while the
committed tree still exists.

Phase 0 shipped as
[#1155](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1155): the curated
`sdk-configuration-defaults-*.json` files moved out of the builder-owned
`public/data/configuration/` into `public/data/defaults/configuration/`, and
`configuration_builder._clean_output` became uniform with the other two writers. It is a hard
prerequisite, because `gitignore(5)` does not allow re-including a file whose parent directory is
excluded, so the ignore rule for `configuration/` is not expressible while a curated file lives
inside it.

### Deliberately not in the sequence

- **Hygiene**: deleting `orphan_gc`, `_is_current`, `remove_orphans` and the builder's `--clean`
  flag, now that every build is a clean build. A follow-up, done when convenient. The workflow's
  `build_mode` input went with phase 2, because an input that no longer changes anything is worse
  than no input at all. The README follow-up from the `split` pull request belongs with it, because
  both touch the same writers: hash the sanitized README instead of the upstream one, so READMEs
  become content-addressed and can be fetched with `immutable: true` in the browser.

## The dual-run window

Phases 2 and 3 deliberately run the new machinery **while the data is still committed**. That is
what makes phase 4 safe: CI can delete the generated directories, fetch and unpack the published
archive, and assert `git diff` is empty. Git itself then proves, through the production producer,
that the archive reproduces the tracked tree byte for byte, while the reference copy still exists.

The `rm -rf` before unpacking is load-bearing: unpacking over the existing tree would hide files the
archive **omits**, which is the failure that matters.

## Gates before phase 4 may merge

- Phase 1 landed; `bunx tsc -b` exits 0 with the generated directories removed. Done.
- The bootstrap release exists and is **published**, not a draft. Draft assets are not downloadable
  anonymously, and Netlify builds unauthenticated. Done.
- Phase 3a's equivalence check is green on several consecutive nightly data pull requests, and a
  one-off run over every release the manifest has pinned reproduces the committed tree for each
  ecosystem, `python` included. Waiting instead for a change in every ecosystem could take months:
  `configuration` has published one release since 2026-10-05.
- Phase 3c's change report has shadow-run on the nightly data pull requests, so the maintainers who
  review them have checked it against the file diff it replaces. The checks are recorded in the
  [table in `03c-change-report.md`](./03c-change-report.md#checking-the-report-against-the-diff).
- The contributor docs describe the order for pull requests that change builder output and the
  frontend together: the builder pull request, then the nightly, then the frontend pull request.
  After the flip a pull request cannot carry generated data, and a frontend sentinel for an
  ecosystem the manifest does not pin yet fails `vite build`.
- At least one Netlify **production** deploy has built from the release rather than from the
  committed tree.
- Every open `otelbot/automated-explorer-database-update-*` pull request is closed or merged. They
  carry the old large diff and would conflict irreconcilably.
- The split is merged and no workflow step edits `idb-cache.ts`. Done.
- Every `vite build` runs after the data fetch: the `Run build` step in `build-and-test.yml`, the
  `Build explorer` step in `nightly-declarative-config-test.yml`, the `build`,
  `netlify-build:preview` and `netlify-build:production` scripts, and the build steps of
  `screenshots-baseline.yml` and `screenshots-capture.yml`. Since the split, a build without the
  generated data fails instead of shipping a broken site.
- The nightly schedule is paused for the flip window and re-enabled after the first successful
  post-flip run.

Phase 4 is **roll-forward only**. Reverting it mechanically restores the files, but they are frozen
at flip date, nothing refreshes them, and the fetch script overwrites them on every build. Say so in
the pull request description, so that `git revert` is not the reflex if something looks wrong after
the flip.

### What later phases must carry

- **Phase 3**: the fetch script takes the ecosystem list from the manifest's `ecosystems` keys, not
  from a literal. It checks the unpacked tree against `content_digest` as well as the download
  against `archive_sha256`: the latter only records what GitHub served when the block was written,
  while the content digest derives from the reviewed build. The digest is computed with
  `dataContentId()` from `ecosystem-explorer/scripts/data-content-id.ts`, which runs in plain Node
  and is pinned to `content-digest.sh`; the shell script itself needs GNU `find`, so it stays the CI
  oracle. The phase 3 document must say what the fetch does when a tree is already present and
  differs from the pin, as after a local build: chained in front of `serve`, it must not silently
  overwrite a contributor's output.
- **Phase 3b**: the fetch never downloads a tree that already matches the pin, so the consumers that
  must prove the release path, Netlify and CI, remove the ecosystem directories before fetching, or
  the script gains a mode that replaces unconditionally; 3b decides which. Without either, a build
  from a checkout that still carries the data, as every checkout does before the flip, never touches
  a release, and the phase 4 gate on a Netlify production deploy cannot be met. 3b also decides how
  a chained `serve` behaves before the flip during a drift window like #1477's, when the committed
  tree has changed and the manifest is not yet promoted: the fetch then stops on a clean `main`.
- **Phase 4**: once the generated directories are ignored, git sees nothing under them. The two-way
  digest tripwire (`.github/scripts/check-digest-consistency.sh` and its steps in
  `build-explorer-database.yml` and `db-builder-integration.yml`) and the git-based staging in the
  nightly must change in the flip pull request itself. `git rm --cached` and the ignore rule must
  include `javascript/` and `python/`. Until then no ecosystem directory may be ignored, or the
  tripwire fails every run. `.ai/skills/database-build-review/diff_build_pr.py` and its skill read
  git, so they stop working at the flip and must be replaced in the flip pull request or before.
- **Follow-ups out of #1161**: make `run_builder` table-driven so `ECOSYSTEMS` derives from it;
  remove the remaining literal ecosystem lists in `build-and-test.yml` and `AGENTS.md`.

## The decision phase 2 owned, now closed

After the flip the `DB_VERSION` bump no longer means anything. It keys on the build's
`previous_digest` differing from its `content_digest`. A fresh checkout after the flip has no
generated directories, so `previous_digest` is null, `data_changed` is true on every run, and the
`sed` step would bump `DB_VERSION` every night (while the tripwire fails, as noted above). That is
why the split must delete the step. Phase 2 chose **the split**, as recommended in
[`design-decisions.md` §4](./design-decisions.md#4-browser-cache-invalidation): `DB_VERSION` becomes
a schema-only integer, each cache entry carries the content id it was written under, and an explicit
`immutable: true` flag exempts content-addressed JSON entries from both the stamp and the 24-hour
expiry.

The `split` pull request, planned in [`02-cache-split.md`](./02-cache-split.md), carried it on its
own between phases 2 and 3 and **deleted the `sed` bump step in the same change**. Leaving the step
in place would have let the next nightly increment the integer anyway, so a later deploy rollback
would have hit a `VersionError` that disables the cache until a build with a version at least as
high ships. The reasoning is in
[`02-producer.md`](./02-producer.md#1-db_version-takes-the-split-in-a-pull-request-of-its-own).

The deadline was phase 4, not phase 2, because the bump kept working while `public/data/` stayed
tracked.

## Known defects recorded during design

| What                                                                                                                                                                                                                                                          | Where                                                                                                | Disposition                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `openDB` registers no `blocking` handler, so after a `DB_VERSION` bump a user with an old tab open waits on a promise that never resolves and never rejects, so nothing is logged                                                                             | `openDB` in `ecosystem-explorer/src/lib/api/idb-cache.ts`                                            | fixed in [#1158](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1158) |
| Two open data pull requests make the identical `DB_VERSION` 28→29 edit; git's 3-way merge accepts the second silently, so the second merge never invalidates any cache                                                                                        | the `Increment DB cache schema version` step of `build-explorer-database.yml`                        | fixed by the `split` pull request                                                              |
| Content-addressed entries expire after 24 hours like everything else, so the 63% of the cache that can never go stale is refetched daily                                                                                                                      | `CACHE_EXPIRATION_MS` in `ecosystem-explorer/src/lib/api/idb-cache.ts`                               | fixed by the `split` pull request                                                              |
| Five `core-x*` packages are listed as deprecated in 0.159.0; they were never components and still ship upstream, so the site shows 9 deprecations where 4 are real. The root cause (#991) is fixed in #993, but only for versions extracted after that landed | `ecosystem-registry/collector/deprecations.yaml`, `ecosystem-automation/collector-watcher/README.md` | fixed by #1482 and the registry regenerated in #1481                                           |
| Corpus files selected by mtime, which is extraction time once data arrives by untar                                                                                                                                                                           | `ecosystem-explorer/src/lib/normalize-instrumentation.test.ts`                                       | the selection was removed in phase 1, task 3                                                   |

## Decision log

| Date       | Decision                                                                                                                               | Rationale                                                                                                                                                                                                                                                                                |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-09-23 | Four pull requests, not eight                                                                                                          | The finer splits did not earn their keep. Only the flip must stand alone, because bundling it makes otherwise reversible work irreversible                                                                                                                                               |
| 2026-09-23 | Build from empty every night; never restore the previous archive                                                                       | Warm incremental measured at 12.50s against 12.34s for clean, so the optimization buys nothing, while restore carries silent corruption forward forever and breaks the issue's own reproducibility claim                                                                                 |
| 2026-09-23 | Per-ecosystem archives, with `release_tag` and `registry_commit` inside each ecosystem's block rather than in a shared top-level block | With one shared block every pull request edits the same lines; a stale second merge would silently revert another ecosystem's data and show only a changed hex string                                                                                                                    |
| 2026-09-23 | Download the pinned asset; no automatic fallback to a local build                                                                      | A fallback produces different content, so one network blip would promote unreviewed registry content straight to production                                                                                                                                                              |
| 2026-09-23 | No fixture corpus; corpus-reading tests become integration tests                                                                       | Each exists to meet shapes a frozen snapshot would hide, and the job that runs them needs the data anyway, so fixtures save nothing                                                                                                                                                      |
| 2026-09-24 | Every workflow step that calls `gh` pins `GH_REPO` to `github.repository`                                                              | `gh` resolves a fork's parent when no repository is given, so a `workflow_dispatch` rehearsal on a personal fork could have created releases or pull requests on the upstream repository                                                                                                 |
| 2026-09-23 | One release per ecosystem, tagged `data-<ecosystem>-<first 12 hex of content_digest>`, never deleted                                   | The nightly publish path reruns for byte-identical content, and an organization ruleset makes tags immutable. A digest-derived tag is idempotent: unchanged content already has its tag, so the run publishes nothing. Deleting a release would make every commit pinning it unbuildable |
| 2026-09-23 | Packing, both digests and the manifest live in the Python builder; only the `gh` calls stay in the workflow                            | `db-builder-integration.yml` already builds clean on every relevant pull request, so the computation gets regression coverage for free. `tarfile` was re-verified as byte-deterministic, and unlike shelling out to `tar` it behaves the same on macOS                                   |
| 2026-09-23 | The `DB_VERSION` split ships in its own pull request between phases 2 and 3                                                            | It is the only part of #947 that runs in users' browsers, and the pull request that introduces it must delete the `sed` bump step in the same change                                                                                                                                     |
| 2026-09-23 | `data-manifest.json` lives at `ecosystem-explorer/public/data-manifest.json`                                                           | Netlify's `base` is `ecosystem-explorer` and no `ignore` command is set, so a manifest at the repository root would leave the promotion merge building nothing                                                                                                                           |
| 2026-09-27 | READMEs stay mutable in the browser cache                                                                                              | `markdown_hash` hashes the upstream README, not the sanitizer's output, so a sanitizer change rewrites a README under the same name and an immutable one would stay stale. Hashing the sanitized README is a builder change, recorded beside the Hygiene item                            |
| 2026-10-01 | `javascript` joins as the fourth archive ecosystem in #1161                                                                            | #1202 builds it under `--ecosystem all`, which `--emit-archives` requires, so leaving it out would build it every night and never archive or commit it                                                                                                                                   |
| 2026-12-03 | Phase 3 ships as three pull requests, merged 3a, 3c, 3b                                                                                | Revisits "four pull requests, not eight". 3b switches production to the releases, so it gets its own review and revert; 3c must prove itself against the file diff before the flip removes it                                                                                            |
| 2026-12-03 | The change report replaces the file diff; coupled changes land as builder pull request, then nightly, then frontend pull request       | Agreed with the issue's author on #947. After the flip a pull request cannot carry generated data, and this order is already the usual practice                                                                                                                                          |
