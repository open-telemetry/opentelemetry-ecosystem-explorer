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


class InventoryManager:
    """Write one sorted component inventory for each Java Contrib release."""

    FILE_NAME = "components.yaml"

    def __init__(self, inventory_dir: str = "ecosystem-registry/java/contrib"):
        """Set the root directory for versioned component inventories."""
        self.inventory_dir = Path(inventory_dir)

    def get_version_dir(self, version: Version) -> Path:
        """Return the registry directory for a release version."""
        return self.inventory_dir / f"v{version}"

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
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {"components": sorted(components, key=lambda component: component["name"])}
        with path.open("w", encoding="utf-8") as file:
            yaml.safe_dump(payload, file, default_flow_style=False, sort_keys=False, allow_unicode=True)
        return path
