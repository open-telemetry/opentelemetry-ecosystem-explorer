# `otelcmux`

Compile-time instrumentation for [`github.com/gorilla/mux`](https://pkg.go.dev/github.com/gorilla/mux).

## Behavior

`otelcmux` hooks `(*mux.Router).Match` and enriches the enclosing `net/http` server span (created by `otelchttp/server`) once routing completes:

- Sets `http.route` to the matched route template from `match.Route.GetPathTemplate()`.
- Renames the server span from `<METHOD>` to `<METHOD> <route>`.
- Leaves unmatched `404` and `405` responses (including custom `NotFoundHandler` / `MethodNotAllowedHandler` and unmatched subrouter routes) and routes without a path template untouched so `http.route` is not set and span names remain `<METHOD>`.

## Configuration

| Environment Variable | Key |
| :--- | :--- |
| `OTEL_GO_ENABLED_INSTRUMENTATIONS` | `mux` |
| `OTEL_GO_DISABLED_INSTRUMENTATIONS` | `mux` |

## Usage

Import `otelcmux` in your `otel.instrumentation.go` (`otelcmux` automatically loads `net/http/otelchttp/server` rules):

```go
//go:build tools

package tools

import (
	_ "go.opentelemetry.io/otelc-contrib/instrumentation/github.com/gorilla/mux/otelcmux"
	_ "go.opentelemetry.io/otelc-contrib/instrumentation/go.opentelemetry.io/otel/init"
)
```
