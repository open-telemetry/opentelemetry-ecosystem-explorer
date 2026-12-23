# jackc/pgx v5 instrumentation

Compile-time OpenTelemetry instrumentation for [`github.com/jackc/pgx/v5`](https://github.com/jackc/pgx).

## Overview

This module provides compile-time auto-instrumentation for applications using the native `pgx/v5` PostgreSQL driver and connection pool (`pgxpool`). It automatically intercepts connection and pool initialization to inject OpenTelemetry tracers without requiring code modifications or manual middleware configuration.

### Hooked Functions

| Target | Hook Point | Description |
| --- | --- | --- |
| `github.com/jackc/pgx/v5.connect` | Before | Injects tracer into `*pgx.ConnConfig` before connection construction (covers `pgx.Connect`, `pgx.ConnectConfig`, `pgx.ConnectWithOptions`, and all `pgxpool` connections) |

If user code already configures a custom `pgx.QueryTracer`, the instrumentation preserves it by chaining invocations so that all tracers run seamlessly.

## Telemetry Spans & Semantic Conventions

Traces conform to OpenTelemetry Database Semantic Conventions (`semconv/v1.37.0`):

| Scope | Span Name | Key Attributes |
| --- | --- | --- |
| Query | `{operation} {db.namespace}` (or `{db.namespace}` / `postgresql` if operation is empty) | `db.system.name: "postgresql"`, `db.query.text`, `db.operation.name`, `db.namespace`, `network.transport`, `server.address`, `server.port` |
| Batch | `BATCH {db.namespace}` | `db.system.name: "postgresql"`, `db.operation.name: "BATCH"`, `db.namespace`, `network.transport`, `server.address`, `server.port` |
| CopyFrom | `COPY {table}` (or `COPY {db.namespace}` if table is empty) | `db.system.name: "postgresql"`, `db.operation.name: "COPY"`, `db.collection.name` (table), `db.namespace`, `network.transport`, `server.address`, `server.port` |
| Prepare | `PREPARE {db.namespace}` | `db.system.name: "postgresql"`, `db.operation.name: "PREPARE"`, `db.query.text` (sanitized SQL statement), `db.namespace`, `network.transport`, `server.address`, `server.port` |

On errors, the span records the error event, sets `error.type` and `db.response.status_code` (PostgreSQL `SQLSTATE` when a `*pgconn.PgError` is returned, or `error.type: "_OTHER"` otherwise), and sets span status to `Error` with the error description.

## Metrics

Every query, batch, copy from and prepare operation records `db.client.operation.duration`, a histogram in seconds with the bucket boundaries the database semantic conventions recommend (`0.001` to `10`). It is recorded whether or not the span is sampled, so latency percentiles do not depend on the trace sampler, and each measurement covers the same time as the operation's span.

The attributes are those of the span without `db.query.text`, `db.collection.name` and `network.transport`, to keep the cardinality bounded: `db.system.name`, `db.operation.name`, and when known `db.namespace`, `server.address` and `server.port`. A failed operation adds `error.type` and `db.response.status_code`, set as on the span, and `pgx.ErrNoRows` is not treated as a failure. A batch is measured once, and counts as failed when one of its queries failed. Like the span, its `error.type` and `db.response.status_code` are those of the last error: the batch's own error if it ended with one, otherwise the last query that failed.

Operations made through `database/sql` with `pgx/v5/stdlib` are measured by the `database/sql` instrumentation instead, so they are not counted twice.

### Query Sanitization

By default, literal values (single-quoted strings, dollar-quoted strings, and numeric literals) in queries are replaced with `?` to prevent exporting sensitive data (such as passwords or personal identifiable information) in telemetry spans. Positional parameter placeholders (e.g. `$1`, `$2`) are preserved.

To capture raw, unsanitized query text verbatim, set:
```bash
export OTEL_GO_INSTRUMENTATION_PGX_RAW_QUERY=true
```

## Enable / Disable

```bash
export OTEL_GO_ENABLED_INSTRUMENTATIONS=pgx   # allow-list mode
export OTEL_GO_DISABLED_INSTRUMENTATIONS=pgx  # disable only this library
```

Instrumentation key: `PGX` (case-insensitive).

## Supported Versions

- Module: `github.com/jackc/pgx/v5`
- Minimum bound: **v5.0.0**

## Tests

```bash
go test -v ./instrumentation/github.com/jackc/pgx/v5/otelcpgx/...
```
