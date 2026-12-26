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
"""Tests for Java Contrib release synchronization."""

from unittest.mock import Mock

import pytest
import yaml
from java_contrib_watcher.inventory_manager import InventoryManager
from java_contrib_watcher.sync import ComponentSync
from semantic_version import Version


def test_sync_writes_new_release_sorted_by_component_name(tmp_path):
    client = Mock()
    client.get_latest_release_tag.return_value = "v1.64.0"
    client.fetch_components.return_value = [
        {"name": "zeta", "source_path": "zeta"},
        {"name": "alpha", "source_path": "alpha", "component_types": ["library"]},
    ]
    inventory = InventoryManager(str(tmp_path))

    summary = ComponentSync(client, inventory).sync()

    output = yaml.safe_load((tmp_path / "v1.64.0" / "components.yaml").read_text(encoding="utf-8"))
    assert summary == {"new_release": "1.64.0", "skipped_no_metadata": None}
    assert [component["name"] for component in output["components"]] == ["alpha", "zeta"]
    client.fetch_components.assert_called_once_with("v1.64.0")


def test_sync_skips_release_that_is_already_tracked(tmp_path):
    client = Mock()
    client.get_latest_release_tag.return_value = "v1.64.0"
    inventory = InventoryManager(str(tmp_path))
    inventory.save_components(Version("1.64.0"), [{"name": "alpha"}])

    summary = ComponentSync(client, inventory).sync()

    assert summary == {"new_release": None, "skipped_no_metadata": None}
    client.fetch_components.assert_not_called()


def test_sync_does_not_write_empty_registry_for_release_without_metadata(tmp_path):
    client = Mock()
    client.get_latest_release_tag.return_value = "v1.63.0"
    client.fetch_components.return_value = []
    inventory = InventoryManager(str(tmp_path))

    summary = ComponentSync(client, inventory).sync()

    assert summary == {"new_release": None, "skipped_no_metadata": "1.63.0"}
    assert not (tmp_path / "v1.63.0").exists()


def test_sync_handles_repository_without_releases(tmp_path):
    client = Mock()
    client.get_latest_release_tag.return_value = None
    inventory = InventoryManager(str(tmp_path))

    summary = ComponentSync(client, inventory).sync()

    assert summary == {"new_release": None, "skipped_no_metadata": None}
    client.fetch_components.assert_not_called()


@pytest.mark.parametrize("tag", ["preview", "v1.64.0-alpha.1"])
def test_sync_rejects_non_release_tags(tmp_path, tag):
    client = Mock()
    client.get_latest_release_tag.return_value = tag
    inventory = InventoryManager(str(tmp_path))

    with pytest.raises(ValueError, match="semantic versioning|must be stable"):
        ComponentSync(client, inventory).sync()
