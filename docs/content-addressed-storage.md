# Content-Addressed Storage

Raw registry data is transformed into individual JSON files named by content hash, enabling
automatic deduplication and efficient caching.

## Purpose

Transform raw registry data to optimize for:

- **Fast Web Access**: Small individual files load faster than large aggregated files
- **Efficient Caching**: Immutable content-addressed files can be cached indefinitely
- **Automatic Deduplication**: Identical content across versions shares the same file
- **Version Comparison**: Easy to identify what changed by comparing content hashes

## Output Structure

```text
ecosystem-explorer/public/data/
├── javaagent/
│   ├── versions-index.json                    # List of available versions
│   ├── index.json                             # Catalog index for browsing and search
│   ├── versions/
│   │   ├── 2.24.0-index.json                  # Version manifest (ID → hash)
│   │   └── 2.23.0-index.json
│   ├── bundles/
│   │   └── 2.24.0-87ba7d344a07.json           # Every instrumentation of a version, slim
│   ├── instrumentations/
│   │   ├── aws-sdk-2.2/
│   │   │   └── aws-sdk-2.2-cc07cd659de1.json  # Content-addressed file
│   │   ├── spring-boot-3.0/
│   │   │   └── spring-boot-3.0-8f9a2b3c4d5e.json
│   │   └── ...
│   └── markdown/
│       └── aws-sdk-2.2-48c8b39bee75.md        # README, named by the upstream file's hash
├── collector/
│   └── ... (same structure, with components/ in place of instrumentations/)
├── javascript/
│   ├── index.json                             # Every package, its releases and their hashes
│   └── packages/
│       └── instrumentation-express/
│           └── instrumentation-express-9525c2d3265e.json
└── python/
    └── ... (same structure as javascript/)
```

The full list of files each ecosystem publishes is in
[`explorer-db-builder/README.md`](../ecosystem-automation/explorer-db-builder/README.md).

## Content Addressing

### Hash Computation

**Process**:

1. Normalize JSON (sorted keys, no whitespace)
2. Compute SHA-256 hash of normalized content
3. Truncate to first 12 characters
4. Use as filename suffix

### Immutability Guarantee

Hash in filename guarantees immutable content:

- Would allow aggressive CDN caching (`Cache-Control: public, max-age=31536000, immutable`),
  although `netlify.toml` sets no such header for `/data/**` today
- No cache invalidation needed
- Same hash = identical content

This holds for the JSON files, whose hash is computed over the content they hold. README files are
different: they are named by the hash of the upstream README, while the file holds the sanitized
output, so the same name is rewritten with new content whenever the sanitizer changes.

## Key Files

### Versions Index

**Location**: `{ecosystem}/versions-index.json`

**Purpose**: List all available versions

**Example** (`javaagent/versions-index.json`):

```json
{
  "versions": [
    {
      "version": "2.24.0",
      "is_latest": true,
      "bundle_hash": "87ba7d344a07"
    },
    {
      "version": "2.23.0",
      "is_latest": false,
      "bundle_hash": "75df81318953"
    }
  ]
}
```

Caching: `versions-index.json` is updated when new versions are added and should be served with a
short TTL (for example `Cache-Control: public, max-age=60`) so clients quickly observe new versions.
Clients are expected to fetch the current versions index before requesting any specific version
manifests.

### Version Manifest

**Location**: `{ecosystem}/versions/{version}-index.json`

**Purpose**: Map component IDs to content hashes for this version

**Example** (`javaagent/versions/2.24.0-index.json`):

```json
{
  "version": "2.24.0",
  "instrumentations": {
    "aws-sdk-2.2": "cc07cd659de1",
    "spring-boot-3.0": "8f9a2b3c4d5e",
    "http-url-connection": "bc83dcd98c80"
  }
}
```

Caching: Long TTL (doesn't change after version release)

### Component Data Files

**Location**: `{ecosystem}/{component-type}/{id}/{id}-{hash}.json`

**Purpose**: Full metadata for a single component

**Example** (`javaagent/instrumentations/aws-sdk-2.2/aws-sdk-2.2-cc07cd659de1.json`):

```json
{
  "name": "aws-sdk-2.2",
  "display_name": "AWS SDK 2.2",
  "description": "Instrumentation for AWS SDK 2.2+ client library",
  "scope": {
    "name": "io.opentelemetry.aws-sdk-2.2"
  },
  "telemetry": [
    {
      "when": "default",
      "spans": [
        {
          "span_kind": "CLIENT",
          "attributes": [
            {
              "name": "aws.request_id",
              "type": "STRING"
            }
          ]
        }
      ]
    }
  ]
}
```

Caching: content-addressed, so the browser cache fetches it with `immutable: true`, which skips
expiry and the content id check; `netlify.toml` sets no long-lived header for it

### Version Bundle

**Location**: `{ecosystem}/bundles/{version}-{hash}.json` (`javaagent` and `collector`)

**Purpose**: Every component of one version in a single file, so a list page makes one request
instead of one per component. Entries are slim: the fields the list reads, with flags such as
`has_spans` in place of the full `telemetry` array. The per-component files remain the source for
detail pages.

The hash is recorded as `bundle_hash` in `versions-index.json`. Versions with identical content
share a hash but each still has its own file, since the version is part of the name.

Caching: content-addressed, as for component data files

### Catalog Index

**Location**: `{ecosystem}/index.json` (`javaagent` and `collector`)

**Purpose**: One slim entry per component, for browsing and search without choosing a version first.

Caching: fixed name, rewritten by every build; fetched as a mutable file

### Package Index (JavaScript and Python)

**Location**: `{ecosystem}/index.json`, with package files at
`{ecosystem}/packages/{name}/{name}-{hash}.json`

**Purpose**: These packages version independently, so there is no `versions-index.json` and no
per-version manifest. `index.json` lists every package with its releases and the hash each release
uses, and is the only manifest. Package files leave out the version, so releases that differ only in
version share one file.

**Example** (`python/index.json`, one package, fields trimmed):

```json
{
  "name": "opentelemetry-instrumentation-aio-pika",
  "display_name": "Aio-pika",
  "version": "0.67b2",
  "releases": [
    { "version": "0.67b2", "hash": "9525c2d3265e" },
    { "version": "0.67b1", "hash": "0ead4a0d2080" }
  ]
}
```

Caching: `index.json` is mutable; package files are content-addressed

## Data Loading Patterns

**Initial Load**:

1. Fetch `versions-index.json` and determine latest version
2. Fetch `versions/{version}-index.json`
3. Display component list

**Component Detail**:

1. Look up hash in manifest: `"aws-sdk-2.2": "cc07cd659de1"`
2. Fetch `instrumentations/aws-sdk-2.2/aws-sdk-2.2-cc07cd659de1.json`
3. Display component details
