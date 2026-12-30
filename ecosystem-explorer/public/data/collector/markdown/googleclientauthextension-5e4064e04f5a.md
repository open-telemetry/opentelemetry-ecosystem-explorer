The deprecated type `googleclientauth` remains available as an alias for `google_client_auth`.

## Configuration

```yaml
extensions:
  google_client_auth:

receivers:
  otlp:
    protocols:
      grpc:

exporters:
  otlp_grpc/withauth:
    endpoint: 0.0.0.0:5000
    ca_file: /tmp/certs/ca.pem
    auth:
      authenticator: google_client_auth

service:
  extensions: [google_client_auth]
  pipelines:
    metrics:
      receivers: [otlp]
      processors: []
      exporters: [otlp_grpc/withauth]
```

The following optional config fields are available:
- `project` - The Google Cloud Project telemetry is sent to if the `gcp.project.id` resource attribute is not set. If unspecified, this is determined using application default credentials.
- `scopes` - The oauth 2.0 [scopes](https://datatracker.ietf.org/doc/html/rfc6749#section-3.3) requested by the extension.
- `quota_project` - The [project](https://cloud.google.com/apis/docs/system-parameters) for quota and billing purposes. The caller must have `serviceusage.services.use` permission on the project.
- `token_type` - The type of generated token. Default: `access_token`
  - `access_token`: [OAuth 2.0 access token](https://cloud.google.com/docs/authentication/token-types#access) will be generated.
  - `id_token`: Google-signed [ID token](https://cloud.google.com/docs/authentication/token-types#id) will be generated.
- `audience` - The audience claim used for generating ID token
- `token_header` - Controls which HTTP header carries the token. Options: `authorization` (default) or `proxy-authorization` (for IAP-protected endpoints).
- `universe_domain` - The default service domain for a given Cloud universe. If unspecified, falls back to the `GOOGLE_CLOUD_UNIVERSE_DOMAIN` environment variable, defaulting to `googleapis.com`. Validated against the universe domain of the detected credentials to prevent cross-universe credential mismatches.
