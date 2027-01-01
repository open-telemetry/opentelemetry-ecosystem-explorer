# Copyright The OpenTelemetry Authors
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     https://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#
"""Tests for SemconvEnricher."""

import copy
import json
import subprocess
from unittest.mock import MagicMock, patch

import pytest
from explorer_db_builder.semconv_enricher import SemconvEnricher, SemconvRegistryError

DEPRECATED = {"reason": "renamed", "renamed_to": "something.else"}

RESOLVED_REGISTRY = {
    "registry_url": "https://github.com/open-telemetry/semantic-conventions",
    "groups": [
        {
            "id": "registry.http",
            "type": "attribute_group",
            "attributes": [
                {"name": "http.request.method"},
                {"name": "http.route"},
                {"name": "http.method", "deprecated": DEPRECATED},
            ],
        },
        {
            "id": "metric.http.server.request.duration",
            "type": "metric",
            "metric_name": "http.server.request.duration",
            "instrument": "histogram",
            "unit": "s",
            "attributes": [{"name": "http.request.method"}],
        },
        {
            "id": "metric.db.client.connections.usage",
            "type": "metric",
            "metric_name": "db.client.connections.usage",
            "instrument": "updowncounter",
            "unit": "{connection}",
            "deprecated": DEPRECATED,
        },
        {"id": "event.app.crash", "type": "event", "name": "app.crash"},
        {"id": "event.app.old", "type": "event", "name": "app.old", "deprecated": DEPRECATED},
    ],
}


def completed(stdout="", returncode=0, stderr=""):
    return MagicMock(stdout=stdout, returncode=returncode, stderr=stderr)


@pytest.fixture(autouse=True)
def mock_run():
    with patch("explorer_db_builder.semconv_enricher.subprocess.run") as mock:
        mock.return_value = completed(json.dumps(RESOLVED_REGISTRY))
        yield mock


def make_inventory(schema_version="1.44.0", key="libraries", **telemetry):
    inst = {"name": "test-lib", "telemetry": [{"when": "default", **telemetry}]}
    if schema_version:
        inst["scope"] = {"schema_url": f"https://opentelemetry.io/schemas/{schema_version}"}
    return {key: [inst]}


def attrs(*names):
    return [{"name": name} for name in names]


def make_metric(**overrides):
    return {
        "name": "http.server.request.duration",
        "instrument": "histogram",
        "unit": "s",
        "attributes": attrs("http.request.method"),
        **overrides,
    }


def resolved_versions(mock_run):
    return [call.args[0][4].split("@v")[1].removesuffix("[model]") for call in mock_run.call_args_list]


@pytest.mark.parametrize(
    ("schema_url", "expected"),
    [
        ("https://opentelemetry.io/schemas/1.37.0", "1.37.0"),
        ("invalid-url", None),
        ("", None),
        (None, None),
    ],
)
def test_extract_version(schema_url, expected):
    assert SemconvEnricher()._extract_version(schema_url) == expected


def test_attribute_compliance():
    span = {"span_kind": "SERVER", "attributes": attrs("http.request.method", "custom.attr", "http.method")}

    SemconvEnricher().enrich_inventory(make_inventory(spans=[span]))

    assert span["attributes"] == [
        {"name": "http.request.method", "semconv_compliance": ["1.44.0"]},
        {"name": "custom.attr"},
        {"name": "http.method"},
    ]


@pytest.mark.parametrize(
    ("overrides", "compliant"),
    [
        pytest.param({}, True, id="match"),
        pytest.param({"instrument": "HISTOGRAM"}, True, id="instrument-case"),
        pytest.param({"attributes": []}, True, id="no-attributes"),
        pytest.param({"name": "custom.metric"}, False, id="unknown"),
        pytest.param(
            {"name": "db.client.connections.usage", "instrument": "updowncounter", "unit": "{connection}"},
            False,
            id="deprecated",
        ),
        pytest.param({"instrument": "counter"}, False, id="instrument-mismatch"),
        pytest.param({"unit": "ms"}, False, id="unit-mismatch"),
        pytest.param({"attributes": attrs("http.request.method", "custom.attr")}, False, id="unknown-attribute"),
        pytest.param({"attributes": attrs("http.method")}, False, id="deprecated-attribute"),
    ],
)
def test_metric_compliance(overrides, compliant):
    metric = make_metric(**overrides)

    SemconvEnricher().enrich_inventory(make_inventory(metrics=[metric]))

    assert metric.get("semconv_compliance") == (["1.44.0"] if compliant else None)


def test_attribute_is_marked_on_non_compliant_metric():
    metric = make_metric(name="custom.metric")

    SemconvEnricher().enrich_inventory(make_inventory(metrics=[metric]))

    assert metric["attributes"][0]["semconv_compliance"] == ["1.44.0"]


