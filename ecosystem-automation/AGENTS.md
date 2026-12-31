# AGENTS.md — ecosystem-automation

Python pipelines that watch upstream OpenTelemetry projects and write versioned metadata into
`ecosystem-registry/`.

- `collector-watcher/` — Collector core/contrib components
- `java-instrumentation-watcher/` — Java agent instrumentations
- `java-contrib-watcher/` — Java contrib component metadata
- `dotnet-instrumentation-watcher/` — .NET automatic instrumentation components
- `js-instrumentation-watcher/` — JavaScript (js-contrib) instrumentations
- `python-instrumentation-watcher/` — Python (python-contrib) instrumentations
- `golang-instrumentation-watcher/` — Go instrumentations. A Go module, not part of the `uv`
  workspace; see its README for commands
- `configuration-watcher/` — Declarative configuration schema
- `conformance-watcher/` — Semantic-convention conformance reports
- `explorer-db-builder/` — Builds the content-addressed database the frontend reads
- `semconv-timeline-watcher/` — Proposes semantic-convention timeline candidates for review (see its
  README; it never writes `timeline.json`)
- `v1-registry-sync/` — Compares the collector registry against the upstream v1 registry
- `watcher-common/` — Shared base classes for inventory and version detection
  (`watcher-common/src/watcher_common/`)

Python 3.11+, managed with `uv` (workspace at the repo root). Linter and formatter: Ruff. Tests:
pytest.

## Commands

Run from the repository root:

- `uv sync` — Install workspace dependencies
- `uv run pytest ecosystem-automation/` — Run the test suite
- `uv run pytest ecosystem-automation/<pkg>/tests/test_x.py::test_y` — Run a single test
- `uv run ruff check ecosystem-automation/` — Lint
- `uv run ruff format ecosystem-automation/` — Format
- `uv run collector-watcher` / `uv run java-instrumentation-watcher` / `uv run java-contrib-watcher`
  / `uv run dotnet-instrumentation-watcher` / `uv run js-instrumentation-watcher` /
  `uv run python-instrumentation-watcher` / `uv run configuration-watcher` /
  `uv run conformance-watcher` / `uv run explorer-db-builder` / `uv run v1-registry-sync` — Run a
  watcher or tool

Nightly CI invokes the watchers directly via these console scripts. The `collector-watcher` and
`configuration-watcher` also expose a `backfill` mode (`--backfill`) for re-extracting existing
versions after a schema change.

## Watcher contract

Most watchers build on the shared base classes in `watcher-common/src/watcher_common/`
(`BaseInventoryManager`, `PackageInventoryManager`, `BaseRepositoryManager`, `VersionDetector`). The
exceptions: `collector-watcher` has its own `InventoryManager` and shares only the repository
manager, version detector and README store; `conformance-watcher` uses only the shared HTTP session;
`semconv-timeline-watcher` uses the repository manager and HTTP session but keeps no versioned
inventory; `golang-instrumentation-watcher` is written in Go and shares no code. Two non-negotiable
rules for every watcher that writes versions:

- **Idempotency.** Always check whether a version is already in the inventory before processing it.
  Without this, nightly runs re-process every version and produce noisy diffs.
- **Inventory layout.** Versions are written under
  `ecosystem-registry/{ecosystem}/[{distribution}/]v{version}/`, using semantic versioning. The
  `{distribution}` segment applies only where an ecosystem ships multiple distributions: collector
  (`collector/{core,contrib}/v…`) and Java (`java/javaagent/v…`). The collector's `otlp`, `k8s`,
  `prometheus` and `ebpf-profiler` distributions are the exception within collector: each version
  holds only a `manifest.yaml` naming the core/contrib components that distribution ships (from
  opentelemetry-collector-releases), not copies of component metadata. `lambda` is keyed by the
  Lambda layer version, not the Collector version, and holds both a `manifest.yaml` and metadata for
  the Lambda-only components. Configuration (`configuration/v…`) and .NET (`dotnet/v…`) have no
  distribution segment. JavaScript and Python are exceptions to the per-version-directory rule:
  js-contrib and python-contrib packages version independently (Python via a hybrid
  lockstep/independent model — see `projects/135-python-instrumentation/02-schema-design.md`), so
  they are written per package as a single file — `javascript/{package-name}/v{version}.yaml` /
  `python/{package-name}/v{version}.yaml` — rather than an aggregated per-version directory.
  Conformance reports (`conformance/`) are the exception to semantic versioning: upstream reports
  represent publication commits rather than semver releases. They are stored in place under
  `ecosystem-registry/conformance/` (`report.json` and `source.yaml`), with Git history recording
  each imported version.

## Schema discipline

Output written to the registry is consumed by `explorer-db-builder` and the frontend. Old registry
files are committed to Git and immutable. Breaking the schema breaks history.

- **No timestamps in output.** Output must be deterministic so the same input produces the same
  content hash.
- **Stable ordering.** Arrays must be sorted by a stable key. Different ordering busts the
  content-addressed cache.
- **Aggregated YAML per component type per version.** All expected files must be present for a
  version, even if empty. Partial writes leave the registry in an inconsistent state that persists
  in Git history.
- **Schema evolution is versioned, not in place.** When an input format changes, register a new
  version-specific parser instead of mutating existing ones. Adding a required output field requires
  re-extracting all historical versions.

## API clients and rate limits

The Java watcher fetches metadata from GitHub with retry/backoff and timeout configured. In CI it
requires the `GITHUB_TOKEN` env var; locally, set it in your shell to avoid hitting unauthenticated
rate limits during testing. The collector and configuration watchers operate on local Git clones and
have no API limits.

## Testing

Tests must not hit real external APIs (sandboxed CI will fail). Use existing fixtures and mocked
clients. After changing anything in `watcher-common`, run the full suite, not just the watcher you
were editing.

## Footguns

- `semconv-timeline-watcher` keeps two different marks apart: `reviewedThrough` in `timeline.json`
  (accepted coverage, moved only by a maintainer's merged change) and the processing `cursor` in its
  state (never past a pending revision). Do not derive one from the other, and never let the watcher
  write the accepted file.

- Skipping the version-existence check causes nightly re-processing and large noisy PRs.
- Manually deleting a version directory shifts the deprecation baseline for the collector watcher
  and produces false-positive deprecations on the next sync. Use the watcher's helpers instead.
- The `explorer-db-builder` output directories
  (`public/data/{javaagent,configuration,collector,javascript,python}/`) are builder-owned:
  `--clean` `rmtree`s them, so a curated file committed inside one disappears on the next clean run
  (#882). Put hand-maintained frontend data in a sibling directory instead; the builder README's
  Methodology section lists them. A new pipeline's output directory is builder-owned and belongs in
  the list above.

## Before finishing

Run before submitting changes:

- `uv run ruff check ecosystem-automation/`
- `uv run ruff format --check ecosystem-automation/`
- `uv run pytest ecosystem-automation/<changed-pkg>/` (or the full suite if `watcher-common/`
  changed)
