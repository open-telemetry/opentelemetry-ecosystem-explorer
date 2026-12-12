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
"""End-to-end coverage for manifest-only external Collector components (no network)."""

import json
from pathlib import Path

from collector_watcher.distribution_manifest import parse_manifest
from collector_watcher.inventory_manager import InventoryManager
from collector_watcher.type_defs import MANIFEST_DISTRIBUTIONS
from explorer_db_builder.collector_builder import run_collector_builder
from explorer_db_builder.collector_database_writer import CollectorDatabaseWriter
from semantic_version import Version


def test_prometheus_release_publishes_all_18_components_and_pinned_source_links(tmp_path):
    # Copied from collector-releases v0.166.0, not a hand-built approximation of membership.
    manifest = Path(__file__).parent / "fixtures" / "otelcol-prometheus-v0.166.0.yaml"
    parsed = parse_manifest(manifest.read_text())
    inventory = InventoryManager(str(tmp_path / "registry"))
    version = Version("0.166.0")
    for source in ("core", "contrib"):
        components = {}
        for entry in parsed["components"]:
            if entry["source"] == source:
                components.setdefault(entry["type"], []).append({"name": entry["name"]})
        inventory.save_versioned_inventory(source, version, components, f"opentelemetry-collector-{source}")
    for distribution in MANIFEST_DISTRIBUTIONS:
        inventory.save_distribution_manifest(
            distribution,
            version,
            "opentelemetry-collector-releases",
            parsed["components"] if distribution == "prometheus" else [],
            parsed["external"] if distribution == "prometheus" else [],
        )
    database = tmp_path / "database"
    writer = CollectorDatabaseWriter(str(database))
    assert run_collector_builder(inventory, writer) == 0
    active = json.loads((database / "index.json").read_text())["components"]
    shipped = [c for c in active if "prometheus" in c["distributions"]]
    assert len(shipped) == 18
    external = [c for c in shipped if c["distribution"] == "external"]
    assert {c["display_name"] for c in external} == {"blackbox", "ecs", "mysqld", "postgres", "stackdriver", "yace"}
    assert "core-otlpreceiver" in {c["id"] for c in shipped}
    version_index = json.loads((database / "versions" / "0.166.0-index.json").read_text())
    for component in external:
        cid = component["id"]
        content = json.loads(
            (database / "components" / cid / f"{cid}-{version_index['components'][cid]}.json").read_text()
        )
        assert content["metadata_available"] is False
        assert content["module_versions"] == {"prometheus": "v0.3.0"}
        assert "receivers/" + component["display_name"] + "/v0.3.0" in content["source_urls"]["v0.3.0"]
        assert component["signals"] == []
        assert component["stability"] is None
    version_list = json.loads((database / "versions-index.json").read_text())
    bundle_hash = version_list["versions"][0]["bundle_hash"]
    bundle = json.loads((database / "bundles" / f"0.166.0-{bundle_hash}.json").read_text())
    assert {c["id"] for c in bundle} == {c["id"] for c in shipped}
    before = {str(file.relative_to(database)): file.read_bytes() for file in database.rglob("*") if file.is_file()}
    assert run_collector_builder(inventory, CollectorDatabaseWriter(str(database))) == 0
    after = {str(file.relative_to(database)): file.read_bytes() for file in database.rglob("*") if file.is_file()}
    assert after == before
