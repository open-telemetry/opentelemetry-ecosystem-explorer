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
"""Orchestrates the Ruby database build pipeline."""

from typing import Any, Optional

from ruby_watcher.gem_version import gem_version_key
from ruby_watcher.inventory_manager import InventoryManager

from explorer_db_builder.package_index_builder import build_package_index
from explorer_db_builder.ruby_database_writer import RubyDatabaseWriter

REGISTRY_DIR = "ecosystem-registry/ruby"

# No versioned URLs here: they would give every release its own package file. The frontend builds them.
PACKAGE_FIELDS = (
    "name",
    "description",
    "component_type",
    "repository",
    "source_path",
    "required_ruby_version",
)


def make_package(release: dict[str, Any]) -> dict[str, Any]:
    """Reduce one registry release to the published gem metadata."""
    return {field: release[field] for field in PACKAGE_FIELDS if field in release}


def make_index_package(package: dict[str, Any], releases: list[dict[str, str]]) -> dict[str, Any]:
    """Build a gem's index.json entry from its latest release's metadata.

    Raises:
        ValueError: If the release has no component type, which the list page groups by.
    """
    if not package.get("component_type"):
        raise ValueError(f"Registry entry for {package['name']} has no component_type")
    return {
        "name": package["name"],
        "description": package.get("description"),
        "component_type": package["component_type"],
        "version": releases[0]["version"],
        "releases": releases,
    }


def sort_versions(package_name: str, versions: list[str]) -> list[str]:
    """Order version strings newest first, the way RubyGems does.

    Raises:
        ValueError: If a string is not a gem version.
    """
    return sorted(versions, key=gem_version_key, reverse=True)


def run_ruby_builder(
    inventory_manager: Optional[InventoryManager] = None,
    db_writer: Optional[RubyDatabaseWriter] = None,
    clean: bool = False,
) -> int:
    """Run the Ruby database build.

    Args:
        inventory_manager: Optional inventory manager (for testing).
        db_writer: Optional database writer (for testing).
        clean: If True, wipe the output directory before building.

    Returns:
        Exit code (0 for success, 1 for failure).
    """
    return build_package_index(
        "ruby",
        inventory_manager or InventoryManager(registry_dir=REGISTRY_DIR),
        db_writer or RubyDatabaseWriter(),
        make_package=make_package,
        make_index_package=make_index_package,
        sort_versions=sort_versions,
        clean=clean,
    )
