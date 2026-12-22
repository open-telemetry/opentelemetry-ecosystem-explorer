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
"""Tests for gemspec parsing."""

import pytest
from ruby_watcher.gemspec_parser import GemspecError, component_type, parse_gemspec

RACK = "opentelemetry-instrumentation-rack"

GEMSPEC = """\
require 'opentelemetry/instrumentation/rack/version'

Gem::Specification.new do |spec|
  spec.name        = 'opentelemetry-instrumentation-rack'
  spec.version     = OpenTelemetry::Instrumentation::Rack::VERSION
  spec.summary     = 'Rack instrumentation for the OpenTelemetry framework'
  spec.description = 'Something longer'
  spec.required_ruby_version = '>= 3.3'
  spec.metadata['source_code_uri'] = "https://example.com/#{spec.name}"
end
"""


def test_parses_fields():
    assert parse_gemspec(GEMSPEC, RACK) == {
        "name": RACK,
        "description": "Rack instrumentation for the OpenTelemetry framework",
        "component_type": "instrumentation",
        "required_ruby_version": ">= 3.3",
    }


def test_accepts_double_quotes_freeze_and_comments():
    text = GEMSPEC.replace(
        "'Rack instrumentation for the OpenTelemetry framework'", '"Rack\'s instrumentation".freeze # note'
    )

    assert parse_gemspec(text, RACK)["description"] == "Rack's instrumentation"


def test_ruby_version_is_optional():
    text = GEMSPEC.replace("  spec.required_ruby_version = '>= 3.3'\n", "")

    assert "required_ruby_version" not in parse_gemspec(text, RACK)


def test_unreadable_ruby_version_is_left_out(caplog):
    text = GEMSPEC.replace("'>= 3.3'", "\">= #{File.read('RUBY_REQUIREMENT')}\"")

    assert "required_ruby_version" not in parse_gemspec(text, RACK)
    assert "required_ruby_version is not a plain string" in caplog.text


@pytest.mark.parametrize("value", ['"Rack #{thing}"', "SUMMARY", "'a' + 'b'", "%q(Rack)", "'it\\'s'"])
def test_rejects_values_it_cannot_read(value):
    text = GEMSPEC.replace("'Rack instrumentation for the OpenTelemetry framework'", value)

    with pytest.raises(GemspecError, match="summary is not a plain string"):
        parse_gemspec(text, RACK)


def test_rejects_missing_summary():
    text = GEMSPEC.replace("spec.summary ", "spec.other ")

    with pytest.raises(GemspecError, match="summary is missing"):
        parse_gemspec(text, RACK)


def test_rejects_unexpected_name():
    with pytest.raises(GemspecError, match="expected name"):
        parse_gemspec(GEMSPEC, "opentelemetry-sdk")


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("opentelemetry-api", "api"),
        ("opentelemetry-metrics-api", "api"),
        ("opentelemetry-sdk", "sdk"),
        ("opentelemetry-sdk-experimental", "sdk"),
        ("opentelemetry-exporter-otlp-logs", "exporter"),
        ("opentelemetry-instrumentation-all", "instrumentation"),
        ("opentelemetry-processor-baggage", "processor"),
        ("opentelemetry-propagator-b3", "propagator"),
        ("opentelemetry-resource-detector-aws", "resource-detector"),
        ("opentelemetry-sampler-xray", "sampler"),
        ("opentelemetry-helpers-sql", "utility"),
        ("opentelemetry-semantic_conventions", "utility"),
    ],
)
def test_component_type(name, expected):
    assert component_type(name) == expected
