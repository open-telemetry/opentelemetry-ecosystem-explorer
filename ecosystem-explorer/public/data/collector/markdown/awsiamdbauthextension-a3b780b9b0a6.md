# AWS IAM Database Authentication Extension


This extension supplies short-lived **AWS RDS/Aurora IAM database authentication
tokens** to connection-oriented receivers through the `db_auth` framework
([`extension/dbauth`](../) and
[`config/configdbauth`](../../../config/configdbauth)).

It is a **database-authentication provider**, not a transport authenticator.
Unlike the `extensionauth` extensions (`sigv4auth`, `basicauth`, …) that sign or
authenticate outgoing HTTP/gRPC requests, this extension produces the
**username/secret a database driver uses to open a connection** — here, an RDS IAM
auth token used in place of a static password.

## How it works

The extension implements `dbauth.Provider`. It is declared once, listed in
`service.extensions`, and carries the **provider-wide** config (the required AWS
`region`). Receivers reference it by component ID and resolve it from the host
extension map at their `Start()`, without importing this package. To vary the
region across receivers, declare multiple named instances (`aws_iam_db_auth`,
`aws_iam_db_auth/west`) and point each receiver at the one it needs; there is no inline
override in the `db_auth` block.

The **per-connection** inputs — the database endpoint and user — are passed by
the receiver with each credential request. The AWS config and default credential
chain (ECS task role, EC2 instance profile, IRSA) are initialized once when the
extension is created. A token is minted locally for each credential request.

## Configuration

```yaml
extensions:
  aws_iam_db_auth:                      # declared once, provider-wide config
    region: us-east-1
  aws_iam_db_auth/west:                 # a second instance for a different region
    region: us-west-2

receivers:
  postgresql/this:
    endpoint: this-db.123456789012.us-east-1.rds.amazonaws.com:5432
    username: monitor
    db_auth: aws_iam_db_auth            # reference the extension by ID
  postgresql/another:
    endpoint: another-db.123456789012.us-west-2.rds.amazonaws.com:5432
    username: reader
    db_auth: aws_iam_db_auth/west       # reference a differently-configured instance

exporters:
  debug: {}

service:
  extensions: [aws_iam_db_auth, aws_iam_db_auth/west]
  pipelines:
    metrics:
      receivers: [postgresql/this, postgresql/another]
      exporters: [debug]
```

Adding a database in the same region is one more receiver with `db_auth: aws_iam_db_auth`
— the single `aws_iam_db_auth:` declaration covers all of them. A database in a different
region references a separate declared instance (`aws_iam_db_auth/west` above).

| Field    | Required | Description |
| -------- | -------- | ----------- |
| `region` | yes      | AWS region of the database. Required on the extension; a token cannot be minted without it, so it is validated at config load. |

The endpoint and database user are supplied by the consuming receiver in each
request, from its own `endpoint` and `username`. The minted token is mutually
exclusive with a static `password` on the receiver.

[development]: https://github.com/open-telemetry/opentelemetry-collector/blob/main/docs/component-stability.md#development