@pytest.mark.parametrize(
    ("attributes", "compliant"),
    [
        pytest.param(attrs("http.request.method", "http.route"), True, id="all-compliant"),
        pytest.param(attrs("http.request.method", "custom.attr"), False, id="unknown-attribute"),
        pytest.param([], False, id="no-attributes"),
        pytest.param(None, False, id="null-attributes"),
    ],
)
def test_span_compliance(attributes, compliant):
    span = {"span_kind": "SERVER", "attributes": attributes}

    SemconvEnricher().enrich_inventory(make_inventory(spans=[span]))

    assert span.get("semconv_compliance") == (["1.44.0"] if compliant else None)


@pytest.mark.parametrize(
    ("name", "attributes", "compliant"),
    [
        pytest.param("app.crash", attrs("http.route"), True, id="match"),
        pytest.param("app.crash", [], True, id="no-attributes"),
        pytest.param("custom.event", attrs("http.route"), False, id="unknown"),
        pytest.param("app.old", attrs("http.route"), False, id="deprecated"),
        pytest.param("app.crash", attrs("custom.attr"), False, id="unknown-attribute"),
    ],
)
def test_event_compliance(name, attributes, compliant):
    event = {"name": name, "attributes": attributes}

    SemconvEnricher().enrich_inventory(make_inventory(events=[event]))

    assert event.get("semconv_compliance") == (["1.44.0"] if compliant else None)


def test_custom_instrumentations_are_enriched():
    metric = make_metric()

    SemconvEnricher().enrich_inventory(make_inventory(key="custom", metrics=[metric]))

    assert metric["semconv_compliance"] == ["1.44.0"]


def test_default_version_without_schema_url(mock_run):
    metric = make_metric()

    SemconvEnricher().enrich_inventory(make_inventory(schema_version=None, metrics=[metric]))

    assert metric["semconv_compliance"] == [SemconvEnricher.DEFAULT_SEMCONV_VERSION]
    assert resolved_versions(mock_run) == [SemconvEnricher.DEFAULT_SEMCONV_VERSION]


def test_enriching_twice_adds_no_duplicates():
    metric = make_metric()
    inventory = make_inventory(metrics=[metric])
    enricher = SemconvEnricher()

    enricher.enrich_inventory(inventory)
    enricher.enrich_inventory(inventory)

    assert metric["semconv_compliance"] == ["1.44.0"]
    assert metric["attributes"][0]["semconv_compliance"] == ["1.44.0"]


def test_resolves_once_per_version(mock_run):
    enricher = SemconvEnricher()

    for version in ("1.44.0", "1.37.0", "1.44.0", "1.37.0"):
        metric = make_metric()
        enricher.enrich_inventory(make_inventory(schema_version=version, metrics=[metric]))
        assert metric["semconv_compliance"] == [version]

    assert resolved_versions(mock_run) == ["1.44.0", "1.37.0"]


def test_does_not_run_weaver_without_telemetry(mock_run):
    SemconvEnricher().enrich_inventory({"libraries": [{"name": "lib"}], "custom": None})

    mock_run.assert_not_called()


@pytest.mark.parametrize(
    ("outcome", "reason"),
    [
        pytest.param(FileNotFoundError("no such file"), "could not run 'weaver'", id="missing-binary"),
        pytest.param(subprocess.TimeoutExpired("weaver", 1), "timed out", id="timeout"),
        pytest.param(completed(returncode=1, stderr="bad ref"), "exit code 1: bad ref", id="non-zero-exit"),
        pytest.param(completed("not json"), "not valid JSON", id="invalid-json"),
        pytest.param(completed('{"groups": []}'), "no groups", id="empty-groups"),
        pytest.param(completed("[]"), "no groups", id="not-an-object"),
        pytest.param(completed('{"groups": [{"type": "metric"}]}'), "unexpected shape", id="malformed-group"),
    ],
)
def test_resolve_failure_raises_and_annotates_nothing(mock_run, outcome, reason):
    # The first version resolves, so this also covers a failure after a usable registry was loaded.
    mock_run.side_effect = [completed(json.dumps(RESOLVED_REGISTRY)), outcome]
    inventory = {
        "libraries": [
            *make_inventory(schema_version="1.44.0", metrics=[make_metric()])["libraries"],
            *make_inventory(schema_version="1.37.0", metrics=[make_metric()])["libraries"],
        ]
    }
    original = copy.deepcopy(inventory)

    with pytest.raises(SemconvRegistryError) as excinfo:
        SemconvEnricher().enrich_inventory(inventory)

    message = str(excinfo.value)
    assert reason in message
    assert "1.37.0" in message
    assert "--skip-semconv" in message
    assert "PATH" in message
    assert inventory == original
