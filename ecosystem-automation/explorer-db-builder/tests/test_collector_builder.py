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
"""Tests for collector_builder module."""

import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from collector_watcher.type_defs import MANIFEST_DISTRIBUTIONS
from explorer_db_builder.collector_builder import (
    MINIMUM_VERSION,
    _get_merged_release_versions,
    run_collector_builder,
)
from explorer_db_builder.collector_database_writer import CollectorDatabaseWriter
from semantic_version import Version


def _make_mock_inventory_manager(versions_by_distribution=None, inventories=None, manifests=None):
    """``manifests`` maps (distribution, Version) to manifest entries; a pair left out has no record.

    By default every manifest distribution has an empty (authoritative) manifest at every source
    version, so tests that do not care about distribution membership get full coverage.
    """
    manager = MagicMock()

    if versions_by_distribution is None:
        versions_by_distribution = {
            "core": [Version("0.156.0"), Version("0.155.0")],
            "contrib": [Version("0.156.0"), Version("0.155.0")],
        }

    manager.list_release_versions.side_effect = lambda dist: versions_by_distribution.get(dist, [])

    if manifests is None:
        source_versions = {v for versions in versions_by_distribution.values() for v in versions}
        manifests = {(dist, v): [] for dist in MANIFEST_DISTRIBUTIONS for v in source_versions}
    manager.load_distribution_manifest.side_effect = lambda dist, ver: manifests.get((dist, ver))

    if inventories is None:
        inventories = {
            ("core", Version("0.156.0")): _make_core_inventory("0.156.0"),
            ("core", Version("0.155.0")): _make_core_inventory("0.155.0"),
            ("contrib", Version("0.156.0")): _make_contrib_inventory("0.156.0"),
            ("contrib", Version("0.155.0")): _make_contrib_inventory("0.155.0"),
        }

    manager.load_versioned_inventory.side_effect = lambda dist, ver: inventories.get(
        (dist, ver), {"distribution": dist, "version": str(ver), "repository": "", "components": {}}
    )

    # Default to "no readmes" so existing tests that don't care about readme
    # handling aren't affected. Tests that do care override this explicitly.
    manager.load_component_readme_map.return_value = {}
    manager.load_deprecations.return_value = {
        distribution: {
            component_type: [] for component_type in ["connector", "exporter", "extension", "processor", "receiver"]
        }
        for distribution in ["core", "contrib"]
    }

    return manager


def _make_core_inventory(version: str) -> dict:
    return {
        "distribution": "core",
        "version": version,
        "repository": "opentelemetry-collector",
        "components": {
            "receiver": [
                {
                    "name": "nopreceiver",
                    "metadata": {
                        "type": "nop",
                        "display_name": "No-op Receiver",
                        "status": {"stability": {"beta": ["traces"]}},
                    },
                }
            ],
            "processor": [],
            "exporter": [],
            "connector": [],
            "extension": [],
        },
    }


def _make_contrib_inventory(version: str) -> dict:
    return {
        "distribution": "contrib",
        "version": version,
        "repository": "opentelemetry-collector-contrib",
        "components": {
            "receiver": [
                {
                    "name": "otlpreceiver",
                    "metadata": {
                        "type": "otlp",
                        "display_name": "OTLP Receiver",
                        "status": {"stability": {"beta": ["traces"]}},
                    },
                },
                {
                    "name": "prometheusreceiver",
                    "metadata": {
                        "type": "prometheus",
                        "display_name": "Prometheus Receiver",
                        "status": {"stability": {"beta": ["metrics"]}},
                    },
                },
            ],
            "processor": [],
            "exporter": [],
            "connector": [],
            "extension": [],
        },
    }


class TestGetMergedReleaseVersions:
    def test_returns_union_sorted_newest_first(self):
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.156.0"), Version("0.154.0")],
                "contrib": [Version("0.156.0"), Version("0.155.0")],
            }
        )
        result = _get_merged_release_versions(manager)
        assert result == [Version("0.156.0"), Version("0.155.0"), Version("0.154.0")]

    def test_raises_when_no_versions(self):
        manager = MagicMock()
        manager.list_release_versions.return_value = []
        with pytest.raises(ValueError, match="No release versions"):
            _get_merged_release_versions(manager)

    def test_deduplicates_shared_versions(self):
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.155.0")],
                "contrib": [Version("0.155.0")],
            }
        )
        result = _get_merged_release_versions(manager)
        assert result == [Version("0.155.0")]

    def test_excludes_versions_below_minimum(self):
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.155.0"), Version("0.154.0"), Version("0.100.0")],
                "contrib": [Version("0.155.0"), Version("0.99.0")],
            }
        )
        result = _get_merged_release_versions(manager)
        assert result, "expected at least one version above MINIMUM_VERSION to remain"
        assert all(v >= MINIMUM_VERSION for v in result)
        assert Version("0.100.0") not in result
        assert Version("0.99.0") not in result

    def test_raises_when_all_versions_below_minimum(self):
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.99.0"), Version("0.50.0")],
                "contrib": [Version("0.99.0")],
            }
        )
        with pytest.raises(ValueError, match=str(MINIMUM_VERSION)):
            _get_merged_release_versions(manager)

    def test_includes_version_equal_to_minimum(self):
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [MINIMUM_VERSION],
                "contrib": [MINIMUM_VERSION],
            }
        )
        result = _get_merged_release_versions(manager)
        assert result == [MINIMUM_VERSION]


