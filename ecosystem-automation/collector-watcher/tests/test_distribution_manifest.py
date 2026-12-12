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
"""Tests for releases-repo distribution manifests."""

from unittest.mock import MagicMock

import pytest
import yaml
from collector_watcher.distribution_manifest import DistributionManifestSync, external_component_name, parse_manifest
from collector_watcher.inventory_manager import InventoryManager
from semantic_version import Version

MANIFEST = """
dist:
  name: otelcol-test
receivers:
  - gomod: go.opentelemetry.io/collector/receiver/otlpreceiver v0.162.0
  - gomod: github.com/open-telemetry/opentelemetry-collector-contrib/receiver/prometheusreceiver v0.162.0
  - gomod: github.com/prometheus/prometheus-opentelemetry-collector/receivers/yace v0.2.0
extensions:
  - gomod: github.com/open-telemetry/opentelemetry-collector-contrib/extension/storage/filestorage v0.162.0
providers:
  - gomod: go.opentelemetry.io/collector/confmap/provider/envprovider v1.68.0
"""


def test_parse_manifest_resolves_core_contrib_and_nested():
    parsed = parse_manifest(MANIFEST)
    assert parsed["components"] == [
        {"type": "extension", "source": "contrib", "name": "filestorage"},
        {"type": "receiver", "source": "contrib", "name": "prometheusreceiver"},
        {"type": "receiver", "source": "core", "name": "otlpreceiver"},
    ]
    module = "github.com/prometheus/prometheus-opentelemetry-collector/receivers/yace"
    assert parsed["external"] == [
        {
            "type": "receiver",
            "source": "external",
            "name": external_component_name("receiver", module),
            "module": module,
            "module_version": "v0.2.0",
        }
    ]


def test_sync_is_idempotent_and_skips_missing_manifests(tmp_path):
    inventory = InventoryManager(str(tmp_path))
    sync = DistributionManifestSync.__new__(DistributionManifestSync)
    sync.inventory_manager = inventory
    sync.detector = MagicMock()
    sync.detector.read_file_at_ref.side_effect = lambda ref, path: MANIFEST if ref == "v0.162.0" else None

    assert sync.sync_version("otlp", Version("0.162.0")) is True
    assert sync.sync_version("otlp", Version("0.162.0")) is False  # already recorded
    assert sync.sync_version("otlp", Version("0.100.0")) is False  # distribution did not exist yet
    assert not inventory.distribution_manifest_exists("otlp", Version("0.100.0"))

    loaded = inventory.load_distribution_manifest("otlp", Version("0.162.0"))
    assert {"type": "receiver", "source": "core", "name": "otlpreceiver"} in loaded
    assert inventory.load_distribution_manifest("otlp", Version("0.100.0")) is None


def test_default_versions_ignore_manifest_only_core_contrib_directories(tmp_path):
    inventory = InventoryManager(str(tmp_path))
    scanned = Version("0.161.0")
    inventory.save_versioned_inventory("core", scanned, {}, "opentelemetry-collector")
    # A manifest written ahead of the source scan must not make 0.162.0 look tracked.
    inventory.save_distribution_manifest("contrib", Version("0.162.0"), "opentelemetry-collector-releases", [], [])
    sync = DistributionManifestSync.__new__(DistributionManifestSync)
    sync.inventory_manager = inventory
    sync.detector = MagicMock()
    sync.detector.read_file_at_ref.return_value = MANIFEST

    assert sync.sync(["otlp"]) == 1
    assert inventory.distribution_manifest_exists("otlp", scanned)
    assert not inventory.distribution_manifest_exists("otlp", Version("0.162.0"))


def test_external_identity_is_version_independent_and_qualified_by_module_and_type():
    module = "github.com/vendor/a/receivers/yace"
    same_name = "github.com/vendor/b/receivers/yace"
    assert external_component_name("receiver", module) != external_component_name("receiver", same_name)
    assert external_component_name("receiver", module) != external_component_name("exporter", module)
    parsed = parse_manifest(MANIFEST + "\nconnectors:\n  - gomod: go.example.com/connector v0.1.0\n")
    assert {c["type"] for c in parsed["external"]} == {"receiver", "connector"}
    assert (
        parse_manifest(MANIFEST.replace("v0.2.0", "v0.3.0"))["external"][0]["name"]
        == (parse_manifest(MANIFEST)["external"][0]["name"])
    )


def test_external_missing_version_is_not_silently_published():
    with pytest.raises(ValueError, match="versioned gomod"):
        parse_manifest("receivers:\n  - gomod: github.com/vendor/receiver\n")


def test_legacy_manifest_is_reextracted_once_and_loader_requires_migration(tmp_path):
    inventory = InventoryManager(str(tmp_path))
    version = Version("0.162.0")
    path = inventory.get_version_dir("prometheus", version) / inventory.DISTRIBUTION_MANIFEST_FILE
    path.parent.mkdir(parents=True)
    path.write_text(yaml.safe_dump({"components": [], "external": ["github.com/vendor/receiver"]}))
    with pytest.raises(ValueError, match="re-extract manifests"):
        inventory.load_distribution_manifest("prometheus", version)
    sync = DistributionManifestSync.__new__(DistributionManifestSync)
    sync.inventory_manager = inventory
    sync.detector = MagicMock()
    sync.detector.read_file_at_ref.return_value = MANIFEST
    assert sync.sync_version("prometheus", version)
    assert not sync.sync_version("prometheus", version)
    sync.detector.read_file_at_ref.assert_called_once()
    entries = inventory.load_distribution_manifest("prometheus", version)
    assert len(entries) == 4
    assert entries[-1]["module_version"] == "v0.2.0"


def test_legacy_manifest_without_external_components_remains_readable(tmp_path):
    inventory = InventoryManager(str(tmp_path))
    version = Version("0.162.0")
    path = inventory.get_version_dir("otlp", version) / inventory.DISTRIBUTION_MANIFEST_FILE
    path.parent.mkdir(parents=True)
    path.write_text("components: []\nexternal: []\n")
    assert inventory.load_distribution_manifest("otlp", version) == []
