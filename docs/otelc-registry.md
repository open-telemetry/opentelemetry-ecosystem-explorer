# `otelc` registry architecture

The `otelc` CLI reads instrumentation metadata from a static registry of signed JSON files, one
payload per repository release. Keeping each release in a single signed file lets `otelc` cache
releases locally and verify them with Cosign/Sigstore before injecting instrumentation at compile
time.

## Output layout

The builder writes artifacts to:

```text
ecosystem-explorer/public/data/otelc/v1/
├── catalog.json                                     # Release index grouped by repository
├── catalog.json.sigstore.json                       # Cosign bundle for catalog.json
└── releases/
    ├── registry-<registry_hash>.json                # Instrumentations for a release
    └── registry-<registry_hash>.json.sigstore.json  # Cosign bundle for the release file
```

### `catalog.json`

`catalog.json` lists every non-`-SNAPSHOT` release grouped by repository. Each release entry records
`min_go_version` and `min_otelc_version`, which are the highest `go_min_version` and
`otelc_min_version` values across that release's instrumentations (or `""` when unconstrained).
`otelc` checks those fields to pick the newest release compatible with its own version and the
project's Go version for each repository.

Hosts should serve `catalog.json` with a short TTL (such as `Cache-Control: public, max-age=60`) so
clients see new releases quickly.

```json
{
  "schema_version": 1,
  "repositories": [
    {
      "name": "opentelemetry-go-compile-contrib",
      "releases": [
        {
          "version": "v0.3.0",
          "registry_hash": "a1b2c3d4e5f6",
          "is_latest": true,
          "min_otelc_version": "v0.2.0",
          "min_go_version": "1.22"
        }
      ]
    }
  ]
}
```

### `registry-<registry_hash>.json`

Each release file holds every instrumentation from that release whose `installation.methods`
includes `"automatic"`. Because the filename includes the content hash, hosts can serve these files
with immutable caching (`Cache-Control: public, max-age=31536000, immutable`).

The builder copies a fixed allowlist of fields from `instrumentation.yaml`: `name`, `module`,
`target_module`, `go_min_version`, `otelc_min_version`, `display_name`, `description`, `group`, and
`stability`. If `target_module` is omitted, `otelc` applies the instrumentation to every build.
`display_name`, `description`, `group`, and `stability` support CLI search and inspection commands.

```json
{
  "schema_version": 1,
  "registry_hash": "a1b2c3d4e5f6",
  "instrumentations": [
    {
      "name": "instrumentation-net-http-otelchttp-client",
      "display_name": "net/http Client",
      "description": "Instrumentation for net/http client",
      "target_module": "net/http",
      "group": "net/http",
      "module": {
        "path": "go.opentelemetry.io/otelc-contrib/instrumentation/net/http/otelchttp/client",
        "version": "v0.60.0"
      },
      "go_min_version": "1.22",
      "otelc_min_version": "v0.1.0",
      "stability": "stable"
    }
  ]
}
```

## Content hashing

The builder computes `registry_hash` from the payload without the `registry_hash` field
(`{"schema_version": <int>, "instrumentations": [...]}`). It serializes that object to compact UTF-8
JSON with sorted keys and takes the first 12 hex characters of the SHA-256 digest.

Putting the hash in the filename (`registry-<registry_hash>.json`) deduplicates releases whose
automatic instrumentations did not change. `otelc` uses `registry_hash` for caching and lookup, and
verifies file integrity against the Cosign signature over the raw file bytes.

## How `otelc` resolves the registry

1. Download `catalog.json` and `catalog.json.sigstore.json`, then verify the Sigstore bundle. For
   each repository, pick the latest release compatible with `min_otelc_version` and `min_go_version`
   and read its `registry_hash`. Validate that `registry_hash` is exactly 12 lowercase hex
   characters before using it in URLs or cache paths.
2. Look up each `registry-<registry_hash>.json` in `otelc`'s local cache.
3. For any hash missing from the cache, download `registry-<registry_hash>.json` and its
   `.sigstore.json` bundle, verify the signature, and assert that `payload.registry_hash` in the
   downloaded JSON equals the expected `registry_hash` from `catalog.json` before writing it to the
   cache.
4. Inspect the project's imported packages (e.g., via `go list`) and match them against
   `target_module` across the verified registry files. Entries without `target_module` apply to
   every build.

If downloading or verifying `catalog.json` or a release file fails, `otelc` discards the unverified
payload, logs a warning, and keeps any repositories that resolved. `otelc` bundles a fallback copy
of `opentelemetry-go-compile-contrib` and uses it when that repository cannot be loaded from the
remote registry. Other repositories have no bundled fallback.

## Signing and verification

`.github/workflows/build-otelc-registry.yml` signs `catalog.json` and each
`registry-<registry_hash>.json` with Cosign using GitHub OIDC (`id-token: write`). The workflow only
runs signing on `refs/heads/main` in `open-telemetry/opentelemetry-ecosystem-explorer`, and
`CODEOWNERS` requires review on changes to the workflow, builder, and published registry files.

```bash
cosign sign-blob --yes \
  --bundle "<file>.sigstore.json" \
  "<file>"
```

Clients verify each `.sigstore.json` bundle against the GitHub Actions OIDC issuer and this
workflow's identity on `refs/heads/main`.

Because `sign-blob` signs file contents without the filename, every file signed by this workflow
shares the same signing identity. After verifying a release file's bundle, `otelc` must also check
that its `registry_hash` field matches the hash from `catalog.json`, so an attacker cannot swap in
an older validly signed file.

Signing `catalog.json` catches edits and deleted entries. Because an attacker could still replay an
older signed catalog, a client that wants rollback protection can reject any catalog with a signing
timestamp older than its cached or bundled copy.

## Versioning and deprecation

Upstream Go repositories release on separate schedules, so `catalog.json` tracks each repository on
its own and `otelc` resolves them one by one.

The registry path carries a schema version (`/otelc/v1/`). Adding optional fields does not bump the
schema version, and `otelc` ignores fields it does not recognize. Breaking changes bump
`SCHEMA_VERSION` and write to a new directory such as `/otelc/v2/`. That includes renaming fields,
changing types or semantics in either file, or changing the signing workflow's OIDC identity (for
example, renaming `build-otelc-registry.yml`).

When a new schema version ships, the builder stops updating the old directory, which stays hosted
for a grace period (for example, 12 months) so older `otelc` binaries keep working without new
updates. After the grace period ends, maintainers delete the old directory. If fetching
`catalog.json` returns `404 Not Found`, `otelc` logs a warning asking the user to upgrade and falls
back to its bundled `opentelemetry-go-compile-contrib` registry.
