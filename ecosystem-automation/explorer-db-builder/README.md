# Explorer Database Builder

Automation tool for converting registry data into a content addressed database.

## Methodology

On a nightly basis, the tool regenerates data based on the latest registry entries. It runs one
pipeline per ecosystem listed in `ECOSYSTEMS` (`src/explorer_db_builder/ecosystems.py`):
`collector`, `configuration`, `javaagent`, `javascript`, and `python`. Each writes into its own
directory under `ecosystem-explorer/public/data/`.

Those directories are owned **entirely** by this tool. A `--clean` build `rmtree`s each one before
rebuilding, so any hand-maintained file placed inside them is deleted without warning — this is what
silently removed the curated `javaagent/announcements.json` in #882. Curated content that the
frontend fetches must live in a sibling directory the builder never writes to. Today those are
`public/data/announcements/` and `public/data/activity/` (a v1 stub that a generated feed is
expected to replace).

The output file structure looks like:

```bash
ecosystem-explorer/
  public/
    data/
      javaagent/
        index.json                  # Lightweight index for javaagent (browsing/search)
        versions-index.json         # List of available javaagent versions
        global-configurations.json  # Aggregated, deduplicated config options across all versions
        ecosystem-stats.json        # Component and version counts
        versions/
          2.28.0-index.json         # Version manifest: {component-id: content-hash}
          ...
        instrumentations/
          aws-sdk-1.11/
            aws-sdk-1.11-48c8b39bee75.json
          ...
        markdown/
          aws-sdk-1.11-48c8b39bee75.md      # READMEs, named by the hash of the upstream file
          ...
        bundles/
          2.28.0-<hash>.json        # Slim entries for every instrumentation, for the list view
          ...
      configuration/
        versions-index.json         # List of available configuration schema versions
        versions/                    # Per-version schema manifests
        starters/                    # Per-version builder starter templates, from upstream's
                                     # examples/otel-getting-started.yaml
      collector/
        index.json                  # Lightweight index for collector components
        deprecations-index.json     # Removed components pointing to their last-version data
        versions-index.json         # List of available collector versions
        ecosystem-stats.json        # Component and version counts
        versions/                    # Per-version manifests: {component-id: content-hash}
        components/                  # Content-addressed component data
          core-otlpreceiver/
            core-otlpreceiver-<hash>.json
          ...
        markdown/                    # READMEs, flat, as for javaagent
        bundles/                     # One slim bundle per version, as for javaagent
      javascript/
        index.json                  # Every package, its releases, and the hash each release uses
        packages/                    # Content-addressed package metadata, shared across releases
          instrumentation-express/
            instrumentation-express-<hash>.json
          ...
        conformance/                 # Content-addressed conformance results, for packages that
                                     # appear in the imported conformance report
      python/
        index.json                  # Every package, its releases, and the hash each release uses
        packages/                    # Content-addressed package metadata, shared across releases
          opentelemetry-instrumentation-flask/
            opentelemetry-instrumentation-flask-<hash>.json
          ...
```

js-contrib packages version independently, so `javascript/` has no `versions-index.json` or
per-version manifests. Package files leave out the version, and most releases only bump it, so
releases with identical metadata hash to the same file. `index.json` maps each release to its hash
and is the only manifest. The published fields are listed in `PACKAGE_FIELDS` in
`javascript_builder.py`.

`python/` has the same shape, built from `ecosystem-registry/python/`. Both ecosystems share one
writer (`package_index_database_writer.py`) and one build loop (`package_index_builder.py`). Each
ecosystem's builder only supplies its published fields, its index entry shape and how its versions
sort. python-contrib releases use PEP 440 versions such as `0.66b2`, which `semantic_version` cannot
parse, so releases are ordered with `packaging.version` and the registry's own version strings are
kept in `index.json`. Every release is listed, prereleases included, because every published
python-contrib version so far is a beta. `supports_metrics` and `semantic_convention_status` are
published exactly as the registry has them: `null` means upstream does not say, and is never turned
into `false`. `index.json` always has a `display_name`: it falls back to the package name for a
release that has none, such as one extracted before the field existed. It also lists
`instrumented_libraries`, the names of the libraries a package instruments (from both `instruments`
and `instruments-any`, sorted, without duplicates), so the list page can search and filter on them
without fetching every package file. It is `[]` for a package that instruments no library. Version
ranges stay in the package file. The published fields are listed in `PACKAGE_FIELDS` in
`python_builder.py`.

## Usage

From the repository root:

```bash
# Build the database (incremental - reuses existing content-addressed files)
uv run explorer-db-builder

# Clean and rebuild the database from scratch
uv run explorer-db-builder --clean

# Build a single ecosystem pipeline (default: all)
uv run explorer-db-builder --ecosystem collector

# Build without Weaver, leaving out semantic convention compliance
uv run explorer-db-builder --skip-semconv

# Also write one reproducible archive per ecosystem, plus archive-plan.json
uv run explorer-db-builder --clean --emit-archives ./archives
```

`--ecosystem` accepts any name in `ECOSYSTEMS`, or `all` (the default). The nightly workflow always
builds every ecosystem from clean, because incremental mode reads back its own previous output and
cannot notice that a file it wrote earlier no longer hashes to its own name.

The `javaagent` pipeline marks telemetry that complies with the semantic conventions, using
`weaver registry resolve` to load each conventions version. This needs network access and
[Weaver](https://github.com/open-telemetry/weaver) on `PATH`, at the version pinned in
`versions.env`. If the conventions cannot be resolved, the build fails. `--skip-semconv` leaves the
compliance data out, for local builds without Weaver.

`--emit-archives DIR` requires `--ecosystem all`, because the plan it writes describes every
ecosystem and a single-pipeline build would pin digests for trees it did not produce. It packs each
ecosystem directory into a byte-reproducible `DIR/<ecosystem>.tar.gz` and writes
`DIR/archive-plan.json` beside them, recording each ecosystem's content digest, the digest of the
same directory before the build cleaned it, the release tag that digest implies, the asset name, and
whether it differs from the digest pinned in `ecosystem-explorer/public/data-manifest.json`. That
digest comparison is what lets the workflow skip republishing unchanged data; the archive bytes play
no part in it. The archives are byte-reproducible for a different reason, so that rebuilding the
same registry state does not churn an already published asset.

The manifest itself is written separately, once a release exists, because it records the published
asset's checksum rather than the bytes a given run happened to compress:

```bash
uv run python -m explorer_db_builder.data_manifest \
  --ecosystem collector --release-tag data-collector-<digest> \
  --content-digest <64 hex> --archive-sha256 <64 hex> --registry-commit <sha>
```

## Development

See the parent [ecosystem-automation README](../README.md) for setup and testing instructions.

### Running Tests

```bash
# From repository root
uv run pytest ecosystem-automation/explorer-db-builder/tests --cov=explorer_db_builder
```
