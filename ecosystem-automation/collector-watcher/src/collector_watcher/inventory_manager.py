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
"""Inventory management for component tracking."""

import logging
import shutil
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import yaml
from semantic_version import Version
from watcher_common.fileio import atomic_write
from watcher_common.readme_store import (
    ReadmeStore,
    parse_readme_filename,
    read_readme_index,
    sanitize_name,
    write_readme_index,
)

from .type_defs import COMPONENT_TYPES, LAMBDA_DISTRIBUTION, DistributionName, ManifestDistributionName

logger = logging.getLogger(__name__)


class InventoryManager:
    """Manages component inventory storage and retrieval."""

    README_DIR = "readmes"
    README_INDEX_FILE = "component-readmes.yaml"
    DISTRIBUTION_MANIFEST_FILE = "manifest.yaml"

    def __init__(self, inventory_dir: str = "ecosystem-registry/collector"):
        """
        Args:
            inventory_dir: Base directory for versioned metadata
        """
        self.inventory_dir = Path(inventory_dir)

    def get_version_dir(self, distribution: DistributionName, version: Version) -> Path:
        """
        Get the directory path for a specific distribution and version.

        Args:
            distribution: Distribution name (core or contrib)
            version: Version object

        Returns:
            Path to version directory (with 'v' prefix)
        """
        return self.inventory_dir / distribution / f"v{version}"

    def meta_schemas_dir(self) -> Path:
        """
        Return the content-addressable schema storage directory.

        The schema is stored once per distinct content as ``{hash}.yaml``,
        not once per version. A component YAML's ``schema_hash`` field
        directly identifies its schema file at
        ``meta_schemas_dir() / f"{schema_hash}.yaml"``.
        """
        return self.inventory_dir / "meta" / "schemas"

    def prune_orphan_schemas(self) -> int:
        """
        Delete schema files in ``meta/schemas/`` no longer referenced by any
        component YAML.

        Walks every distribution's version directories, collects the set of
        ``schema_hash`` values referenced by component YAMLs, then removes any
        ``meta/schemas/{hash}.yaml`` whose hash is not in that set. Should be
        called after deleting a version (release backfill, snapshot cleanup)
        to reclaim files that lost their last reference.

        Returns:
            Number of orphan schema files deleted.
        """
        schemas_dir = self.meta_schemas_dir()
        if not schemas_dir.exists():
            return 0

        referenced: set[str] = set()
        if self.inventory_dir.exists():
            for dist_dir in self.inventory_dir.iterdir():
                if not dist_dir.is_dir() or dist_dir.name == "meta":
                    continue
                for version_dir in dist_dir.iterdir():
                    if not version_dir.is_dir():
                        continue
                    for component_file in version_dir.glob("*.yaml"):
                        try:
                            with open(component_file, encoding="utf-8") as f:
                                data = yaml.safe_load(f) or {}
                        except yaml.YAMLError:
                            continue
                        schema_hash = data.get("schema_hash")
                        if schema_hash and schema_hash != "unknown":
                            referenced.add(schema_hash)

        removed = 0
        for stored in schemas_dir.glob("*.yaml"):
            if stored.stem not in referenced:
                stored.unlink()
                removed += 1

        return removed

    def save_versioned_inventory(
        self,
        distribution: DistributionName,
        version: Version,
        components: dict[str, list[dict[str, Any]]],
        repository: str,
        schema_hash: str = "unknown",
    ) -> None:
        """
        Save inventory for a specific distribution and version.

        Args:
            distribution: Distribution name (core or contrib)
            version: Version object
            components: Dictionary of component type to component list
            repository: Name of the repository being scanned
            schema_hash: 12-char hex hash of metadata-schema.yaml at scan time,
                         or "unknown" when the schema file was absent in the repo
        """
        version_dir = self.get_version_dir(distribution, version)
        version_dir.mkdir(parents=True, exist_ok=True)

        for component_type in COMPONENT_TYPES:
            component_list = components.get(component_type, [])
            file_path = version_dir / f"{component_type}.yaml"

            component_data = {
                "distribution": distribution,
                "version": str(version),
                "repository": repository,
                "component_type": component_type,
                "schema_hash": schema_hash,
                "components": component_list,
            }

            with open(file_path, "w", encoding="utf-8") as f:
                yaml.dump(component_data, f, default_flow_style=False, sort_keys=False, allow_unicode=True)

    def load_versioned_inventory(self, distribution: DistributionName, version: Version) -> dict[str, Any]:
        """
        Load inventory for a specific distribution and version.

        Args:
            distribution: Distribution name
            version: Version object

        Returns:
            Inventory dictionary with all components, or empty structure if it doesn't exist.
            Includes schema_hash field (defaults to "unknown" for files written before
            schema fingerprinting was introduced).
        """
        version_dir = self.get_version_dir(distribution, version)

        if not version_dir.exists():
            return {"distribution": distribution, "version": str(version), "schema_hash": "unknown", "components": {}}

        components = {}
        repository = ""
        schema_hash = "unknown"

        for component_type in COMPONENT_TYPES:
            file_path = version_dir / f"{component_type}.yaml"

            if file_path.exists():
                with open(file_path, encoding="utf-8") as f:
                    data = yaml.safe_load(f) or {}
                    components[component_type] = data.get("components", [])
                    if not repository:
                        repository = data.get("repository", "")
                    if schema_hash == "unknown":
                        schema_hash = data.get("schema_hash", "unknown")
            else:
                components[component_type] = []

        return {
            "distribution": distribution,
            "version": str(version),
            "repository": repository,
            "schema_hash": schema_hash,
            "components": components,
        }

    def distribution_manifest_exists(self, distribution: ManifestDistributionName, version: Version) -> bool:
        """Whether this release's manifest record has been written for ``distribution``."""
        return (self.get_version_dir(distribution, version) / self.DISTRIBUTION_MANIFEST_FILE).is_file()

    def save_distribution_manifest(
        self,
        distribution: ManifestDistributionName,
        version: Version,
        repository: str,
        components: list[dict[str, str]],
        external: list[str],
    ) -> None:
        """Write the core/contrib components a manifest distribution ships at ``version``.

        Args:
            components: ``{type, source, name}`` entries, already sorted
            external: Module paths shipped from outside core/contrib (no registry record)
        """
        data = {
            "distribution": distribution,
            "version": str(version),
            "repository": repository,
            "components": components,
            "external": external,
        }
        # distribution_manifest_exists() is the sync completion signal, so the file must appear
        # only once complete; a failed overwrite keeps the previous record.
        content = yaml.dump(data, default_flow_style=False, sort_keys=False, allow_unicode=True)
        atomic_write(
            self.get_version_dir(distribution, version) / self.DISTRIBUTION_MANIFEST_FILE, content.encode("utf-8")
        )

    def load_distribution_manifest(
        self, distribution: ManifestDistributionName, version: Version
    ) -> list[dict[str, str]] | None:
        """Return the ``{type, source, name}`` components, or None if no record exists."""
        path = self.get_version_dir(distribution, version) / self.DISTRIBUTION_MANIFEST_FILE
        if not path.is_file():
            return None
        with open(path, encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}
        return data.get("components") or []

    def save_layer_manifest(
        self,
        version: Version,
        repository: str,
        source_ref: str,
        upstream: dict[str, str],
        components: list[dict[str, str]],
    ) -> None:
        """Write what a Collector Lambda layer ships and the Collector releases it pins.

        Args:
            source_ref: Tag or commit the record was read from
            upstream: Pinned Collector release per repository (``core``, ``contrib``)
            components: ``{type, source, name}`` entries, already sorted
        """
        data = {
            "distribution": LAMBDA_DISTRIBUTION,
            "version": str(version),
            "repository": repository,
            "source_ref": source_ref,
            "upstream": upstream,
            "components": components,
        }
        content = yaml.dump(data, default_flow_style=False, sort_keys=False, allow_unicode=True)
        atomic_write(
            self.get_version_dir(LAMBDA_DISTRIBUTION, version) / self.DISTRIBUTION_MANIFEST_FILE,
            content.encode("utf-8"),
        )

    def load_layer_manifest(self, version: Version) -> dict[str, Any]:
        """Return the full record written by ``save_layer_manifest``."""
        path = self.get_version_dir(LAMBDA_DISTRIBUTION, version) / self.DISTRIBUTION_MANIFEST_FILE
        with open(path, encoding="utf-8") as f:
            return yaml.safe_load(f)

    def readme_index_exists(self, distribution: DistributionName, version: Version) -> bool:
        """Accept only a validated index as the README sync completion signal."""
        path = self.get_version_dir(distribution, version) / self.README_INDEX_FILE
        read_readme_index(path)
        return path.is_file()

    def save_component_readmes(
        self, distribution: DistributionName, version: Version, readmes: Iterable[tuple[str, str]]
    ) -> int:
        """Store all content before publishing the version's completion index."""
        index, written = ReadmeStore(self.inventory_dir / distribution / self.README_DIR).save(readmes)
        write_readme_index(self.get_version_dir(distribution, version) / self.README_INDEX_FILE, index)
        return written

    def load_component_readme_map(self, distribution: DistributionName, version: Version) -> dict[str, str]:
        """Return raw component names mapped to indexed README hashes."""
        index = read_readme_index(self.get_version_dir(distribution, version) / self.README_INDEX_FILE)
        return {name: parse_readme_filename(filename)[1] for name, filename in index.items()}

    def load_component_readme_content(
        self, distribution: DistributionName, component_name: str, markdown_hash: str
    ) -> str | None:
        """Load content from this distribution's shared README store."""
        return ReadmeStore(self.inventory_dir / distribution / self.README_DIR).read(
            f"{sanitize_name(component_name)}-{markdown_hash}.md"
        )

    def prune_orphan_readmes(self, distribution: DistributionName) -> int:
        """Validate all references before deleting blobs in this distribution."""
        referenced = set()
        for version in self.list_versions(distribution):
            referenced.update(
                read_readme_index(self.get_version_dir(distribution, version) / self.README_INDEX_FILE).values()
            )
        return ReadmeStore(self.inventory_dir / distribution / self.README_DIR).prune(referenced)

    def list_versions(self, distribution: DistributionName) -> list[Version]:
        """
        List all available versions for a distribution.

        Args:
            distribution: Distribution name

        Returns:
            List of versions, sorted newest to oldest
        """
        dist_dir = self.inventory_dir / distribution
        if not dist_dir.exists():
            return []

        versions = []
        for item in dist_dir.iterdir():
            if item.is_dir():
                try:
                    version = Version(item.name.lstrip("v"))
                    versions.append(version)
                except ValueError:
                    continue

        return sorted(versions, reverse=True)

    def has_component_inventory(self, distribution: DistributionName, version: Version) -> bool:
        """
        Whether a source scan of this version completed.

        A version directory can hold only a ``manifest.yaml`` (the releases-repo manifest
        for a manifest-only distribution, or a core/contrib manifest written before the
        source scan), which is not a source inventory. Every component type file is written
        by ``save_versioned_inventory``, so all of them must be present.
        """
        version_dir = self.get_version_dir(distribution, version)
        return all((version_dir / f"{component_type}.yaml").is_file() for component_type in COMPONENT_TYPES)

    def list_inventory_versions(self, distribution: DistributionName) -> list[Version]:
        """
        List versions with a completed source scan, excluding manifest-only directories.

        Args:
            distribution: Distribution name

        Returns:
            List of versions, sorted newest to oldest
        """
        return [v for v in self.list_versions(distribution) if self.has_component_inventory(distribution, v)]

    def list_release_versions(self, distribution: DistributionName) -> list[Version]:
        """
        List all release (non-prerelease) versions with a source inventory for a distribution.

        Manifest-only version directories are excluded; see ``has_component_inventory``.

        Args:
            distribution: Distribution name

        Returns:
            List of release versions, sorted newest to oldest
        """
        return [v for v in self.list_inventory_versions(distribution) if not v.prerelease]

    def prune_release_versions_not_in(self, distribution: DistributionName, keep_versions: Iterable[Version]) -> int:
        """
        Delete release version directories not present in ``keep_versions``.

        Orphaned schema files are pruned once after deletion. Manifest-only version
        directories are pruned too, so this covers every distribution.

        Args:
            distribution: Distribution name
            keep_versions: Release versions to keep; every other release version
                is removed

        Returns:
            Number of release version directories removed
        """
        keep = {str(v) for v in keep_versions}
        removed = 0

        for version in self.list_versions(distribution):
            if version.prerelease or str(version) in keep:
                continue
            version_dir = self.get_version_dir(distribution, version)
            if version_dir.exists():
                shutil.rmtree(version_dir)
                removed += 1

        if removed > 0:
            self.prune_orphan_readmes(distribution)
            self.prune_orphan_schemas()

        return removed

    def version_exists(self, distribution: DistributionName, version: Version) -> bool:
        """
        Check if a specific version has a completed source scan for a distribution.

        A directory holding only a manifest does not count; see ``has_component_inventory``.

        Args:
            distribution: Distribution name
            version: Version to check

        Returns:
            True if the version's component inventory exists
        """
        return self.has_component_inventory(distribution, version)

    def delete_version(self, distribution: DistributionName, version: Version) -> bool:
        """
        Delete a specific version directory for a distribution.

        Args:
            distribution: Distribution name
            version: Version to delete

        Returns:
            True if version was deleted, False if it didn't exist
        """
        version_dir = self.get_version_dir(distribution, version)
        if version_dir.exists():
            shutil.rmtree(version_dir)
            self.prune_orphan_readmes(distribution)
            self.prune_orphan_schemas()
            return True
        return False

    def load_deprecations(self) -> dict[str, dict[str, list[dict[str, Any]]]]:
        """
        Load consolidated deprecations index.

        Returns:
            Dictionary with structure: {distribution: {component_type: [deprecated_components]}}
            Returns empty structure if file doesn't exist
        """
        deprecations_file = self.inventory_dir / "deprecations.yaml"

        if not deprecations_file.exists():
            logger.debug("Deprecations file does not exist, returning empty structure")
            return {
                "core": {component_type: [] for component_type in COMPONENT_TYPES},
                "contrib": {component_type: [] for component_type in COMPONENT_TYPES},
            }

        with open(deprecations_file, encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}

        for dist in ["core", "contrib"]:
            if dist not in data:
                data[dist] = {}
            for component_type in COMPONENT_TYPES:
                if component_type not in data[dist]:
                    data[dist][component_type] = []

        return data

    def save_deprecations(self, deprecations: dict[str, dict[str, list[dict[str, Any]]]]) -> None:
        """
        Save consolidated deprecations index.

        Args:
            deprecations: Dictionary with structure: {distribution: {component_type: [deprecated_components]}}
        """
        deprecations_file = self.inventory_dir / "deprecations.yaml"
        self.inventory_dir.mkdir(parents=True, exist_ok=True)

        with open(deprecations_file, "w", encoding="utf-8") as f:
            yaml.dump(deprecations, f, default_flow_style=False, sort_keys=False, allow_unicode=True)

        logger.info(f"Saved deprecations index to {deprecations_file}")

    @staticmethod
    def add_deprecated_components(
        deprecations: dict[str, dict[str, list[dict[str, Any]]]],
        distribution: DistributionName,
        new_deprecated: dict[str, list[dict[str, Any]]],
    ) -> None:
        """
        Add newly deprecated components to the index, avoiding duplicates.

        Args:
            deprecations: Existing deprecations index
            distribution: Distribution name (core or contrib)
            new_deprecated: New deprecated components by type
        """
        for component_type, components in new_deprecated.items():
            existing_names = {comp["name"] for comp in deprecations[distribution][component_type]}

            for component in components:
                if component["name"] not in existing_names:
                    deprecations[distribution][component_type].append(component)
                    logger.info(
                        f"Added deprecated {component_type}: {component['name']} "
                        f"(removed in {component['deprecated_in_version']})"
                    )
                else:
                    logger.debug(f"Skipping duplicate deprecated {component_type}: {component['name']}")
