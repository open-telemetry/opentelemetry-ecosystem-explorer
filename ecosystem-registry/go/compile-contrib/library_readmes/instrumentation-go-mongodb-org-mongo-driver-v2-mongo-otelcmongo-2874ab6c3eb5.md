# MongoDB Go driver v2 instrumentation

Compile-time instrumentation for `go.mongodb.org/mongo-driver/v2`. The
[hook module](go.mod) requires v2.10.0, the version exercised by the
[integration test app](../../../../../../test/apps/mongoclient/go.mod). The rule
has no version selector. Use the [v1 module](../../../mongo/otelcmongo) for
applications importing `go.mongodb.org/mongo-driver`.

## Coverage

Otelc hooks `mongo.Connect` to add the upstream OpenTelemetry command monitor.
It preserves the application's effective command monitor. For each command
event, the application callback runs first. Server discovery and connection
pool events are outside this hook's coverage. An application that also
attaches `otelmongo.NewMonitor()` can produce duplicate spans and metrics.

The hook creates the monitor on the first command callback after the
instrumentation runtime is ready. Spans start on the command's start event,
while durations are recorded on completion. A command that starts before the
runtime is ready can still produce a duration if it completes after the
runtime and meter provider are initialized. Clients created during package
initialization can emit telemetry for later commands after the providers
are installed.

With automatic client-side field level encryption, internal clients that
inherit the outer client's options reuse its monitor. Internal clients built
with separate key vault options, and the `mongocryptd` client, bypass
`mongo.Connect`.

## Telemetry

The monitor traces MongoDB commands. Span attributes include
`db.system.name`, `db.operation.name`, `db.namespace`,
`network.peer.address`, `network.peer.port`, and `network.transport`.
The span name is `<collection>.<command>` when the monitor can extract a
collection from the first BSON command field, and `<command>` otherwise. The
monitor adds `db.collection.name` when it extracts a collection. Failures set
the span status to error with the driver's error message.

The peer address contains the host and the port is a separate attribute.
The monitor reports `tcp` as the transport and falls back to port 27017 if
the connection ID has no parseable port, including for Unix sockets.

The monitor records successful and failed command durations in seconds in
the `db.client.operation.duration` histogram. Otelc's SDK setup installs a
meter provider by default. Histogram points include `db.namespace` on
success or `error.type` on failure. Collection names are span attributes
only.

This monitor uses stable attributes regardless of
`OTEL_SEMCONV_STABILITY_OPT_IN`. Command text capture is disabled. See the
[Weaver contract](../../../../../../schemas/otelc-contrib/groups/mongo.yaml) for
the emitted signals and attributes.

## Enable or disable

The hook checks enablement at client construction. It is enabled by default
and uses the case-insensitive key `MONGODB_V2`, independent of v1's `MONGODB`.
Include `mongodb_v2` in `OTEL_GO_ENABLED_INSTRUMENTATIONS` when using an
allowlist, or add it to `OTEL_GO_DISABLED_INSTRUMENTATIONS` to disable this
module. The disable list takes precedence. `OTEL_SDK_DISABLED=true` disables
the hook regardless of either list. When Otelc sets up the SDK,
`OTEL_METRICS_EXPORTER=none` skips meter provider setup.
