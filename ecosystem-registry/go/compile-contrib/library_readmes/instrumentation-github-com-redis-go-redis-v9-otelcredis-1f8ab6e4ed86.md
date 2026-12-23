# go-redis v9 instrumentation

Compile-time OpenTelemetry instrumentation for
[`github.com/redis/go-redis/v9`](https://github.com/redis/go-redis).

## Supported versions

The constructor rules target go-redis v9. Integration tests cover v9.8.0 and
the version pinned by the [Redis test app](../../../../../../test/apps/redisclient/go.mod).
Two client methods have rules for versions that need help carrying over their hooks.

| Client method | Versions with a dedicated rule |
| --- | --- |
| `(*redis.Client).Conn` | v9.0.0 through versions before v9.9.0 |
| `(*redis.Client).WithTimeout` | v9.16.0 through versions before v9.23.1 |

## What is instrumented

Clients created with `redis.NewClient` or `redis.NewFailoverClient` trace
commands and pipelines. `redis.NewSentinelClient` traces Sentinel commands.
Ring and Cluster clients trace operations on node clients created through
`redis.NewClient`. Coverage with a custom node factory depends on how it
constructs those clients.

Connection dialing, Pub/Sub subscriptions, and Pub/Sub message delivery bypass
command and pipeline tracing. Publishing with `Publish` uses the command hook.

## Telemetry

The hooks emit one `CLIENT` span for each command or pipeline handled by a node
client. A Ring or Cluster pipeline that spans multiple nodes emits one span per
node. The span name and `db.operation.name` use the command's full name, or
`pipeline` for a pipeline.

Spans set `db.system.name` to `redis`. `server.address` and `server.port`
describe the configured endpoint when available, with `network.transport=tcp`.
A client on a Unix socket reports `network.transport=unix` and the socket path
as `server.address`, without `server.port`. Clients created through
`redis.NewFailoverClient` omit `server.address` and `server.port` because the
endpoint serving a command can change.

`db.query.text` records the command name, generally preserves its first key, and
redacts later values. It redacts AUTH and HELLO credentials and EVAL script
contents. Unredacted arguments are capped at 256 bytes before the truncation
marker. Pipelines summarize up to the first ten command names. Spans record
command errors other than `redis.Nil` and redact argument values echoed in
unknown-command errors. If a pipeline returns `redis.Nil`, its span still
records the first command failure other than `redis.Nil`. The error returned
to the caller is unchanged.

This instrumentation currently emits traces only. Tracing begins once the
OpenTelemetry runtime is ready, so commands issued earlier during package
initialization run without spans. See the
[Weaver schema](../../../../../../schemas/otelc-contrib/groups/redis.yaml) for
the emitted attributes.

## Enable or disable

Redis is enabled by default under the key `REDIS` (case-insensitive). Add `redis` to
`OTEL_GO_ENABLED_INSTRUMENTATIONS` when using an allowlist, or add it to
`OTEL_GO_DISABLED_INSTRUMENTATIONS` to disable Redis instrumentation. The
disable list takes precedence. `OTEL_SDK_DISABLED=true` also disables Redis
instrumentation.
