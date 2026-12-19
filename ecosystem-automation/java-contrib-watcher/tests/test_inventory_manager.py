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
"""Tests for Java Contrib registry output."""

import pytest
import yaml
from java_contrib_watcher.inventory_manager import InventoryManager
from semantic_version import Version


def test_save_components_sorts_by_name_and_writes_expected_layout(tmp_path):
    inventory = InventoryManager(str(tmp_path))
    components = [
        {"name": "zeta", "source_path": "zeta"},
        {"name": "alpha", "source_path": "alpha", "component_types": ["library"]},
    ]

    path = inventory.save_components(Version("1.64.0"), components)

    assert path == tmp_path / "v1.64.0" / "components.yaml"
    assert inventory.version_exists(Version("1.64.0"))
    assert yaml.safe_load(path.read_text(encoding="utf-8")) == {"components": [components[1], components[0]]}
    assert "name: alpha" in path.read_text(encoding="utf-8")
    assert path.read_text(encoding="utf-8").index("name: alpha") < path.read_text(encoding="utf-8").index("name: zeta")


def test_save_components_rejects_duplicate_names(tmp_path):
    inventory = InventoryManager(str(tmp_path))

    with pytest.raises(ValueError, match="unique"):
        inventory.save_components(Version("1.64.0"), [{"name": "same"}, {"name": "same"}])
