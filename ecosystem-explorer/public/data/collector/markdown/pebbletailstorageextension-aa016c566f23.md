# Pebble Tail Storage Extension

The Pebble Tail Storage Extension stores pending trace data on local disk for the
Tail Sampling processor.

This extension is intended to be used with the Tail Sampling processor `tail_storage`
setting and is useful when in-memory pending-trace state would otherwise be too large.

## Limitations

Persistence across collector restarts is **not yet supported**. The extension
drops all data in the Pebble database in `directory` on startup. This is a temporary
measure while the on-disk schema is under heavy development; operators should
treat the directory as ephemeral.

## Configuration

- `directory` (required): directory used to store Pebble DB files.
- `max_storage_size_mib` (optional): maximum on-disk size observed for the Pebble tail
  store. The limit is best-effort because Pebble may perform filesystem operations
  asynchronously. After the last periodic size observation exceeds the limit, new
  appends fail. `0` keeps the existing unlimited behavior.

The size limit protects normal runtime disk usage for this extension. It does not make
the storage durable across restarts. Startup still clears any existing Pebble database.

## Example

The following example uses the `span-ingest` sampling strategy with a decision
cache and Pebble tail storage. The `span-ingest` strategy evaluates each
incoming span batch immediately on ingest, which avoids accumulating complete
traces in memory before making a decision. Combined with `tail_storage`, spans
for traces that are still pending a decision are written to disk rather than
held in memory, keeping collector memory usage bounded under high load.

The `decision_cache` keeps a record of already-decided trace IDs so that late
spans for sampled or dropped traces are handled correctly without re-evaluating
policies.

```yaml
extensions:
  pebble_tail_storage:
    directory: /var/lib/otelcol/pebble-tail-storage
    max_storage_size_mib: 10240

receivers:
  otlp:
    protocols:
      grpc:

exporters:
  debug:

processors:
  tail_sampling:
    sampling_strategy: span-ingest
    decision_wait: 2m
    num_traces: 50000
    expected_new_traces_per_sec: 1000
    tail_storage: pebble_tail_storage
    decision_cache:
      sampled_cache_size: 100000
      non_sampled_cache_size: 100000
    policies:
      - name: errors
        type: status_code
        status_code:
          status_codes: [ERROR]

service:
  extensions: [pebble_tail_storage]
  pipelines:
    traces:
      receivers: [otlp]
      processors: [tail_sampling]
      exporters: [debug]
```

## Feature Gate

Tail storage support in Tail Sampling is guarded by:

`processor.tailsamplingprocessor.tailstorageextension`

Enable it when running the collector:

```sh
otelcol-contrib --feature-gates=+processor.tailsamplingprocessor.tailstorageextension
```
