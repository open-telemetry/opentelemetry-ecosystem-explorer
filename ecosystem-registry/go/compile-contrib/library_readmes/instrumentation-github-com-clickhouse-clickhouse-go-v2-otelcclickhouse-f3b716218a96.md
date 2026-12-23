# clickhouse-go v2 instrumentation

Compile-time OpenTelemetry instrumentation for the native API of
[`github.com/ClickHouse/clickhouse-go/v2`](https://github.com/ClickHouse/clickhouse-go).

`clickhouse.Open` returns a `driver.Conn` that does not go through
`database/sql`, so the `database/sql` instrumentation does not see its calls.
This module traces them. Connections opened with `clickhouse.OpenDB` keep using
the `database/sql` instrumentation and are not traced twice.

## What is instrumented

| Call on a native conn                                | Span name                | `db.operation.name`                       |
| ---------------------------------------------------- | ------------------------ | ----------------------------------------- |
| `Query`, `QueryRow`, `Select`, `Exec`, `AsyncInsert` | `{operation} {database}` | first keyword of the query, e.g. `SELECT` |
| `Ping`                                               | `PING {database}`        | `PING`                                    |
| `PrepareBatch`                                       | `{operation} {database}` | first keyword of the query, e.g. `INSERT` |
| `Send` of a batch prepared with `PrepareBatch`       | `{operation} {database}` | first keyword of the query, e.g. `INSERT` |

Every span is a CLIENT span, a child of the span in the call's context, with
`db.system.name=clickhouse`, `db.query.text`, and, when known, `db.namespace`,
`server.address` and `server.port`. The address is recorded only when the conn
has a single address, since with several the hook cannot tell which one served
the call. A failed call records the error, sets the span status to `Error`, and
sets `error.type` and `db.response.status_code` to the server exception code,
or `error.type=_OTHER` when the error did not come from the server.

A batch gets one span when it is sent, whatever the number of rows appended to
it: `Append` is not hooked. The `Send` span is a sibling of the `PrepareBatch`
span, under the context passed to `PrepareBatch`.

`Select` calls `Query` in recent releases; only the `Select` span is recorded.

The span of `Query` ends when `Query` returns, with the first block of the
result, before the caller reads the rows. Reading them gets an INTERNAL span
`rows {operation} {database}`, a child of the `Query` span, from the return of
`Query` to the close of the rows (by `Close`, or by `Next` at the end of the
result), with `db.response.returned_rows`, the number of times `Next` returned
true. When reading fails, for example on a server exception in a later block,
it records the error like a failed call. Rows closed without a call to `Next`
get no rows span; `Select` and `QueryRow` read their rows inside their own
span and get none either.

## Metrics

Every call that gets a client span (`Query`, `QueryRow`, `Select`, `Exec`,
`AsyncInsert`, `Ping`, `PrepareBatch` and batch `Send`) records
`db.client.operation.duration`, a histogram in seconds with the bucket
boundaries the database semantic conventions recommend. It is recorded for
every call, sampled or not, so latency percentiles do not
depend on the trace sampler. Its attributes are those of the span without
`db.query.text`, to keep the cardinality bounded: `db.system.name`,
`db.operation.name`, and when known `db.namespace`, `server.address` and
`server.port`, plus `error.type` and `db.response.status_code` for a failed
call, set as on the span.

Each measurement covers the same time as the span of the call. For `Query`, it
ends when `Query` returns, before the caller reads the rows. For `Select`, it
covers the whole call, reading the rows included; the `Query` that `Select`
makes is not measured again. `PrepareBatch` and the batch's `Send` are measured
separately, like their spans. `Ping` is recorded with `db.operation.name` set to
`PING`.

Not instrumented: `Batch.Flush`, `Batch.Abort`, `QueryFormat`, `InsertFormat`,
and conn lifecycle (`Open`, `Close`).

## Supported versions

`v2.32.0` and later.

## Enable / disable

```bash
export OTEL_GO_ENABLED_INSTRUMENTATIONS=clickhouse   # allow-list mode
export OTEL_GO_DISABLED_INSTRUMENTATIONS=clickhouse  # turn off only this library
```

Instrumentation key: `CLICKHOUSE` (case-insensitive).
