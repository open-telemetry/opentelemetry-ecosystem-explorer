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
"""Tests for main entry point."""

import json
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import MagicMock, patch

import explorer_db_builder.main as builder_main
import pytest
from explorer_db_builder.database_writer import DatabaseWriter
from explorer_db_builder.ecosystems import ECOSYSTEMS
from explorer_db_builder.main import (
    get_release_versions,
    process_version,
    run_builder,
    run_javaagent_builder,
)
from explorer_db_builder.semconv_enricher import SemconvEnricher, SemconvRegistryError
from semantic_version import Version


@pytest.fixture
def mock_inventory_manager():
    mock = MagicMock()
    return mock


@pytest.fixture
def mock_db_writer():
    mock = MagicMock()
    mock.get_stats.return_value = {"files_written": 10, "total_bytes": 1024}
    return mock


@pytest.fixture(autouse=True)
def mock_semconv_enricher():
    with patch("explorer_db_builder.main.SemconvEnricher.enrich_inventory") as mock:
        yield mock


class TestGetReleaseVersions:
    def test_get_release_versions_success(self, mock_inventory_manager):
        versions = [
            Version("2.0.0"),
            Version("1.5.0"),
            Version("1.0.0-beta"),
        ]
        mock_inventory_manager.list_versions.return_value = versions

        result = get_release_versions(mock_inventory_manager)

        assert len(result) == 2
        assert Version("2.0.0") in result
        assert Version("1.5.0") in result
        assert Version("1.0.0-beta") not in result

    def test_get_release_versions_no_versions(self, mock_inventory_manager):
        mock_inventory_manager.list_versions.return_value = []

        with pytest.raises(ValueError, match="No versions found in inventory"):
            get_release_versions(mock_inventory_manager)

    def test_get_release_versions_only_prereleases(self, mock_inventory_manager):
        versions = [
            Version("2.0.0-beta"),
            Version("1.0.0-alpha"),
        ]
        mock_inventory_manager.list_versions.return_value = versions

        with pytest.raises(ValueError, match="No release versions found.*only prereleases"):
            get_release_versions(mock_inventory_manager)

    def test_get_release_versions_filters_prereleases(self, mock_inventory_manager):
        versions = [
            Version("3.0.0"),
            Version("2.5.0-rc1"),
            Version("2.0.0"),
            Version("2.0.0-beta"),
            Version("1.0.0"),
        ]
        mock_inventory_manager.list_versions.return_value = versions

        result = get_release_versions(mock_inventory_manager)

        assert len(result) == 3
        for version in result:
            assert not version.prerelease