class TestRunCollectorBuilder:
    def test_success_creates_output_files(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 0
        assert (tmp_path / "collector" / "versions-index.json").exists()
        assert (tmp_path / "collector" / "index.json").exists()
        assert (tmp_path / "collector" / "deprecations-index.json").exists()
        assert (tmp_path / "collector" / "versions").exists()

    def test_deprecations_index_points_to_last_version_component(self, tmp_path):
        contrib_latest = _make_contrib_inventory("0.156.0")
        contrib_latest["components"]["receiver"] = [contrib_latest["components"]["receiver"][0]]
        inventories = {
            ("core", Version("0.156.0")): _make_core_inventory("0.156.0"),
            ("contrib", Version("0.156.0")): contrib_latest,
            ("core", Version("0.155.0")): _make_core_inventory("0.155.0"),
            ("contrib", Version("0.155.0")): _make_contrib_inventory("0.155.0"),
        }
        manager = _make_mock_inventory_manager(inventories=inventories)
        manager.load_deprecations.return_value["contrib"]["receiver"] = [
            {
                "name": "prometheusreceiver",
                "last_version": "v0.155.0",
                "deprecated_in_version": "v0.156.0",
                "source_repo": "opentelemetry-collector-contrib",
            }
        ]
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 0
        with open(tmp_path / "collector" / "deprecations-index.json") as f:
            data = json.load(f)
        assert data["ecosystem"] == "collector"
        assert len(data["components"]) == 1
        entry = data["components"][0]
        assert entry["id"] == "contrib-prometheusreceiver"
        assert entry["last_version"] == "0.155.0"
        assert entry["deprecated_in_version"] == "0.156.0"

        with open(tmp_path / "collector" / "versions" / "0.155.0-index.json") as f:
            manifest = json.load(f)
        assert entry["component_hash"] == manifest["components"][entry["id"]]
        assert entry["stability"] == "beta"

    def test_empty_deprecations_index_has_stable_shape(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 0
        with open(tmp_path / "collector" / "deprecations-index.json") as f:
            assert json.load(f) == {"ecosystem": "collector", "components": []}

    def test_fails_when_deprecation_cannot_resolve_last_version_component(self, tmp_path):
        manager = _make_mock_inventory_manager()
        manager.load_deprecations.return_value["contrib"]["receiver"] = [
            {
                "name": "missingreceiver",
                "last_version": "v0.155.0",
                "deprecated_in_version": "v0.156.0",
            }
        ]
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 1
        assert not (tmp_path / "collector" / "deprecations-index.json").exists()

    def test_versions_index_content(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        with open(tmp_path / "collector" / "versions-index.json") as f:
            data = json.load(f)

        assert len(data["versions"]) == 2
        assert data["versions"][0]["version"] == "0.156.0"
        assert data["versions"][0]["is_latest"] is True

    def test_component_files_created(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        components_dir = tmp_path / "collector" / "components"
        assert components_dir.exists()
        component_dirs = list(components_dir.iterdir())
        # core: 1 receiver + contrib: 2 receivers = 3 total
        assert len(component_dirs) == 3

    def test_index_json_content(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        with open(tmp_path / "collector" / "index.json") as f:
            data = json.load(f)

        assert data["ecosystem"] == "collector"
        assert sorted(data["taxonomy"]["distributions"]) == ["contrib", "core"]
        assert "receiver" in data["taxonomy"]["types"]
        assert len(data["components"]) == 3

    def test_creates_per_version_bundles_referenced_by_index(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        with open(tmp_path / "collector" / "versions-index.json") as f:
            data = json.load(f)

        latest = data["versions"][0]
        assert latest["bundle_hash"]
        bundle_file = tmp_path / "collector" / "bundles" / f"{latest['version']}-{latest['bundle_hash']}.json"
        assert bundle_file.exists()
        with open(bundle_file) as f:
            bundle = json.load(f)
        # Slim entries: index shape with derived stability, no nested status/attributes.
        assert len(bundle) == 3
        assert all(
            set(entry.keys())
            <= {
                "id",
                "name",
                "distribution",
                "type",
                "display_name",
                "description",
                "stability",
                "signals",
                "has_readme",
                "distributions",
            }
            for entry in bundle
        )

    def test_clean_flag(self, tmp_path):
        manager = _make_mock_inventory_manager()
        out_dir = tmp_path / "collector"
        db_writer = CollectorDatabaseWriter(database_dir=str(out_dir))

        # First build
        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        # Create a stale file that should be removed on clean
        stale = out_dir / "stale.json"
        stale.write_text("{}")

        # Clean build using a fresh writer (simulating --clean)
        db_writer2 = CollectorDatabaseWriter(database_dir=str(out_dir))
        run_collector_builder(inventory_manager=manager, db_writer=db_writer2, clean=True)

        assert not stale.exists()

    def test_removes_orphans_when_incremental(self):
        manager = _make_mock_inventory_manager()
        db_writer = MagicMock()
        db_writer.write_components.return_value = {"core-nop": "hash1"}
        db_writer.write_version_bundle.return_value = "bundlehash"
        db_writer.get_stats.return_value = {"files_written": 1, "total_bytes": 10}

        run_collector_builder(inventory_manager=manager, db_writer=db_writer, clean=False)

        db_writer.remove_orphans.assert_called_once()

    def test_skips_orphan_gc_when_clean(self):
        manager = _make_mock_inventory_manager()
        db_writer = MagicMock()
        db_writer.write_components.return_value = {"core-nop": "hash1"}
        db_writer.write_version_bundle.return_value = "bundlehash"
        db_writer.get_stats.return_value = {"files_written": 1, "total_bytes": 10}

        run_collector_builder(inventory_manager=manager, db_writer=db_writer, clean=True)

        db_writer.remove_orphans.assert_not_called()

    def test_orphaned_component_removed_on_incremental_rebuild(self, tmp_path):
        """End-to-end: a stale component file from a prior run is swept on the next incremental build."""
        manager = _make_mock_inventory_manager()
        out_dir = tmp_path / "collector"
        db_writer = CollectorDatabaseWriter(database_dir=str(out_dir))
        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        # Simulate a stale content-addressed file left by an earlier build.
        stale = out_dir / "components" / "core-nop" / "core-nop-staleoldhash1.json"
        stale.parent.mkdir(parents=True, exist_ok=True)
        stale.write_text("{}", encoding="utf-8")

        db_writer2 = CollectorDatabaseWriter(database_dir=str(out_dir))
        run_collector_builder(inventory_manager=manager, db_writer=db_writer2, clean=False)

        assert not stale.exists()

    def test_returns_1_on_no_versions(self, tmp_path):
        manager = MagicMock()
        manager.list_release_versions.return_value = []
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 1

    def test_versions_index_excludes_empty_versions(self, tmp_path):
        # 0.156.0 has components; 0.155.0 returns an empty inventory
        inventories = {
            ("core", Version("0.156.0")): _make_core_inventory("0.156.0"),
            ("contrib", Version("0.156.0")): _make_contrib_inventory("0.156.0"),
            ("core", Version("0.155.0")): {
                "distribution": "core",
                "version": "0.155.0",
                "repository": "",
                "components": {},
            },
            ("contrib", Version("0.155.0")): {
                "distribution": "contrib",
                "version": "0.155.0",
                "repository": "",
                "components": {},
            },
        }
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.156.0"), Version("0.155.0")],
                "contrib": [Version("0.156.0"), Version("0.155.0")],
            },
            inventories=inventories,
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 0
        with open(tmp_path / "collector" / "versions-index.json") as f:
            data = json.load(f)

        versions_listed = [v["version"] for v in data["versions"]]
        assert versions_listed == ["0.156.0"]
        assert not (tmp_path / "collector" / "versions" / "0.155.0-index.json").exists()

    def test_writes_ecosystem_stats(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 0
        with open(tmp_path / "collector" / "ecosystem-stats.json") as f:
            data = json.load(f)

        assert data["version_count"] == 2
        # Both mocked versions carry the same 3 components (core: 1 receiver, contrib: 2
        # receivers), so the union across versions is still 3, not 6.
        assert data["component_count"] == 3

    def test_ecosystem_stats_counts_components_removed_in_newer_versions(self, tmp_path):
        """A component present only in an older version still contributes to the total."""
        core_newer = _make_core_inventory("0.156.0")
        core_older = _make_core_inventory("0.155.0")
        # 0.156.0 (newer) only has otlpreceiver, prometheusreceiver existed in
        # 0.155.0 (older) and was removed since, but must still be counted.
        contrib_newer = {
            "distribution": "contrib",
            "version": "0.156.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {
                "receiver": [
                    {
                        "name": "otlpreceiver",
                        "metadata": {"type": "otlp", "display_name": "OTLP Receiver"},
                    }
                ],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_older = _make_contrib_inventory("0.155.0")
        inventories = {
            ("core", Version("0.156.0")): core_newer,
            ("contrib", Version("0.156.0")): contrib_newer,
            ("core", Version("0.155.0")): core_older,
            ("contrib", Version("0.155.0")): contrib_older,
        }
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.156.0"), Version("0.155.0")],
                "contrib": [Version("0.156.0"), Version("0.155.0")],
            },
            inventories=inventories,
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 0
        with open(tmp_path / "collector" / "ecosystem-stats.json") as f:
            data = json.load(f)

        # Latest (0.156.0) alone only has core-nopreceiver + contrib-otlpreceiver.
        # contrib-prometheusreceiver only exists in 0.155.0, and must still be counted.
        assert data["component_count"] == 3

    def test_returns_1_when_all_versions_empty(self, tmp_path):
        inventories = {
            ("core", Version("0.151.0")): {
                "distribution": "core",
                "version": "0.151.0",
                "repository": "",
                "components": {},
            },
            ("contrib", Version("0.151.0")): {
                "distribution": "contrib",
                "version": "0.151.0",
                "repository": "",
                "components": {},
            },
            ("core", Version("0.155.0")): {
                "distribution": "core",
                "version": "0.155.0",
                "repository": "",
                "components": {},
            },
            ("contrib", Version("0.155.0")): {
                "distribution": "contrib",
                "version": "0.155.0",
                "repository": "",
                "components": {},
            },
        }
        manager = _make_mock_inventory_manager(inventories=inventories)
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        result = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert result == 1


class TestRunCollectorBuilderAuditReport:
    def test_no_report_written_without_path(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        # No stray report file anywhere when the flag isn't passed.
        assert list(tmp_path.glob("*.json")) == []

    def test_report_lists_only_latest_release_missing_components(self, tmp_path):
        # Latest (0.156.0): one component without display_name; an older version has none
        # missing, and must not leak into the latest-only report.
        core_latest = {
            "distribution": "core",
            "version": "0.156.0",
            "repository": "opentelemetry-collector",
            "components": {
                "receiver": [
                    {"name": "nopreceiver", "metadata": {"display_name": "No-op Receiver"}},
                    {"name": "mysteryreceiver", "metadata": {}},  # missing display_name
                ],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_latest = {
            "distribution": "contrib",
            "version": "0.156.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {t: [] for t in ["receiver", "processor", "exporter", "connector", "extension"]},
        }
        core_older = {
            "distribution": "core",
            "version": "0.155.0",
            "repository": "opentelemetry-collector",
            "components": {
                "receiver": [{"name": "nopreceiver", "metadata": {"display_name": "No-op Receiver"}}],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_older = {
            "distribution": "contrib",
            "version": "0.155.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {t: [] for t in ["receiver", "processor", "exporter", "connector", "extension"]},
        }
        inventories = {
            ("core", Version("0.156.0")): core_latest,
            ("contrib", Version("0.156.0")): contrib_latest,
            ("core", Version("0.155.0")): core_older,
            ("contrib", Version("0.155.0")): contrib_older,
        }
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [Version("0.156.0"), Version("0.155.0")],
                "contrib": [Version("0.156.0"), Version("0.155.0")],
            },
            inventories=inventories,
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        report_path = tmp_path / "missing.json"

        result = run_collector_builder(
            inventory_manager=manager, db_writer=db_writer, audit_report_path=str(report_path)
        )

        assert result == 0
        with open(report_path) as f:
            report = json.load(f)

        assert report["ecosystem"] == "collector"
        assert report["version"] == "v0.156.0"
        assert [c["name"] for c in report["missing"]] == ["mysteryreceiver"]

    def test_report_version_when_distributions_out_of_sync(self, tmp_path):
        v_core_new = Version("0.156.0")
        v_contrib_old = Version("0.155.0")
        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [v_core_new],
                "contrib": [v_contrib_old],
            },
            inventories={
                ("core", v_core_new): _make_core_inventory("0.156.0"),
                ("contrib", v_contrib_old): _make_contrib_inventory("0.155.0"),
            },
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        report_path = tmp_path / "missing.json"

        result = run_collector_builder(
            inventory_manager=manager, db_writer=db_writer, audit_report_path=str(report_path)
        )

        assert result == 0
        with open(report_path) as f:
            report = json.load(f)

        assert report["version"] == "contrib: v0.155.0, core: v0.156.0"

    def test_report_empty_when_all_have_display_name(self, tmp_path):
        manager = _make_mock_inventory_manager()  # default fixtures all carry display_name
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        report_path = tmp_path / "missing.json"

        run_collector_builder(inventory_manager=manager, db_writer=db_writer, audit_report_path=str(report_path))

        with open(report_path) as f:
            report = json.load(f)
        assert report["missing"] == []

    def test_report_path_inside_database_dir_fails(self, tmp_path):
        manager = _make_mock_inventory_manager()
        db_dir = tmp_path / "collector"
        db_writer = CollectorDatabaseWriter(database_dir=str(db_dir))
        # A report written inside the DB dir would get committed / change the content id.
        report_path = db_dir / "audit" / "missing.json"

        result = run_collector_builder(
            inventory_manager=manager, db_writer=db_writer, audit_report_path=str(report_path)
        )

        assert result == 1
        assert not report_path.exists()


class TestRunCollectorBuilderReadmes:
    """Mirrors test_main.py's test_run_builder_processes_readmes for the javaagent builder."""

    def test_processes_readmes_and_stamps_markdown_hash(self, tmp_path):
        version = Version("0.155.0")
        core_inventory = {
            "distribution": "core",
            "version": "0.155.0",
            "repository": "opentelemetry-collector",
            "components": {
                "receiver": [{"name": "otlpreceiver", "metadata": {"display_name": "OTLP Receiver"}}],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_inventory = {
            "distribution": "contrib",
            "version": "0.155.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {t: [] for t in ["receiver", "processor", "exporter", "connector", "extension"]},
        }

        manager = _make_mock_inventory_manager(
            versions_by_distribution={"core": [version], "contrib": [version]},
            inventories={("core", version): core_inventory, ("contrib", version): contrib_inventory},
        )
        readme_map = {"otlpreceiver": "abc123def456"}
        readme_content = "# OTLP Receiver README"
        manager.load_component_readme_map.side_effect = lambda dist, ver: readme_map if dist == "core" else {}
        manager.load_component_readme_content.return_value = readme_content

        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        exit_code = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert exit_code == 0

        # README content was loaded and published.
        manager.load_component_readme_content.assert_any_call("core", "otlpreceiver", "abc123def456")
        markdown_file = tmp_path / "collector" / "markdown" / "otlpreceiver-abc123def456.md"
        assert markdown_file.exists()
        assert markdown_file.read_text(encoding="utf-8") == readme_content

        # Hash was stamped onto the matching component's written record.
        with open(tmp_path / "collector" / "index.json") as f:
            index_data = json.load(f)
        otlp_entry = next(c for c in index_data["components"] if c["name"] == "otlpreceiver")
        assert otlp_entry["has_readme"] is True

    def test_readme_load_failure_does_not_fail_the_build(self, tmp_path):
        """A README-loading failure for one distribution must not block the whole build."""
        version = Version("0.155.0")
        manager = _make_mock_inventory_manager(versions_by_distribution={"core": [version], "contrib": [version]})
        manager.load_component_readme_map.side_effect = OSError("simulated disk error")

        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        exit_code = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert exit_code == 0
        assert (tmp_path / "collector" / "index.json").exists()


class TestReadmePublishingIsolation:
    """Regression tests for a Copilot-flagged review issue: one component's
    README failure used to abort the rest of the distribution, and a failed
    README load still left markdown_hash stamped on the component record."""

    def test_one_component_readme_failure_does_not_block_the_rest(self, tmp_path):
        """Exercises the defensive per-component OSError isolation via a mocked
        raise - the real InventoryManager.load_component_readme_content
        swallows OSError and returns None rather than raising (see
        test_failed_readme_load_does_not_stamp_markdown_hash below for that
        real, non-raising path). This test guards the isolation itself
        staying correct if that ever changes, not current production behavior."""
        version = Version("0.155.0")
        core_inventory = {
            "distribution": "core",
            "version": "0.155.0",
            "repository": "opentelemetry-collector",
            "components": {
                "receiver": [
                    {"name": "badreceiver", "metadata": {"display_name": "Bad"}},
                    {"name": "goodreceiver", "metadata": {"display_name": "Good"}},
                ],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_inventory = {
            "distribution": "contrib",
            "version": "0.155.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {t: [] for t in ["receiver", "processor", "exporter", "connector", "extension"]},
        }
        manager = _make_mock_inventory_manager(
            versions_by_distribution={"core": [version], "contrib": [version]},
            inventories={("core", version): core_inventory, ("contrib", version): contrib_inventory},
        )
        readme_map = {"badreceiver": "aaa111aaa111", "goodreceiver": "bbb222bbb222"}
        manager.load_component_readme_map.side_effect = lambda dist, ver: readme_map if dist == "core" else {}

        def load_content(dist, name, h):
            if name == "badreceiver":
                raise OSError("simulated disk error reading this one file")
            return f"# {name}"

        manager.load_component_readme_content.side_effect = load_content

        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        exit_code = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert exit_code == 0
        with open(tmp_path / "collector" / "index.json") as f:
            index_data = json.load(f)
        by_name = {c["name"]: c for c in index_data["components"]}

        # goodreceiver's README must still get published even though
        # badreceiver's failed earlier in the same distribution's loop.
        assert by_name["goodreceiver"]["has_readme"] is True
        assert by_name["badreceiver"]["has_readme"] is False

    def test_failed_readme_load_does_not_stamp_markdown_hash(self, tmp_path):
        """If content comes back None, the component must not get markdown_hash
        even though its name was present in the readme map."""
        version = Version("0.155.0")
        core_inventory = {
            "distribution": "core",
            "version": "0.155.0",
            "repository": "opentelemetry-collector",
            "components": {
                "receiver": [{"name": "otlpreceiver", "metadata": {"display_name": "OTLP"}}],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_inventory = {
            "distribution": "contrib",
            "version": "0.155.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {t: [] for t in ["receiver", "processor", "exporter", "connector", "extension"]},
        }
        manager = _make_mock_inventory_manager(
            versions_by_distribution={"core": [version], "contrib": [version]},
            inventories={("core", version): core_inventory, ("contrib", version): contrib_inventory},
        )
        # otlpreceiver is in the map, but content resolves to None (e.g. the
        # file vanished between the map scan and the read).
        manager.load_component_readme_map.side_effect = lambda dist, ver: (
            {"otlpreceiver": "abc123def456"} if dist == "core" else {}
        )
        manager.load_component_readme_content.return_value = None

        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        with open(tmp_path / "collector" / "index.json") as f:
            index_data = json.load(f)
        otlp_entry = next(c for c in index_data["components"] if c["name"] == "otlpreceiver")

        assert otlp_entry["has_readme"] is False
        # No markdown file should have been written either, since content was None.
        markdown_dir = tmp_path / "collector" / "markdown"
        assert not markdown_dir.exists() or list(markdown_dir.glob("*.md")) == []

    def test_write_markdown_failure_for_one_component_does_not_block_the_rest(self, tmp_path):
        """Closes a gap in an earlier fix, which only isolated the read call -
        a write failure (e.g. write_markdown's internal open() raising) must
        be isolated per-component too, not just the read.

        This drives the real write_markdown implementation (patching
        builtins.open selectively) rather than replacing the method with a
        fake that raises, since the real method swallows OSError internally
        and communicates failure via its return value, not an exception.
        """
        version = Version("0.155.0")
        core_inventory = {
            "distribution": "core",
            "version": "0.155.0",
            "repository": "opentelemetry-collector",
            "components": {
                "receiver": [
                    {"name": "badreceiver", "metadata": {"display_name": "Bad"}},
                    {"name": "goodreceiver", "metadata": {"display_name": "Good"}},
                ],
                "processor": [],
                "exporter": [],
                "connector": [],
                "extension": [],
            },
        }
        contrib_inventory = {
            "distribution": "contrib",
            "version": "0.155.0",
            "repository": "opentelemetry-collector-contrib",
            "components": {t: [] for t in ["receiver", "processor", "exporter", "connector", "extension"]},
        }
        manager = _make_mock_inventory_manager(
            versions_by_distribution={"core": [version], "contrib": [version]},
            inventories={("core", version): core_inventory, ("contrib", version): contrib_inventory},
        )
        readme_map = {"badreceiver": "aaa111aaa111", "goodreceiver": "bbb222bbb222"}
        manager.load_component_readme_map.side_effect = lambda dist, ver: readme_map if dist == "core" else {}
        manager.load_component_readme_content.side_effect = lambda dist, name, h: f"# {name}"

        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))

        import builtins

        real_open = builtins.open

        def selective_open(path, *args, **kwargs):
            # Match on structure (parent dir is exactly "markdown", filename
            # starts with the component name), not a raw substring check -
            # tmp_path itself is derived from this test's function name,
            # which happens to contain "markdown", so a loose substring
            # check on the full path string is not reliable here.
            p = Path(path)
            if p.parent.name == "markdown" and p.name.startswith("badreceiver-"):
                raise OSError("simulated mkdir/disk failure")
            return real_open(path, *args, **kwargs)

        with patch("builtins.open", side_effect=selective_open):
            exit_code = run_collector_builder(inventory_manager=manager, db_writer=db_writer)

        assert exit_code == 0
        with open(tmp_path / "collector" / "index.json") as f:
            index_data = json.load(f)
        by_name = {c["name"]: c for c in index_data["components"]}

        assert by_name["goodreceiver"]["has_readme"] is True
        assert by_name["badreceiver"]["has_readme"] is False

        # No markdown file should exist for the component whose write failed.
        markdown_dir = tmp_path / "collector" / "markdown"
        markdown_files = [p.name for p in markdown_dir.glob("*.md")]
        assert not any("badreceiver" in name for name in markdown_files)
        assert any("goodreceiver" in name for name in markdown_files)

    def test_out_of_sync_distribution_versions_merged_into_index(self, tmp_path):
        """When core releases ahead of contrib, index.json merges the latest of each distribution."""
        v_core_new = Version("0.156.0")
        v_both_old = Version("0.155.0")

        manager = _make_mock_inventory_manager(
            versions_by_distribution={
                "core": [v_core_new, v_both_old],
                "contrib": [v_both_old],
            },
            inventories={
                ("core", v_core_new): _make_core_inventory("0.156.0"),
                ("core", v_both_old): _make_core_inventory("0.155.0"),
                ("contrib", v_both_old): _make_contrib_inventory("0.155.0"),
            },
            manifests={(d, v): [] for d in ("core", "contrib") for v in (v_core_new, v_both_old)},
        )

        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        exit_code = run_collector_builder(inventory_manager=manager, db_writer=db_writer)
        assert exit_code == 0

        # index.json must include both core (from 0.156.0) and contrib (from 0.155.0)
        with open(tmp_path / "collector" / "index.json") as f:
            index_data = json.load(f)

        component_ids = {c["id"] for c in index_data["components"]}
        assert "core-nopreceiver" in component_ids
        assert "contrib-otlpreceiver" in component_ids
        assert index_data["taxonomy"]["distributions"] == ["contrib", "core"]

        # versions-index.json must track per-distribution latest and per-version distributions
        with open(tmp_path / "collector" / "versions-index.json") as f:
            versions_data = json.load(f)

        assert versions_data["distributions"] == {
            "contrib": {"latest": "0.155.0"},
            "core": {"latest": "0.156.0"},
        }
        v_map = {entry["version"]: entry for entry in versions_data["versions"]}
        assert v_map["0.156.0"]["distributions"] == ["core"]
        assert v_map["0.155.0"]["distributions"] == ["core", "contrib"]


def _entry(component_type, source, name):
    return {"type": component_type, "source": source, "name": name}


def _load_index(tmp_path):
    with open(tmp_path / "collector" / "index.json") as f:
        return {c["id"]: c for c in json.load(f)["components"]}


class TestManifestMembership:
    """Distribution membership comes from manifests, tracked apart from source inventories."""

    V_OLD = Version("0.155.0")
    V_NEW = Version("0.156.0")

    def _build(self, tmp_path, manifests, versions=None):
        versions = versions or [self.V_NEW, self.V_OLD]
        manager = _make_mock_inventory_manager(
            versions_by_distribution={"core": versions, "contrib": versions},
            inventories={
                (dist, v): make(str(v))
                for v in versions
                for dist, make in (("core", _make_core_inventory), ("contrib", _make_contrib_inventory))
            },
            manifests=manifests,
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        return run_collector_builder(inventory_manager=manager, db_writer=db_writer)

    def test_manifests_lagging_source_apply_latest_manifest_to_active_catalog(self, tmp_path):
        # Source is at 0.156.0 but the releases repo has only tagged 0.155.0.
        manifests = {
            ("core", self.V_OLD): [_entry("receiver", "core", "nopreceiver")],
            ("contrib", self.V_OLD): [_entry("receiver", "contrib", "otlpreceiver")],
            ("otlp", self.V_OLD): [_entry("receiver", "contrib", "otlpreceiver")],
        }
        assert self._build(tmp_path, manifests) == 0

        index = _load_index(tmp_path)
        assert index["contrib-otlpreceiver"]["distributions"] == ["contrib", "otlp"]
        assert index["core-nopreceiver"]["distributions"] == ["core"]
        # Shipped nowhere: an authoritative empty list, not a fallback to the source repository.
        assert index["contrib-prometheusreceiver"]["distributions"] == []

        with open(tmp_path / "collector" / "versions-index.json") as f:
            versions = json.load(f)
        assert versions["distributions"]["otlp"] == {"latest": "0.155.0"}
        assert versions["distributions"]["core"] == {"latest": "0.156.0"}
        # The version with no manifests yet lists only its source distributions.
        assert {v["version"]: v["distributions"] for v in versions["versions"]}["0.156.0"] == ["core", "contrib"]

    def test_historical_bundles_keep_version_specific_membership(self, tmp_path):
        manifests = {
            ("otlp", self.V_OLD): [_entry("receiver", "contrib", "otlpreceiver")],
            ("otlp", self.V_NEW): [_entry("receiver", "contrib", "prometheusreceiver")],
            ("core", self.V_OLD): [],
            ("core", self.V_NEW): [],
            ("contrib", self.V_OLD): [],
            ("contrib", self.V_NEW): [],
        }
        assert self._build(tmp_path, manifests) == 0

        with open(tmp_path / "collector" / "versions-index.json") as f:
            versions = {v["version"]: v for v in json.load(f)["versions"]}
        for version, shipped in (("0.155.0", "contrib-otlpreceiver"), ("0.156.0", "contrib-prometheusreceiver")):
            path = tmp_path / "collector" / "bundles" / f"{version}-{versions[version]['bundle_hash']}.json"
            with open(path) as f:
                bundle = {c["id"]: c for c in json.load(f)}
            assert [i for i, c in bundle.items() if "otlp" in c["distributions"]] == [shipped]

    def test_manifest_for_newer_source_version_does_not_hide_older_populated_catalog(self, tmp_path):
        """A manifest at a version with no contrib source must not select an empty contrib catalog."""
        versions = {"core": [self.V_NEW, self.V_OLD], "contrib": [self.V_OLD]}
        manager = _make_mock_inventory_manager(
            versions_by_distribution=versions,
            inventories={
                ("core", self.V_NEW): _make_core_inventory("0.156.0"),
                ("core", self.V_OLD): _make_core_inventory("0.155.0"),
                ("contrib", self.V_OLD): _make_contrib_inventory("0.155.0"),
            },
            manifests={
                (d, v): [_entry("receiver", "core", "nopreceiver")] if d == "otlp" else []
                for d in MANIFEST_DISTRIBUTIONS
                for v in (self.V_NEW, self.V_OLD)
            },
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        assert run_collector_builder(inventory_manager=manager, db_writer=db_writer) == 0

        index = _load_index(tmp_path)
        assert index["core-nopreceiver"]["distributions"] == ["otlp"]
        # Contrib has no 0.156.0 source, but its 0.155.0 catalog stays in the active catalog.
        assert "contrib-otlpreceiver" in index

    def test_fails_without_any_manifests(self, tmp_path):
        assert self._build(tmp_path, manifests={}) == 1

    def test_fails_when_older_version_has_no_manifests(self, tmp_path):
        manifests = {(d, self.V_NEW): [] for d in MANIFEST_DISTRIBUTIONS}
        assert self._build(tmp_path, manifests) == 1

    def test_fails_when_introduced_distribution_loses_its_manifest(self, tmp_path):
        manifests = {(d, self.V_OLD): [] for d in MANIFEST_DISTRIBUTIONS}
        manifests.update({(d, self.V_NEW): [] for d in MANIFEST_DISTRIBUTIONS if d != "k8s"})
        assert self._build(tmp_path, manifests) == 1

    def test_distribution_introduced_later_is_not_a_gap(self, tmp_path):
        manifests = {(d, self.V_OLD): [] for d in MANIFEST_DISTRIBUTIONS if d != "prometheus"}
        manifests.update({(d, self.V_NEW): [] for d in MANIFEST_DISTRIBUTIONS})
        assert self._build(tmp_path, manifests) == 0

    def test_patch_release_of_one_repository_may_lack_manifests(self, tmp_path):
        """The releases repo tags paired releases only, so contrib-only patch versions have none."""
        patch = Version("0.155.1")
        versions = {"core": [self.V_NEW, self.V_OLD], "contrib": [self.V_NEW, patch, self.V_OLD]}
        manager = _make_mock_inventory_manager(
            versions_by_distribution=versions,
            inventories={
                ("core", self.V_NEW): _make_core_inventory("0.156.0"),
                ("core", self.V_OLD): _make_core_inventory("0.155.0"),
                ("contrib", self.V_NEW): _make_contrib_inventory("0.156.0"),
                ("contrib", patch): _make_contrib_inventory("0.155.1"),
                ("contrib", self.V_OLD): _make_contrib_inventory("0.155.0"),
            },
            manifests={(d, v): [] for d in MANIFEST_DISTRIBUTIONS for v in (self.V_NEW, self.V_OLD)},
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        assert run_collector_builder(inventory_manager=manager, db_writer=db_writer) == 0

        with open(tmp_path / "collector" / "versions-index.json") as f:
            listed = {v["version"]: v["distributions"] for v in json.load(f)["versions"]}
        assert listed["0.155.1"] == ["contrib"]

    def test_unresolved_manifest_member_fails_the_build(self, tmp_path):
        manifests = {(d, v): [] for d in MANIFEST_DISTRIBUTIONS for v in (self.V_NEW, self.V_OLD)}
        manifests[("otlp", self.V_NEW)] = [_entry("receiver", "contrib", "filelogreceiver")]
        assert self._build(tmp_path, manifests) == 1

    def test_manifest_members_resolve_from_the_patch_release_of_a_repository(self, tmp_path):
        """Contrib shipped 0.155.1 for the 0.155.0 release, so its components come from there."""
        patch = Version("0.155.1")
        manager = _make_mock_inventory_manager(
            versions_by_distribution={"core": [self.V_OLD], "contrib": [patch]},
            inventories={
                ("core", self.V_OLD): _make_core_inventory("0.155.0"),
                ("contrib", patch): _make_contrib_inventory("0.155.1"),
            },
            manifests={
                ("core", self.V_OLD): [_entry("receiver", "core", "nopreceiver")],
                ("otlp", self.V_OLD): [_entry("receiver", "contrib", "otlpreceiver")],
                **{(d, self.V_OLD): [] for d in MANIFEST_DISTRIBUTIONS if d not in ("core", "otlp")},
            },
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        assert run_collector_builder(inventory_manager=manager, db_writer=db_writer) == 0

        with open(tmp_path / "collector" / "versions-index.json") as f:
            versions = {v["version"]: v for v in json.load(f)["versions"]}
        assert versions["0.155.0"]["distributions"] == ["core", "contrib", "otlp", "k8s", "prometheus", "ebpf-profiler"]
        path = tmp_path / "collector" / "bundles" / f"0.155.0-{versions['0.155.0']['bundle_hash']}.json"
        with open(path) as f:
            bundle = {c["id"]: c for c in json.load(f)}
        assert bundle["contrib-otlpreceiver"]["distributions"] == ["otlp"]

    def test_versions_without_manifests_carry_the_latest_earlier_membership(self, tmp_path):
        """Details load the latest source record, so it must agree with the active catalog."""
        patch = Version("0.155.1")
        versions = {"core": [self.V_OLD], "contrib": [patch, self.V_OLD]}
        manager = _make_mock_inventory_manager(
            versions_by_distribution=versions,
            inventories={
                ("core", self.V_OLD): _make_core_inventory("0.155.0"),
                ("contrib", self.V_OLD): _make_contrib_inventory("0.155.0"),
                ("contrib", patch): _make_contrib_inventory("0.155.1"),
            },
            manifests={
                **{(d, self.V_OLD): [] for d in MANIFEST_DISTRIBUTIONS},
                ("otlp", self.V_OLD): [_entry("receiver", "contrib", "otlpreceiver")],
            },
        )
        db_writer = CollectorDatabaseWriter(database_dir=str(tmp_path / "collector"))
        assert run_collector_builder(inventory_manager=manager, db_writer=db_writer) == 0

        with open(tmp_path / "collector" / "versions-index.json") as f:
            listed = {v["version"]: v for v in json.load(f)["versions"]}
        # Only the distributions the version actually published are listed.
        assert listed["0.155.1"]["distributions"] == ["contrib"]
        with open(tmp_path / "collector" / "versions" / "0.155.1-index.json") as f:
            ids = json.load(f)["components"]
        with open(
            tmp_path
            / "collector"
            / "components"
            / "contrib-otlpreceiver"
            / f"contrib-otlpreceiver-{ids['contrib-otlpreceiver']}.json"
        ) as f:
            assert json.load(f)["status"]["distributions"] == ["otlp"]
        assert _load_index(tmp_path)["contrib-otlpreceiver"]["distributions"] == ["otlp"]


class TestLambdaLayers:
    def _build(self, tmp_path, layer_versions):
        """Build with the given layers, all pinned to Collector 0.155.0."""
        manager = _make_mock_inventory_manager()
        load_inventory = manager.load_versioned_inventory.side_effect
        manager.list_inventory_versions.return_value = [Version(v) for v in layer_versions]
        manager.load_layer_manifest.side_effect = lambda version: {
            "version": str(version),
            "repository": "opentelemetry-lambda",
            "source_ref": f"layer-collector/{version}",
            "upstream": {"core": "0.155.0", "contrib": "0.155.0"},
            "components": [
                _entry("processor", "lambda", "decoupleprocessor"),
                _entry("receiver", "contrib", "otlpreceiver"),
            ],
        }
        lambda_inventory = {
            "repository": "opentelemetry-lambda",
            "components": {"processor": [{"name": "decoupleprocessor", "metadata": {"type": "decouple"}}]},
        }
        manager.load_versioned_inventory.side_effect = lambda dist, version: (
            lambda_inventory if dist == "lambda" else load_inventory(dist, version)
        )
        assert run_collector_builder(manager, CollectorDatabaseWriter(database_dir=str(tmp_path))) == 0
        return json.loads((tmp_path / "versions-index.json").read_text())

    def test_layer_is_published_under_the_collector_release_it_pins(self, tmp_path):
        index = self._build(tmp_path, ["0.27.0", "0.26.0"])

        assert index["distributions"]["lambda"] == {"latest": "0.155.0"}
        newest, pinned = index["versions"]
        assert "lambda" not in newest["distributions"]
        assert "distribution_releases" not in newest
        assert "lambda" in pinned["distributions"]
        assert pinned["distribution_releases"] == {"lambda": ["0.27.0", "0.26.0"]}

        manifest = json.loads((tmp_path / "versions/0.155.0-index.json").read_text())["components"]
        component_id = "lambda-decoupleprocessor"
        component = json.loads(
            (tmp_path / f"components/{component_id}/{component_id}-{manifest[component_id]}.json").read_text()
        )
        assert component["source_url"] == (
            "https://github.com/open-telemetry/opentelemetry-lambda/tree/layer-collector/0.27.0"
            "/collector/processor/decoupleprocessor"
        )

    def test_active_catalog_uses_the_latest_layer(self, tmp_path):
        self._build(tmp_path, ["0.26.0"])
        members = {
            c["id"]
            for c in json.loads((tmp_path / "index.json").read_text())["components"]
            if "lambda" in c["distributions"]
        }
        assert members == {"lambda-decoupleprocessor", "contrib-otlpreceiver"}
