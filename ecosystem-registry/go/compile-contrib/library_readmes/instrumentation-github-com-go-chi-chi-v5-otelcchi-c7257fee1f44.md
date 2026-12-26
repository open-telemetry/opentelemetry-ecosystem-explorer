# `otelcchi`

Compile-time instrumentation for [`github.com/go-chi/chi/v5`](https://pkg.go.dev/github.com/go-chi/chi/v5).

## Behavior

`otelcchi` hooks `(*chi.Mux).routeHTTP` and enriches the enclosing `net/http` server span (created by `otelchttp/server`) once routing completes:

- Sets `http.route` to the matched route pattern from `chi.RouteContext(r.Context()).RoutePattern()`.
- Renames the server span from `<METHOD>` to `<METHOD> <route>`.
- Leaves unmatched `404` and `405` responses (including unmatched paths inside mounted subrouters) without `http.route` so span names remain `<METHOD>`.

## Configuration

| Environment Variable | Key |
| :--- | :--- |
| `OTEL_GO_ENABLED_INSTRUMENTATIONS` | `chi` |
| `OTEL_GO_DISABLED_INSTRUMENTATIONS` | `chi` |

## Usage

Import `otelcchi` in your `otel.instrumentation.go` (`otelcchi` automatically loads `net/http/otelchttp/server` rules):

```go
//go:build tools

package tools

import (
	_ "go.opentelemetry.io/otelc-contrib/instrumentation/github.com/go-chi/chi/v5/otelcchi"
	_ "go.opentelemetry.io/otelc-contrib/instrumentation/go.opentelemetry.io/otel/init"
)
```