class TestProcessVersion:
    def test_process_version_calls_enricher(self, mock_inventory_manager, mock_db_writer, mock_semconv_enricher):
        version = Version("2.0.0")
        inventory_data = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1"}],
        }
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}
        mock_db_writer.write_version_bundle.return_value = "bundlehash"

        process_version(version, mock_inventory_manager, mock_db_writer, semconv_enricher=SemconvEnricher())
        mock_semconv_enricher.assert_called_once()

    def test_process_version_propagates_enricher_error(
        self, mock_inventory_manager, mock_db_writer, mock_semconv_enricher
    ):
        mock_inventory_manager.load_versioned_inventory.return_value = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1"}],
        }
        mock_semconv_enricher.side_effect = SemconvRegistryError("1.44.0", "boom")

        with pytest.raises(SemconvRegistryError, match="boom"):
            process_version(
                Version("2.0.0"), mock_inventory_manager, mock_db_writer, semconv_enricher=SemconvEnricher()
            )

        mock_db_writer.write_libraries.assert_not_called()

    def test_process_version_success(self, mock_inventory_manager, mock_db_writer):
        version = Version("2.0.0")
        inventory_data = {
            "file_format": 0.2,
            "libraries": [
                {"name": "lib1", "version": "1.0"},
                {"name": "lib2", "version": "2.0"},
            ],
            "custom": [{"name": "custom1"}],
        }
        library_map = {"lib1": "hash1", "lib2": "hash2"}
        custom_map = {"custom1": "hash3"}

        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        # write_libraries will be called twice (libraries, custom)
        mock_db_writer.write_libraries.side_effect = [library_map, custom_map]

        mock_db_writer.write_version_bundle.return_value = "bundlehash"

        instrumentations, bundle_hash = process_version(version, mock_inventory_manager, mock_db_writer)

        mock_inventory_manager.load_versioned_inventory.assert_called_once_with(version)
        assert mock_db_writer.write_libraries.call_count == 2
        mock_db_writer.write_version_index.assert_called_once_with(version, library_map, custom_map)
        # A consolidated per-version bundle is written and its hash returned.
        assert bundle_hash == "bundlehash"
        mock_db_writer.write_version_bundle.assert_called_once()
        bundle_items = mock_db_writer.write_version_bundle.call_args.args[1]
        # Slim entries: telemetry/configurations dropped, _is_custom set, custom last.
        assert [e["name"] for e in bundle_items] == ["lib1", "lib2", "custom1"]
        assert [e["_is_custom"] for e in bundle_items] == [False, False, True]
        assert all("telemetry" not in e and "configurations" not in e for e in bundle_items)

    def test_process_version_missing_libraries_key(self, mock_inventory_manager, mock_db_writer):
        version = Version("2.0.0")
        inventory_data = {"file_format": 0.2, "other_key": "value"}

        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data

        with pytest.raises(KeyError, match="missing 'libraries' and 'custom' keys"):
            process_version(version, mock_inventory_manager, mock_db_writer)

    def test_process_version_empty_libraries(self, mock_inventory_manager, mock_db_writer):
        version = Version("2.0.0")
        inventory_data = {"file_format": 0.2, "libraries": [], "custom": []}

        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data

        with pytest.raises(ValueError, match="No instrumentations found"):
            process_version(version, mock_inventory_manager, mock_db_writer)

    def test_process_version_none_libraries(self, mock_inventory_manager, mock_db_writer):
        version = Version("2.0.0")
        inventory_data = {"file_format": 0.2, "libraries": None}

        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data

        with pytest.raises(ValueError, match="No instrumentations found"):
            process_version(version, mock_inventory_manager, mock_db_writer)

    def test_process_version_none_one_side_does_not_crash(self, mock_inventory_manager, mock_db_writer):
        """An explicit None on one side (malformed/partial inventory) normalizes to a
        list instead of raising TypeError when unpacking into the returned list."""
        version = Version("2.0.0")
        inventory_data = {"file_format": 0.2, "libraries": None, "custom": [{"name": "custom1"}]}

        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"custom1": "hash1"}

        instrumentations, _bundle_hash = process_version(version, mock_inventory_manager, mock_db_writer)

        assert [i["name"] for i in instrumentations] == ["custom1"]


