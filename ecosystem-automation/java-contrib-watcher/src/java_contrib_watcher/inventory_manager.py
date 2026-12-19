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
"""Versioned storage for Java Contrib component metadata."""

from pathlib import Path

import yaml
from semantic_version import Version
from watcher_common.fileio import atomic_write
from watcher_common.inventory_manager import BaseInventoryManager


class InventoryManager(BaseInventoryManager):
    """Write one sorted component inventory for each Java Contrib release."""

    FILE_NAME = "components.yaml"

    def __init__(self, inventory_dir: str = "ecosystem-registry/java/contrib"):
        """Set the root directory for versioned component inventories."""
        super().__init__(inventory_dir)

    def version_exists(self, version: Version) -> bool:
        """Return whether the release already has a components file."""
        return (self.get_version_dir(version) / self.FILE_NAME).is_file()

    def save_components(self, version: Version, components: list[dict]) -> Path:
        """Write components.yaml with components sorted by their stable name."""
        names = [component.get("name") for component in components]
        if any(not isinstance(name, str) or not name.strip() for name in names):
            raise ValueError("Every component must have a non-empty name")
        if len(names) != len(set(names)):
            raise ValueError("Component names must be unique within a release")

        path = self.get_version_dir(version) / self.FILE_NAME
        payload = {"components": sorted(components, key=lambda component: component["name"])}
        content = yaml.safe_dump(payload, default_flow_style=False, sort_keys=False, allow_unicode=True)
        atomic_write(path, content.encode("utf-8"))
        return path
