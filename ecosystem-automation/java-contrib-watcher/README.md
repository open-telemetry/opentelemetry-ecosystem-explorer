# Java Contrib Watcher

Collects versioned component metadata from the OpenTelemetry Java Contrib repository and writes it
to `ecosystem-registry/java/contrib/`.

Each nightly run checks the latest published release. Existing registry versions are skipped. For a
new release, the watcher finds every `metadata.yaml` file at that tag, parses the component records,
sorts them by `name`, and writes `v{version}/components.yaml`. Releases without component metadata
are left untracked, so the registry stays empty until a release includes the new metadata files.

Run from the repository root:

```bash
uv run java-contrib-watcher
```

Use a different output directory with `--inventory-dir`, or set `GITHUB_TOKEN` to raise the
unauthenticated GitHub API rate limit.

Run the tests with:

```bash
uv run pytest ecosystem-automation/java-contrib-watcher/tests/
```