class TestRunJavaagentBuilder:
    def test_run_builder_success(self, mock_inventory_manager, mock_db_writer):
        """Returns 0 on successful execution."""
        versions = [Version("2.0.0"), Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1", "version": "1.0"}]}
        library_map = {"lib1": "hash1"}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = library_map
        mock_db_writer.write_version_bundle.side_effect = ["hash-2.0.0", "hash-1.0.0"]

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        assert mock_db_writer.write_version_list.called
        # write_version_list now also receives the per-version bundle hash map.
        mock_db_writer.write_version_list.assert_called_once_with(
            versions, {versions[0]: "hash-2.0.0", versions[1]: "hash-1.0.0"}
        )

    def test_run_builder_value_error(self, mock_inventory_manager, mock_db_writer):
        mock_inventory_manager.list_versions.return_value = []

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 1

    def test_run_builder_key_error(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("2.0.0")]
        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = {"file_format": 0.2, "wrong_key": []}

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 1

    def test_run_builder_os_error(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("2.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.side_effect = OSError("Disk error")

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 1

    def test_run_builder_unexpected_error(self, mock_inventory_manager, mock_db_writer):
        mock_inventory_manager.list_versions.side_effect = RuntimeError("Unexpected")

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 1

    def test_run_builder_shares_one_enricher_across_versions(self, mock_inventory_manager, mock_db_writer):
        mock_inventory_manager.list_versions.return_value = [Version("2.0.0"), Version("1.0.0")]
        mock_inventory_manager.load_versioned_inventory.return_value = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1"}],
        }

        with patch("explorer_db_builder.main.SemconvEnricher") as mock_enricher_class:
            exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        mock_enricher_class.assert_called_once_with()
        assert mock_enricher_class.return_value.enrich_inventory.call_count == 2

    def test_run_builder_skip_semconv(self, mock_inventory_manager, mock_db_writer, mock_semconv_enricher):
        mock_inventory_manager.list_versions.return_value = [Version("2.0.0")]
        mock_inventory_manager.load_versioned_inventory.return_value = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1"}],
        }

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer, skip_semconv=True)

        assert exit_code == 0
        mock_semconv_enricher.assert_not_called()

    def test_run_builder_fails_on_enricher_error(self, mock_inventory_manager, mock_db_writer, mock_semconv_enricher):
        mock_inventory_manager.list_versions.return_value = [Version("2.0.0")]
        mock_inventory_manager.load_versioned_inventory.return_value = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1"}],
        }
        mock_semconv_enricher.side_effect = SemconvRegistryError("1.44.0", "boom")

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 1
        mock_db_writer.write_libraries.assert_not_called()
        mock_db_writer.write_version_list.assert_not_called()

    def test_run_builder_processes_all_versions(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("3.0.0"), Version("2.0.0"), Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}
        library_map = {"lib1": "hash1"}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = library_map

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        # load_versioned_inventory called once per version during backfill
        assert mock_inventory_manager.load_versioned_inventory.call_count == 3
        assert mock_db_writer.write_libraries.call_count == 3
        assert mock_db_writer.write_version_index.call_count == 3

    def test_run_builder_writes_index_from_latest_version(self, mock_inventory_manager, mock_db_writer):
        """write_index is called once with the latest version's instrumentations."""
        versions = [Version("3.0.0"), Version("2.0.0")]
        # Each version carries a distinct library so we can tell which one fed the index.
        inventories = {
            Version("3.0.0"): {"file_format": 0.2, "libraries": [{"name": "latest-lib"}]},
            Version("2.0.0"): {"file_format": 0.2, "libraries": [{"name": "older-lib"}]},
        }

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.side_effect = lambda v: inventories[v]
        mock_db_writer.write_libraries.return_value = {"x": "hash"}

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        mock_db_writer.write_index.assert_called_once()
        (indexed_instrumentations,), _ = mock_db_writer.write_index.call_args
        # versions[0] (3.0.0) is latest, so its library is the one indexed.
        assert [i["name"] for i in indexed_instrumentations] == ["latest-lib"]

    def test_run_builder_processes_readmes(self, mock_inventory_manager, mock_db_writer):
        """Verifies READMEs are discovered, published, and hashes injected."""
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}], "custom": [{"name": "custom1"}]}
        readme_map = {"lib1": "abc123def456", "custom1": "fed4321cba98"}
        readme_content = "# README content"

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_inventory_manager.load_library_readme_map.return_value = readme_map
        mock_inventory_manager.load_library_readme_content.return_value = readme_content
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0

        # Verify READMEs were loaded and written
        assert mock_inventory_manager.load_library_readme_map.call_count == 1
        assert mock_inventory_manager.load_library_readme_content.call_count == 2
        mock_inventory_manager.load_library_readme_content.assert_any_call("lib1", "abc123def456")
        mock_inventory_manager.load_library_readme_content.assert_any_call("custom1", "fed4321cba98")
        assert mock_db_writer.write_markdown.call_count == 2
        mock_db_writer.write_markdown.assert_any_call("lib1", "abc123def456", readme_content)
        mock_db_writer.write_markdown.assert_any_call("custom1", "fed4321cba98", readme_content)

        # Verify hashes were injected before writing libraries
        write_calls = mock_db_writer.write_libraries.call_args_list
        # libraries call
        libs = write_calls[0][0][0]
        assert libs[0]["name"] == "lib1"
        assert libs[0]["markdown_hash"] == "abc123def456"
        # custom call
        custom = write_calls[1][0][0]
        assert custom[0]["name"] == "custom1"
        assert custom[0]["markdown_hash"] == "fed4321cba98"

    def test_run_builder_skips_markdown_hash_when_readme_was_not_published(
        self, mock_inventory_manager, mock_db_writer
    ):
        """A README that sanitizes to nothing must not leave a hash pointing at a missing file."""
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}], "custom": [{"name": "custom1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_inventory_manager.load_library_readme_map.return_value = {
            "lib1": "abc123def456",
            "custom1": "fed4321cba98",
        }
        mock_inventory_manager.load_library_readme_content.return_value = "# README content"
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}
        # lib1 publishes, custom1 comes back empty after sanitizing.
        mock_db_writer.write_markdown.side_effect = lambda name, _hash, _content: name == "lib1"

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        write_calls = mock_db_writer.write_libraries.call_args_list
        assert write_calls[0][0][0][0]["markdown_hash"] == "abc123def456"
        assert "markdown_hash" not in write_calls[1][0][0][0]

    def test_run_builder_none_instrumentation_side_does_not_crash(self, mock_inventory_manager, mock_db_writer):
        """An explicit None on one side (malformed/partial inventory) is normalized to a list
        during README augmentation instead of raising TypeError while iterating."""
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": None, "custom": [{"name": "custom1"}]}
        readme_map = {"custom1": "abc123def456"}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_inventory_manager.load_library_readme_map.return_value = readme_map
        mock_inventory_manager.load_library_readme_content.return_value = "# README content"
        mock_db_writer.write_libraries.return_value = {"custom1": "hash1"}

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        # The custom side still gets its markdown_hash augmented despite libraries being None.
        write_calls = mock_db_writer.write_libraries.call_args_list
        custom = write_calls[0][0][0]
        assert custom[0]["name"] == "custom1"
        assert custom[0]["markdown_hash"] == "abc123def456"

    def test_run_builder_uses_backfilled_inventories(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("1.0.0"), Version("2.0.0")]
        inventory_1_0 = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1"}],
        }
        inventory_2_0 = {
            "file_format": 0.2,
            "libraries": [{"name": "lib1", "display_name": "Library 1"}],
        }
        library_map = {"lib1": "hash1"}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.side_effect = [
            inventory_1_0,
            inventory_2_0,
        ]
        mock_db_writer.write_libraries.return_value = library_map

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer)

        assert exit_code == 0
        assert mock_inventory_manager.load_versioned_inventory.call_count == 2

        # Verify backfilled data is written: version 1.0.0 should have display_name backfilled
        write_calls = mock_db_writer.write_libraries.call_args_list
        # We expect 2 calls: one for version 1.0.0 libraries, one for version 2.0.0 libraries
        # (Custom instrumentations are empty, so they aren't called)
        assert len(write_calls) == 2

        # First call is for version 1.0.0 libraries - should have backfilled display_name
        libraries_v1 = write_calls[0][0][0]
        assert libraries_v1[0]["name"] == "lib1"
        assert libraries_v1[0]["display_name"] == "Library 1"

        # Second call is for version 2.0.0 libraries - should have original display_name
        libraries_v2 = write_calls[1][0][0]
        assert libraries_v2[0]["name"] == "lib1"
        assert libraries_v2[0]["display_name"] == "Library 1"

    def test_run_builder_with_clean_false(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer, clean=False)

        assert exit_code == 0
        mock_db_writer.clean.assert_not_called()

    def test_run_builder_with_clean_true(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}

        exit_code = run_javaagent_builder(mock_inventory_manager, mock_db_writer, clean=True)

        assert exit_code == 0
        mock_db_writer.clean.assert_called_once()

    def test_run_builder_clean_before_processing(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}

        call_order = []
        mock_db_writer.clean.side_effect = lambda: call_order.append("clean")
        mock_inventory_manager.list_versions.side_effect = lambda: (call_order.append("list_versions"), versions)[1]

        run_javaagent_builder(mock_inventory_manager, mock_db_writer, clean=True)

        assert call_order[0] == "clean"
        assert call_order[1] == "list_versions"

    def test_run_builder_removes_orphans_when_incremental(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}

        run_javaagent_builder(mock_inventory_manager, mock_db_writer, clean=False)

        mock_db_writer.remove_orphans.assert_called_once()

    def test_run_builder_skips_orphan_gc_when_clean(self, mock_inventory_manager, mock_db_writer):
        versions = [Version("1.0.0")]
        inventory_data = {"file_format": 0.2, "libraries": [{"name": "lib1"}]}

        mock_inventory_manager.list_versions.return_value = versions
        mock_inventory_manager.load_versioned_inventory.return_value = inventory_data
        mock_db_writer.write_libraries.return_value = {"lib1": "hash1"}

        run_javaagent_builder(mock_inventory_manager, mock_db_writer, clean=True)

        mock_db_writer.remove_orphans.assert_not_called()

    def test_aggregates_global_configurations(self, tmp_path):
        """run_javaagent_builder writes global-configurations.json with newest-version-wins."""
        inventory_manager = MagicMock()
        inventory_manager.list_versions.return_value = [Version("2.1.0"), Version("2.0.0")]
        inventory_manager.load_library_readme_map.return_value = {}
        inventory_manager.load_versioned_inventory.side_effect = lambda v: {
            Version("2.1.0"): {
                "file_format": 0.5,
                "libraries": [{"name": "jdbc", "configurations": [{"name": "otel.x", "type": "list"}]}],
            },
            Version("2.0.0"): {
                "file_format": 0.5,
                "libraries": [{"name": "jdbc", "configurations": [{"name": "otel.x", "type": "string"}]}],
            },
        }[v]

        db_writer = DatabaseWriter(database_dir=str(tmp_path))

        exit_code = run_javaagent_builder(inventory_manager, db_writer)

        assert exit_code == 0
        data = json.loads((tmp_path / "global-configurations.json").read_text(encoding="utf-8"))
        assert [c["name"] for c in data] == ["otel.x"]
        # newest version (2.1.0) wins the type conflict
        assert data[0]["type"] == "list"
        assert data[0]["instrumentations"] == ["jdbc"]

    def test_builds_file_format_0_8(self, tmp_path):
        """A 0.8 inventory resolves events inline, lists global configs, and keeps a missing default."""
        query_sanitization = {
            "name": "otel.instrumentation.jdbc.query-sanitization.enabled",
            "declarative_name": "java.jdbc.query_sanitization.enabled",
            "type": "boolean",
        }
        inventory_manager = MagicMock()
        inventory_manager.list_versions.return_value = [Version("2.1.0"), Version("2.0.0")]
        inventory_manager.load_library_readme_map.return_value = {}
        inventory_manager.load_versioned_inventory.side_effect = lambda v: {
            Version("2.1.0"): {
                "file_format": 0.8,
                "definitions": {
                    "configurations": {
                        "jdbc.query-sanitization": query_sanitization,
                        "db.semconv.version": {"declarative_name": "general.db.semconv.version", "type": "int"},
                    },
                    "events": {"db.exception-83d4cffb": {"name": "db.client.operation.exception", "severity": "WARN"}},
                },
                "global_configuration_refs": ["db.semconv.version"],
                "libraries": [
                    {
                        "name": "jdbc",
                        "configuration_refs": ["jdbc.query-sanitization"],
                        "telemetry": [{"when": "default", "event_refs": ["db.exception-83d4cffb"]}],
                    }
                ],
            },
            Version("2.0.0"): {
                "file_format": 0.6,
                "definitions": {"configurations": {"jdbc.query-sanitization": {**query_sanitization, "default": True}}},
                "libraries": [{"name": "jdbc", "configuration_refs": ["jdbc.query-sanitization"]}],
            },
        }[v]

        db_writer = DatabaseWriter(database_dir=str(tmp_path))

        exit_code = run_javaagent_builder(inventory_manager, db_writer)

        assert exit_code == 0
        data = json.loads((tmp_path / "global-configurations.json").read_text(encoding="utf-8"))
        assert [c["name"] for c in data] == [
            "general.db.semconv.version",
            "otel.instrumentation.jdbc.query-sanitization.enabled",
        ]
        assert data[0]["instrumentations"] == []
        assert data[1]["instrumentations"] == ["jdbc"]
        assert "default" not in data[1]

        version_index = json.loads((tmp_path / "versions" / "2.1.0-index.json").read_text(encoding="utf-8"))
        jdbc_hash = version_index["instrumentations"]["jdbc"]
        jdbc = json.loads(
            (tmp_path / "instrumentations" / "jdbc" / f"jdbc-{jdbc_hash}.json").read_text(encoding="utf-8")
        )
        assert "default" not in jdbc["configurations"][0]
        assert jdbc["telemetry"][0]["events"] == [{"name": "db.client.operation.exception", "severity": "WARN"}]
        assert "event_refs" not in jdbc["telemetry"][0]

    def test_writes_ecosystem_stats(self, tmp_path):
        """run_javaagent_builder writes ecosystem-stats.json with version and unique library counts."""
        inventory_manager = MagicMock()
        inventory_manager.list_versions.return_value = [Version("2.1.0"), Version("2.0.0")]
        inventory_manager.load_library_readme_map.return_value = {}
        inventory_manager.load_versioned_inventory.side_effect = lambda v: {
            Version("2.1.0"): {
                "file_format": 0.5,
                "libraries": [{"name": "jdbc"}],
                "custom": [{"name": "custom-a"}],
            },
            Version("2.0.0"): {
                "file_format": 0.5,
                "libraries": [{"name": "jdbc"}, {"name": "removed-lib"}],
            },
        }[v]

        db_writer = DatabaseWriter(database_dir=str(tmp_path))

        exit_code = run_javaagent_builder(inventory_manager, db_writer)

        assert exit_code == 0
        data = json.loads((tmp_path / "ecosystem-stats.json").read_text(encoding="utf-8"))
        assert data["version_count"] == 2
        # jdbc, custom-a, removed-lib: unioned across versions and across libraries/custom.
        assert data["library_count"] == 3


