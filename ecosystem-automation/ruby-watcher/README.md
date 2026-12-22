# Ruby Watcher

Records the latest release of every OpenTelemetry Ruby gem in the ecosystem registry.

Sources:

- <https://github.com/open-telemetry/opentelemetry-ruby>
- <https://github.com/open-telemetry/opentelemetry-ruby-contrib>

## How it works

1. Clone or update both repositories.
2. List the gems that have a gemspec on `main`.
3. Find each gem's newest `{gem}/v{version}` tag. A gem without one is reported as unreleased.
4. If that version isn't in the registry, read the gemspec from the tag and write
   `ecosystem-registry/ruby/{gem}/v{version}.yaml`.

Gemspecs are parsed as text and never executed. A name or summary that isn't a plain string literal
fails that gem and makes the run exit non-zero. An unreadable Ruby version is left out with a
warning.

## Output

| Field                   | Source                                         |
| ----------------------- | ---------------------------------------------- |
| `name`                  | Gemspec `name`                                 |
| `version`               | Release tag                                    |
| `description`           | Gemspec `summary`                              |
| `component_type`        | Gem name; `utility` when no other type matches |
| `required_ruby_version` | Gemspec `required_ruby_version`; may be absent |
| `repository`            | Repository that holds the gemspec              |
| `source_path`           | Gemspec directory at the release tag           |

## Limits

- Only the newest release at the time of a run is recorded, so history starts with the first run.
- A gem deleted upstream stays in the registry.
- A release that was tagged but never reached RubyGems is recorded as if it had.

## Usage

```bash
uv run ruby-watcher
```

| Variable                 | Purpose                                                      |
| ------------------------ | ------------------------------------------------------------ |
| `RUBY_REPO_PATH`         | Use this `opentelemetry-ruby` clone, without updating it     |
| `RUBY_CONTRIB_REPO_PATH` | Use this `opentelemetry-ruby-contrib` clone, same conditions |
| `RUBY_REPOS_DIR`         | Where to clone otherwise (default `tmp_repos`)               |

## Tests

```bash
uv run pytest ecosystem-automation/ruby-watcher
```
