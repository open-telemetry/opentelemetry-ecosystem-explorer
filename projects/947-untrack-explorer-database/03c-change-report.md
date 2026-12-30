---
title: "Phase 3c: Change report"
issue: 947
type: plan
phase: 3
status: complete
last_updated: "2026-12-22"
---

> [!NOTE]
>
> The sequence and the gates live in [`NEXT-STEPS.md`](./NEXT-STEPS.md). The decisions behind the
> whole initiative are in [`design-decisions.md`](./design-decisions.md); the ones taken for this
> pull request are below.

## Phase 3c: Change report

## TL;DR

The nightly pull request body gains a short report of what changed in each ecosystem: versions added
and removed, components added and removed in the latest version, older versions that were rewritten,
and files removed or changed. A new builder module compares main's data, fetched from the releases
`main` pins, with the new build. It runs while the data is still committed, so for a few weeks every
report can be checked against the file diff it will replace at the flip.

## Goal

Maintainers review the nightly data pull requests through the file diff. After the flip that diff is
gone: the pull request changes only `data-manifest.json`. The issue's author
[agreed on #947](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/947#issuecomment-7385562749)
that a change report in the pull request body replaces it. This pull request adds the report, and
the weeks between its merge and the flip are when it can be checked against the diff.

## Scope (in)

- `explorer_db_builder/change_report.py`, its command line, and its tests.
- Two steps in `build-explorer-database.yml`: fetch the data `main` pins, then write the report. The
  pull request body is built from a file that holds the current header followed by the report.
- A run of the module over the last three nightly pull requests before merge, recorded here.

## Out of scope

- A gate that fails the pull request when a component disappears (`accepted-removals.txt`,
  [`design-decisions.md` §6](./design-decisions.md#6-reviewability)). The report only informs. The
  gate can follow after the flip.
- Per-ecosystem statistics, in the report or in the manifest. [`03a-fetch.md`](./03a-fetch.md) left
  that question to this phase: the answer is no. §6 wanted a latest-release count because the
  all-versions count does not move when a component leaves only the latest version; the report names
  those components instead.
- `.ai/skills/database-build-review/diff_build_pr.py` and its skill. They read git, which keeps
  working until the flip. What replaces them is phase 4's to decide.
- Documenting the order for coupled builder and frontend pull requests. It is a separate gate before
  the flip.

## Dependencies

Phase 3a, merged on 2026-12-08: the report fetches main's data with `fetch-database.ts`. The
equivalence workflow has been green on every nightly data pull request since (#1558, #1590, #1629)
and on every daily run, so the fetched tree equals the committed one.

## Decisions taken in this phase

Four, on 2026-12-19.

### 1. The report informs; it does not block

A gate needs a committed list of accepted removals, and the nightly force-pushes its branch, so a
line a maintainer adds there is wiped on the next run. The list would have to land on `main` in a
separate pull request, about twice a month. Naming removed components prominently gives the reviewer
the same information without that cost.

### 2. Main's side comes from the releases, not from git

The base tree is what `main` pins, fetched with `fetch-database.ts` into a temporary directory. The
head tree is the unpacked archives the nightly is about to publish, which the workflow already puts
in place of `public/data/<ecosystem>`. Reading main's side from git would work only until the flip,
so the weeks of checking would test code that phase 4 then replaces.

### 3. The comparison lives in the builder

Packing, both digests and the manifest already live there, and the "Test explorer-db-builder" job in
`build-and-test.yml` runs its tests. The nightly already runs
`uv run python -m explorer_db_builder.data_manifest`, so the report runs the same way. The module
reads two directories and writes Markdown; it knows nothing about git, the network or the workflow.

### 4. `diff_build_pr.py` stays as it is

It has no tests and duplicates some builder constants, but moving it is not needed for the report.
Its `--pr` mode is how the review skill works today, and it stops working only at the flip.

## What the report shows

An ecosystem has changed when any file differs between the two trees. The report has one section per
promoted ecosystem that changed, and names the unchanged ones on one line at the end.

Each section gives:

- versions added and removed, by name;
- components added and removed in the latest version, by name (packages added and removed for
  `javascript` and `python`, which have no latest version). This compares main's latest with the new
  latest, so a new release that drops a component shows it here;
- the existing versions rewritten, the latest included, by name, followed by the names of the
  components that changed in them;
- files: the number added, removed and changed. Added and removed files are also listed by path,
  except content-addressed ones (a name ending in `-` and 12 hex digits before the extension), which
  are only counted: they come and go with every rewrite, and the line above already covers them. A
  removed `index.json`, `deprecations-index.json` or `global-configurations.json` therefore always
  shows by name. Changed files are all named: a content-addressed file never changes in place, so
  normally only files without a hash appear.

What "version", "component" and "rewritten" mean depends on the layout:

- `javaagent` and `collector`: versions are the entries of `versions-index.json`, and the latest is
  the one with `is_latest`. Components are the names in `versions/<v>-index.json`: under
  `instrumentations` and `custom_instrumentations` for `javaagent` (no name is in both today), under
  `components` for `collector`, where names carry the distribution, as in `contrib-ackextension`.
  Collector distributions can release apart (a contrib-only patch), so its latest components are
  each distribution's names in that distribution's latest version, from `distributions` in
  `versions-index.json`. A version on both sides is rewritten when one of those names points to a
  different hash, or is added or removed.
- `javascript` and `python`: versions are the package releases in `index.json`, written as
  `<package> <version>`, and components are the packages, so the latest-version lines read "Packages
  added" and "Packages removed". A release on both sides is rewritten when its hash changed.
  Packages whose entry changed outside `releases`, such as `description` or `display_name`, are
  listed by name.
- `configuration`: versions are the entries of `versions-index.json`; there are no components. A
  version on both sides is rewritten when its `versions/<v>.json` or `starters/<v>.json` changed.

An ecosystem `main` does not pin yet is reported as new, with counts only.

Versions are listed newest first. A list of added or changed things shows at most ten names and then
"and N more"; lists of removed things stay whole. The header and the report together stay under
GitHub's limit of 65,536 characters: if they would not, the lists shrink further, removed things
last.

Nothing else goes in the body: the existing header, then the report. No notes about the checking
period, no warnings, no signatures.

## Where it runs

Two steps after "Run the database contract" and before "Publish the data releases", both guarded by
`any_changed` like the contract:

1. Fetch the data `main` pins:
   `bun scripts/fetch-database.ts --data-dir "$RUNNER_TEMP/main/public/data"`, with one
   `--ecosystem` for each promoted ecosystem the manifest pins. Without them a pin unrelated to the
   run could fail it, and an ecosystem the manifest lacks would fail as "not in the manifest". At
   this point `data-manifest.json` is still main's: the publish step rewrites it later.
2. Write the report: `uv run python -m explorer_db_builder.change_report` with the base and head
   directories, the promoted ecosystems, and an output file under `$RUNNER_TEMP`.

A failure in either step does not stop the run. The pull request still opens, and its body says in
one line that the change report could not be built, with a link to the run. Main's pin moves only
when a nightly pull request merges, so a report that cannot read main's data would otherwise fail
every night and hold back data that is fine.

"Commit and push changes" then writes the header to a file, appends the report, and passes the file
to `gh pr create` and `gh pr edit` with `--body-file`, as the missing-display-name step in the same
workflow already does.

There is no rehearsal on the fork. `fetch-database.ts` downloads only from the upstream repository,
so a fork run would need a fork whose `main` pins nothing of its own, and its publish step would
leave releases there to clean up. A mistake in the new steps costs one report, not the run; the
first nightly after the merge is the check.

## Checking the report against the diff

From the merge until the flip, every nightly pull request carries both the report and the file diff.
The reviewer compares them; a difference is a bug, fixed in a follow-up pull request. The exception
is drift: until the flip the committed tree can differ from the pin (as in #1590 below), and then
the two disagree without a bug, in either direction. The report shows changes the diff lacks, or,
when the build puts the committed tree back to the pin, the diff shows changes while the report says
the ecosystem is unchanged. The gate in [`NEXT-STEPS.md`](./NEXT-STEPS.md) is met when at least
three nightly pull requests after the merge, with data changes and one of them adding an upstream
version, have matched their diffs. They are recorded here:

| Pull request | Date       | Ecosystems changed | Matches the diff                                                                             |
| ------------ | ---------- | ------------------ | -------------------------------------------------------------------------------------------- |
| #1652        | 2026-12-22 | `javascript`       | yes: `browser-instrumentation` changed, one file added, one removed and `index.json` changed |

## Testing before merge

- Unit tests over small trees built in `tmp_path`, for each of the three layouts: a version added
  and removed; a component removed from the latest version; a new latest that drops a component the
  old latest had; an older version rewritten; a package entry changed outside `releases`; a
  non-content-addressed file removed; a new ecosystem; no change; a report cut to fit the limit.
- The module run over three past nightly pull requests, compared with their file diffs:
  - [#1558](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1558), which
    adds `collector` 0.167.0 and three `javascript` releases;
  - [#1590](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1590), which
    adds no version, only rewrites;
  - [#1629](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1629), which
    adds `javascript` and `python` releases.

  Base and head come from the manifest at each pull request's parent and at its merge commit,
  extracted with `git show <commit>:ecosystem-explorer/public/data-manifest.json` and passed to
  `fetch-database.ts --manifest`. Releases are never deleted, so every pin is still downloadable.
  The results are recorded here before merge; they do not count toward the gate.

Run on 2026-12-19:

| Pull request | Ecosystems changed                      | Matches the diff                                                                                                                 |
| ------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| #1558        | `collector`, `javascript`               | yes: `collector` 0.167.0 and three `javascript` releases added, 106 files added and 4 changed                                    |
| #1590        | `configuration`, `javascript`, `python` | yes for `javascript` and `python`; the report also shows the three `configuration/starters/` files, which the file diff does not |
| #1629        | `javascript`, `python`                  | yes: 51 releases added in each, 53 files added and 2 changed, `display_name` changed for every `python` package                  |

The `configuration` row of #1590 is the drift window described in "What later phases must carry" in
[`NEXT-STEPS.md`](./NEXT-STEPS.md).
[#1477](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/pull/1477) committed the
starters straight to `main` on 2026-12-14, while the manifest still pinned
`data-configuration-ff3eb0ebf3a6`, which has none. They reached a release only with #1590, so the
report, which compares releases, shows them there, and the file diff, which compares commits, does
not. After the flip a pull request cannot commit data, so the two cannot disagree this way.

## Tasks

1. `change_report.py` and its tests.
2. The two workflow steps and the body built from a file.
3. The run over the three past nightly pull requests, recorded here.
4. Mark 3c merged in [`NEXT-STEPS.md`](./NEXT-STEPS.md) and [`_index.md`](./_index.md), and add to
   phase 4's obligations that `diff_build_pr.py` and its skill read git and must be replaced at the
   flip.

## Acceptance criteria

- The nightly pull request body holds the header and the report, and nothing else.
- The body never exceeds 65,536 characters, and a test proves the cut.
- A failure in the fetch or the report does not stop the run, and the body then says the report
  could not be built.
- The module's tests pass in the builder suite, and the module reads no git, network or environment.
- The three runs over past pull requests match their diffs.

## Left to the builder

- The module's internal structure and names, and the exact Markdown layout.
- Step names in the workflow.