class TestMain:
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_success(self, mock_parse_args, mock_exit, mock_run_builder):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = False
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = None
        mock_args.skip_semconv = False
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 0

        main()

        mock_run_builder.assert_called_once_with(
            clean=False, ecosystem="all", collector_audit_report=None, skip_semconv=False
        )
        mock_exit.assert_called_once_with(0)

    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_failure(self, mock_parse_args, mock_exit, mock_run_builder):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = False
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = None
        mock_args.skip_semconv = False
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 1

        main()

        mock_run_builder.assert_called_once_with(
            clean=False, ecosystem="all", collector_audit_report=None, skip_semconv=False
        )
        mock_exit.assert_called_once_with(1)

    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_with_clean_flag(self, mock_parse_args, mock_exit, mock_run_builder):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = None
        mock_args.skip_semconv = False
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 0

        main()

        mock_run_builder.assert_called_once_with(
            clean=True, ecosystem="all", collector_audit_report=None, skip_semconv=False
        )
        mock_exit.assert_called_once_with(0)

    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_with_ecosystem_flag(self, mock_parse_args, mock_exit, mock_run_builder):
        """Main passes ecosystem flag to run_builder."""
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = False
        mock_args.ecosystem = "collector"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = None
        mock_args.skip_semconv = False
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 0

        main()

        mock_run_builder.assert_called_once_with(
            clean=False, ecosystem="collector", collector_audit_report=None, skip_semconv=False
        )
        mock_exit.assert_called_once_with(0)

    @patch("explorer_db_builder.main.run_builder", return_value=0)
    def test_main_with_skip_semconv_flag(self, mock_run_builder, monkeypatch):
        monkeypatch.setattr("sys.argv", ["explorer-db-builder", "--skip-semconv"])

        with pytest.raises(SystemExit) as excinfo:
            builder_main.main()

        assert excinfo.value.code == 0
        mock_run_builder.assert_called_once_with(
            clean=False, ecosystem="all", collector_audit_report=None, skip_semconv=True
        )

    @patch("explorer_db_builder.main.snapshot_digests")
    @patch("explorer_db_builder.main.emit_archives")
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_emits_archives_after_a_successful_build(
        self, mock_parse_args, mock_exit, mock_run_builder, mock_emit, mock_snapshot
    ):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = "archives-out"
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 0
        mock_emit.return_value = 0
        mock_snapshot.return_value = {"javaagent": "a" * 64}

        main()

        mock_emit.assert_called_once_with(Path("archives-out"), {"javaagent": "a" * 64})
        mock_exit.assert_called_once_with(0)

    @patch("explorer_db_builder.main.snapshot_digests")
    @patch("explorer_db_builder.main.emit_archives")
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_snapshots_digests_before_the_build_cleans(
        self, mock_parse_args, mock_exit, mock_run_builder, mock_emit, mock_snapshot
    ):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = "archives-out"
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 0
        mock_emit.return_value = 0
        manager = MagicMock()
        manager.attach_mock(mock_snapshot, "snapshot_digests")
        manager.attach_mock(mock_run_builder, "run_builder")
        manager.attach_mock(mock_emit, "emit_archives")

        main()

        assert [c[0] for c in manager.mock_calls] == ["snapshot_digests", "run_builder", "emit_archives"]

    @patch("explorer_db_builder.main.snapshot_digests")
    @patch("explorer_db_builder.main.emit_archives")
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_fails_without_building_when_the_snapshot_fails(
        self, mock_parse_args, mock_exit, mock_run_builder, mock_emit, mock_snapshot
    ):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = "archives-out"
        mock_parse_args.return_value = mock_args
        mock_snapshot.side_effect = OSError("unreadable")

        main()

        mock_run_builder.assert_not_called()
        mock_emit.assert_not_called()
        mock_exit.assert_called_once_with(1)

    @patch("explorer_db_builder.main.snapshot_digests")
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_skips_the_snapshot_without_archives(
        self, mock_parse_args, mock_exit, mock_run_builder, mock_snapshot
    ):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = None
        mock_args.skip_semconv = False
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 0

        main()

        mock_snapshot.assert_not_called()
        mock_exit.assert_called_once_with(0)

    @patch("explorer_db_builder.main.snapshot_digests")
    @patch("explorer_db_builder.main.emit_archives")
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.sys.exit")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_skips_archives_when_the_build_failed(
        self, mock_parse_args, mock_exit, mock_run_builder, mock_emit, mock_snapshot
    ):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "all"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = "archives-out"
        mock_parse_args.return_value = mock_args
        mock_run_builder.return_value = 1

        main()

        mock_emit.assert_not_called()
        mock_exit.assert_called_once_with(1)

    @patch("explorer_db_builder.main.snapshot_digests")
    @patch("explorer_db_builder.main.emit_archives")
    @patch("explorer_db_builder.main.run_builder")
    @patch("explorer_db_builder.main.argparse.ArgumentParser.parse_args")
    def test_main_rejects_archives_for_a_single_ecosystem(
        self, mock_parse_args, mock_run_builder, mock_emit, mock_snapshot
    ):
        from explorer_db_builder.main import main

        mock_args = MagicMock()
        mock_args.clean = True
        mock_args.ecosystem = "collector"
        mock_args.collector_audit_report = None
        mock_args.emit_archives = "archives-out"
        mock_parse_args.return_value = mock_args

        with pytest.raises(SystemExit) as excinfo:
            main()

        assert excinfo.value.code == 2
        mock_run_builder.assert_not_called()
        mock_emit.assert_not_called()
        mock_snapshot.assert_not_called()


