# MongoDB Go driver v1 instrumentation

Compile-time instrumentation for `go.mongodb.org/mongo-driver` v1. The
[hook module](go.mod) requires v1.17.10, the version exercised by the
[integration test app](../../../../../test/apps/mongoclient/go.mod). The rule
has no version selector. Use the [v2 module](../../v2/mongo/otelcmongo) for
applications importing `go.mongodb.org/mongo-driver/v2`.

## Coverage

Otelc hooks `mongo.NewClient`. Calls to `mongo.Connect` also use this hook
because they call `NewClient`. The hook adds the upstream OpenTelemetry
command monitor and preserves the application's effective command monitor.
For each command event, the application callback runs first. Server discovery
and connection pool events are outside this hook's coverage. An application
that also attaches `otelmongo.NewMonitor()` can produce duplicate spans.

The hook creates the monitor on the first command callback after the
instrumentation runtime is ready. Commands started before the OpenTelemetry
tracer provider is installed can go untraced. A client created during package
initialization can trace later commands once a provider is installed.

With automatic client-side field level encryption, an internal client can
inherit the outer client's monitor and also pass through `mongo.NewClient`,
which can attach a second monitor.

## Telemetry

The monitor traces MongoDB commands. The default span attributes include
`db.system.name`, `db.operation.name`, `db.namespace`,
`network.peer.address`, `network.peer.port`, and `network.transport`.
The span name is `<collection>.<command>` when the monitor can extract a
collection from the first BSON command field, and `<command>` otherwise. The
monitor adds `db.collection.name` when it extracts a collection. Failures set
the span status to error with the driver's error message.

`network.peer.address` includes the port. The monitor reports `tcp` as the
transport and falls back to port 27017 if the connection ID has no parseable
port, including for Unix sockets.

Set `OTEL_SEMCONV_STABILITY_OPT_IN=database/dup` to also emit the legacy
database and network attributes. The monitor reads this setting when it is
created. Command text capture is disabled. This module emits traces only.
See the [Weaver contract](../../../../../schemas/otelc-contrib/groups/mongo.yaml)
for the attribute list.

## Enable or disable

The hook checks enablement at client construction. It is enabled by default
and uses the case-insensitive key `MONGODB`, independent of v2's `MONGODB_V2`.
Include `mongodb` in `OTEL_GO_ENABLED_INSTRUMENTATIONS` when using an
allowlist, or add it to `OTEL_GO_DISABLED_INSTRUMENTATIONS` to disable this
module. The disable list takes precedence. `OTEL_SDK_DISABLED=true` disables
the hook regardless of either list.
