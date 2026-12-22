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
"""Tests for ruby_builder module."""

import json

import pytest
from explorer_db_builder.ruby_builder import PACKAGE_FIELDS, run_ruby_builder, sort_versions
from explorer_db_builder.ruby_database_writer import RubyDatabaseWriter
from ruby_watcher.inventory_manager import InventoryManager

RACK = "opentelemetry-instrumentation-rack"
SDK = "opentelemetry-sdk"


def _release(name, version, **extra):
    return {
        "name": name,
        "version": version,
        "description": f"{name} description",
        "component_type": "instrumentation",
        "repository": "open-telemetry/opentelemetry-ruby-contrib",
        "source_path": "instrumentation/rack",
        "required_ruby_version": ">= 3.3",
        **extra,
    }


@pytest.fixture
def registry(tmp_path):
    manager = InventoryManager(registry_dir=str(tmp_path / "registry"))
    for version in ("0.9.0", "0.10.0"):
        manager.save(RACK, version, _release(RACK, version))
    manager.save(SDK, "1.0.0", _release(SDK, "1.0.0", component_type="sdk"))
    return manager


@pytest.fixture
def writer(tmp_path):
    return RubyDatabaseWriter(str(tmp_path / "ruby"))


@pytest.fixture
def build(registry, writer):
    def run():
        assert run_ruby_builder(inventory_manager=registry, db_writer=writer) == 0
        index = json.loads((writer.database_dir / "index.json").read_text())
        assert index["ecosystem"] == "ruby"
        return {package["name"]: package for package in index["packages"]}

    return run


def _package(writer, name, package_hash):
    return json.loads((writer.database_dir / "packages" / name / f"{name}-{package_hash}.json").read_text())


def test_index_entry(build):
    entry = build()[RACK]

    assert entry["version"] == "0.10.0"
    assert [r["version"] for r in entry["releases"]] == ["0.10.0", "0.9.0"]
    assert entry["component_type"] == "instrumentation"
    assert entry["description"] == f"{RACK} description"


def test_releases_with_the_same_metadata_share_a_file(build):
    newer, older = build()[RACK]["releases"]

    assert newer["hash"] == older["hash"]


def test_package_file_has_only_published_fields(registry, writer, build):
    registry.save(SDK, "1.1.0", _release(SDK, "1.1.0", unknown_future_field=1))

    release = build()[SDK]["releases"][0]

    assert set(_package(writer, SDK, release["hash"])) == set(PACKAGE_FIELDS)


def test_missing_ruby_version_is_left_out(registry, writer, build):
    release = _release(SDK, "1.1.0")
    del release["required_ruby_version"]
    registry.save(SDK, "1.1.0", release)

    assert "required_ruby_version" not in _package(writer, SDK, build()[SDK]["releases"][0]["hash"])


def test_missing_component_type_fails_the_build(registry, writer):
    release = _release(SDK, "1.1.0")
    del release["component_type"]
    registry.save(SDK, "1.1.0", release)

    assert run_ruby_builder(inventory_manager=registry, db_writer=writer) == 1


def test_sort_versions_puts_prereleases_below_their_release():
    assert sort_versions(SDK, ["1.0.0.rc3", "0.17.0", "1.0.0", "1.12.0", "1.2.0"]) == [
        "1.12.0",
        "1.2.0",
        "1.0.0",
        "1.0.0.rc3",
        "0.17.0",
    ]