class TestRunBuilderOrchestrator:
    @pytest.fixture(autouse=True)
    def mock_javascript(self):
        # Most tests here only patch the first three pipelines. Without this,
        # ecosystem="all" would run the real JS builder against the repo registry
        # and write into ecosystem-explorer/public/data/javascript.
        with patch("explorer_db_builder.main.run_javascript_builder", return_value=0) as mock:
            yield mock

    @pytest.fixture(autouse=True)
    def mock_python(self):
        # Same reason as mock_javascript: ecosystem="all" would otherwise run the real Python
        # builder against the repo registry and write into ecosystem-explorer/public/data/python.
        with patch("explorer_db_builder.main.run_python_builder", return_value=0) as mock:
            yield mock

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_all_succeed(self, mock_java, mock_config, mock_collector):
        mock_java.return_value = 0
        mock_config.return_value = 0
        mock_collector.return_value = 0

        result = run_builder(clean=False)

        assert result == 0
        mock_java.assert_called_once()
        mock_config.assert_called_once()
        mock_collector.assert_called_once()

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_javaagent_fails_others_still_run(self, mock_java, mock_config, mock_collector):
        mock_java.return_value = 1
        mock_config.return_value = 0
        mock_collector.return_value = 0

        result = run_builder(clean=False)

        assert result == 1
        mock_java.assert_called_once()
        mock_config.assert_called_once()
        mock_collector.assert_called_once()

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_config_fails_returns_1(self, mock_java, mock_config, mock_collector):
        mock_java.return_value = 0
        mock_config.return_value = 1
        mock_collector.return_value = 0

        result = run_builder(clean=False)

        assert result == 1

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_all_fail_returns_1(self, mock_java, mock_config, mock_collector):
        mock_java.return_value = 1
        mock_config.return_value = 1
        mock_collector.return_value = 1

        result = run_builder(clean=False)

        assert result == 1

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_clean_passed_to_all(self, mock_java, mock_config, mock_collector):
        mock_java.return_value = 0
        mock_config.return_value = 0
        mock_collector.return_value = 0

        run_builder(clean=True)

        mock_java.assert_called_once_with(clean=True, skip_semconv=False)
        mock_config.assert_called_once_with(clean=True)
        mock_collector.assert_called_once_with(clean=True, audit_report_path=None)

    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_skip_semconv_passed_to_javaagent(self, mock_java):
        run_builder(ecosystem="javaagent", skip_semconv=True)

        mock_java.assert_called_once_with(clean=False, skip_semconv=True)

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_ecosystem_javaagent_only(self, mock_java, mock_config, mock_collector):
        mock_java.return_value = 0

        result = run_builder(clean=False, ecosystem="javaagent")

        assert result == 0
        mock_java.assert_called_once()
        mock_config.assert_not_called()
        mock_collector.assert_not_called()

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_ecosystem_configuration_only(self, mock_java, mock_config, mock_collector):
        mock_config.return_value = 0

        result = run_builder(clean=False, ecosystem="configuration")

        assert result == 0
        mock_java.assert_not_called()
        mock_config.assert_called_once()
        mock_collector.assert_not_called()

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_ecosystem_collector_only(self, mock_java, mock_config, mock_collector):
        mock_collector.return_value = 0

        result = run_builder(clean=False, ecosystem="collector")

        assert result == 0
        mock_java.assert_not_called()
        mock_config.assert_not_called()
        mock_collector.assert_called_once()

    @patch("explorer_db_builder.main.run_collector_builder")
    @patch("explorer_db_builder.main.run_configuration_builder")
    @patch("explorer_db_builder.main.run_javaagent_builder")
    def test_collector_audit_report_passed_to_collector(self, mock_java, mock_config, mock_collector):
        mock_collector.return_value = 0

        run_builder(clean=False, ecosystem="collector", collector_audit_report="audit/report.json")

        mock_collector.assert_called_once_with(clean=False, audit_report_path="audit/report.json")

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_all_runs_javascript(self, mock_java, mock_config, mock_collector, mock_javascript):
        result = run_builder(clean=True)

        assert result == 0
        mock_javascript.assert_called_once_with(clean=True)

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_ecosystem_javascript_only(self, mock_java, mock_config, mock_collector, mock_javascript):
        result = run_builder(clean=False, ecosystem="javascript")

        assert result == 0
        mock_javascript.assert_called_once_with(clean=False)
        mock_java.assert_not_called()
        mock_config.assert_not_called()
        mock_collector.assert_not_called()

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_javascript_skipped_for_other_ecosystem(self, mock_java, mock_config, mock_collector, mock_javascript):
        run_builder(clean=False, ecosystem="collector")

        mock_javascript.assert_not_called()

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_javascript_failure_fails_build(self, mock_java, mock_config, mock_collector, mock_javascript):
        mock_javascript.return_value = 1

        result = run_builder(clean=False)

        assert result == 1
        mock_java.assert_called_once()
        mock_config.assert_called_once()
        mock_collector.assert_called_once()

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_all_runs_python(self, mock_java, mock_config, mock_collector, mock_python):
        result = run_builder(clean=True)

        assert result == 0
        mock_python.assert_called_once_with(clean=True)

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_ecosystem_python_only(self, mock_java, mock_config, mock_collector, mock_python, mock_javascript):
        result = run_builder(clean=False, ecosystem="python")

        assert result == 0
        mock_python.assert_called_once_with(clean=False)
        mock_java.assert_not_called()
        mock_config.assert_not_called()
        mock_collector.assert_not_called()
        mock_javascript.assert_not_called()

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_python_skipped_for_other_ecosystem(self, mock_java, mock_config, mock_collector, mock_python):
        run_builder(clean=False, ecosystem="collector")

        mock_python.assert_not_called()

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_python_failure_fails_build_but_other_pipelines_still_run(
        self, mock_java, mock_config, mock_collector, mock_python, mock_javascript
    ):
        mock_python.return_value = 1

        result = run_builder(clean=False)

        assert result == 1
        mock_java.assert_called_once()
        mock_config.assert_called_once()
        mock_collector.assert_called_once()
        mock_javascript.assert_called_once()

    @patch("explorer_db_builder.main.run_collector_builder", return_value=0)
    @patch("explorer_db_builder.main.run_configuration_builder", return_value=0)
    @patch("explorer_db_builder.main.run_javaagent_builder", return_value=0)
    def test_javascript_failure_does_not_stop_python(
        self, mock_java, mock_config, mock_collector, mock_javascript, mock_python
    ):
        mock_javascript.return_value = 1

        assert run_builder(clean=False) == 1

        mock_python.assert_called_once_with(clean=False)


