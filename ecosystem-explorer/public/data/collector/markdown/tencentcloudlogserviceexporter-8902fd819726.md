This exporter supports sending OpenTelemetry log data to [LogService](https://cloud.tencent.com/product/cls).

# Configuration options:

- `region` (required unless `endpoint` is set): LogService's [Region](https://cloud.tencent.com/document/product/614/56473).
  The endpoint is derived from it, eg `ap-beijing` becomes `https://ap-beijing.cls.tencentcs.com`.
- `endpoint` (optional): LogService's endpoint, useful for private deployments or proxies.
  Takes precedence over `region` when set, eg `https://ap-beijing.cls.tencentcs.com`.
  Logs are sent over HTTPS unless the value carries an explicit `http://` scheme.
- `logset` (required): LogService's LogSet ID.
- `topic` (required): LogService's topic ID.
- `secret_id` (optional): TencentCloud secret id.
- `secret_key` (optional): TencentCloud secret key.
- `is_intranet` (optional): Use the TencentCloud intranet endpoint (`ap-{region}.cls.tencentyun.com`)
  instead of the public one. Only takes effect when `endpoint` is empty. Defaults to `false`.

Logs are handed over to the [CLS SDK](https://github.com/tencentcloud/tencentcloud-cls-sdk-go), which
buffers, batches, compresses and retries them asynchronously. `ConsumeLogs` therefore returns as soon
as the logs are buffered, and delivery failures are reported through the exporter log rather than as
an error. Buffered logs are flushed when the collector shuts down.

# Example:
## Simple Log Data

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: ":4317"

exporters:
  tencentcloud_logservice:
      # LogService's Region, https://cloud.tencent.com/document/product/614/18940
      # set cls.{region}.tencentcloudapi.com, eg cls.ap-beijing.tencentcloudapi.com;
    region: "ap-beijing"
    # LogService's LogSet ID
    logset: "demo-logset"
    # LogService's Topic ID
    topic: "demo-topic"
    # TencentCloud secret id
    secret_id: "demo-secret-id"
    # TencentCloud secret key
    secret_key: "demo-secret-key"

service:
  pipelines:
    logs:
      receivers: [otlp]
      exporters: [tencentcloud_logservice]
```

# Changelog

- 2021-11-10 Change configuration item **endpoint** to **region**, by @wgliang
- 2021-11-01 Initial implementation by @wgliang in #5722