def test_every_pipeline_is_an_archived_ecosystem():
    # emit_archives packs only ECOSYSTEMS, so a pipeline added to run_builder without a matching
    # entry would build output that never ships. Pipelines are found by their run_<name>_builder name.
    names = sorted(name for name in dir(builder_main) if name.startswith("run_") and name.endswith("_builder"))
    names.remove("run_builder")

    with ExitStack() as stack:
        pipelines = {name: stack.enter_context(patch.object(builder_main, name, return_value=0)) for name in names}

        assert run_builder(ecosystem="all") == 0
        assert [name for name, mock in pipelines.items() if not mock.called] == []
        assert len(pipelines) == len(ECOSYSTEMS)

        selected = set()
        for ecosystem in ECOSYSTEMS:
            for mock in pipelines.values():
                mock.reset_mock()
            run_builder(ecosystem=ecosystem)
            called = [name for name, mock in pipelines.items() if mock.called]
            assert len(called) == 1, f"{ecosystem} ran {called}"
            selected.add(called[0])
        assert selected == set(pipelines)


@patch("explorer_db_builder.main.run_builder", return_value=0)
@patch("explorer_db_builder.main.sys.exit")
def test_cli_accepts_javascript_ecosystem(mock_exit, mock_run_builder, monkeypatch):
    # Parses real argv, so a missing "javascript" choice fails here.
    from explorer_db_builder.main import main

    monkeypatch.setattr("sys.argv", ["explorer-db-builder", "--ecosystem", "javascript"])

    main()

    mock_run_builder.assert_called_once_with(
        clean=False, ecosystem="javascript", collector_audit_report=None, skip_semconv=False
    )
    mock_exit.assert_called_once_with(0)


@patch("explorer_db_builder.main.run_builder", return_value=0)
@patch("explorer_db_builder.main.sys.exit")
def test_cli_accepts_python_ecosystem(mock_exit, mock_run_builder, monkeypatch):
    # Parses real argv, so a missing "python" choice fails here.
    from explorer_db_builder.main import main

    monkeypatch.setattr("sys.argv", ["explorer-db-builder", "--ecosystem", "python"])

    main()

    mock_run_builder.assert_called_once_with(
        clean=False, ecosystem="python", collector_audit_report=None, skip_semconv=False
    )
    mock_exit.assert_called_once_with(0)
