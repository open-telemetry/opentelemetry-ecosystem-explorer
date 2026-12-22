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
"""Writes collector data to content-addressed file storage."""

import json
import logging
import re
import shutil
from pathlib import Path
from typing import Any

from semantic_version import Version

from explorer_db_builder import orphan_gc
from explorer_db_builder.collector_transformer import COMPONENT_TYPES, make_index_component
from explorer_db_builder.content_hashing import content_hash
from explorer_db_builder.readme_sanitizer import sanitize_readme

logger = logging.getLogger(__name__)


class CollectorDatabaseWriter:
    """Manages writing collector component data to a content-addressed file system database."""

    def __init__(self, database_dir: str = "ecosystem-explorer/public/data/collector") -> None:
        self.database_dir = Path(database_dir)
        self.files_written = 0
        self.total_bytes = 0

    def _sanitize_name(self, name: str) -> str:
        """Sanitizes a name for use as a filename to prevent path traversal."""
        return re.sub(r"[^a-zA-Z0-9._\-]", "_", name)

    def _is_current(self, file_path: Path, content: str) -> bool:
        """Whether the published markdown already matches what we would write.

        markdown_hash tracks the *upstream* README, so it does not move when only
        our sanitizing changes - without this check, already-published files would
        keep their stale text until upstream happened to edit the README.
        """
        try:
            return file_path.read_text(encoding="utf-8") == content
        except OSError as e:
            logger.warning("Could not read existing markdown at %s, rewriting: %s", file_path, e)
            return False

    def write_markdown(self, component_name: str, markdown_hash: str, content: str) -> bool:
        """Write a component README to the database, content-addressed.

        Content is run through :func:`sanitize_readme` first.

        Args:
            component_name: Name of the component
            markdown_hash: Hash of the markdown content
            content: Markdown content string

        Returns:
            True if the markdown is present on disk after this call (either
            just written, or already existed at the content-addressed path).
            False if the write failed, or if sanitizing left nothing worth
            publishing. Failures are logged here rather than raised - README
            publishing must never fail DB generation - so callers must check
            this return value to know whether to stamp markdown_hash, rather
            than assuming success.
        """
        safe_name = self._sanitize_name(component_name)
        content = sanitize_readme(content)

        if not content.strip():
            # Some READMEs (e.g. jaegerencodingextension) are nothing but the status
            # section. Returning False leaves markdown_hash unstamped, so the detail
            # page shows no README tab rather than an empty one.
            logger.info("README for '%s' is empty after sanitizing, not publishing", safe_name)
            return False

        file_path = self._markdown_file(component_name, markdown_hash)
        file_path.parent.mkdir(parents=True, exist_ok=True)

        if file_path.exists() and self._is_current(file_path, content):
            logger.debug("Markdown for '%s' with hash %s already exists, skipping write", safe_name, markdown_hash)
            return True

        try:
            with open(file_path, "w", encoding="utf-8") as f:
                f.write(content)
            self.files_written += 1
            self.total_bytes += len(content.encode("utf-8"))
            logger.debug("Wrote markdown for '%s' with hash %s", safe_name, markdown_hash)
            return True
        except OSError as e:
            logger.error("Failed to write markdown for '%s': %s", safe_name, e)
            # README publishing failures must never fail DB generation, matching
            # the same principle already established for the javaagent writer.
            return False

    def _write_json(self, path: Path, data: Any) -> None:
        content = json.dumps(data, indent=2, sort_keys=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)
        self.files_written += 1
        self.total_bytes += len(content.encode("utf-8"))

    def _component_file(self, component_id: str, component_hash: str) -> Path:
        """Content-addressed path for a component, without creating its directory (unlike _get_component_path).

        Lets callers that only need the path (e.g. orphan GC) avoid materializing empty dirs.
        """
        return self.database_dir / "components" / component_id / f"{component_id}-{component_hash}.json"

    def _markdown_file(self, component_name: str, markdown_hash: str) -> Path:
        """Content-addressed path for a component README (does not create its directory)."""
        safe_name = self._sanitize_name(component_name)
        return self.database_dir / "markdown" / f"{safe_name}-{markdown_hash}.md"

    def _get_component_path(self, component_id: str, component_hash: str) -> Path:
        file_path = self._component_file(component_id, component_hash)
        file_path.parent.mkdir(parents=True, exist_ok=True)
        return file_path

    def write_components(self, components: list[dict[str, Any]]) -> dict[str, str]:
        """Write component data to content-addressed files.

        Args:
            components: List of canonical component dicts, each with an "id" field.

        Returns:
            Dict mapping component id to content hash.

        Raises:
            ValueError: If components list is empty or all items are invalid.
        """
        if not components:
            raise ValueError("Components list cannot be empty")

        component_map: dict[str, str] = {}

        for idx, component in enumerate(components):
            if not isinstance(component, dict):
                logger.warning("Skipping component at index %d: not a dictionary", idx)
                continue

            component_id = component.get("id")
            if not component_id:
                logger.warning("Skipping component at index %d: missing 'id' field", idx)
                continue

            try:
                comp_hash = content_hash(component)
                file_path = self._get_component_path(component_id, comp_hash)

                if file_path.exists():
                    logger.debug("Component '%s' hash %s already exists, skipping", component_id, comp_hash)
                else:
                    self._write_json(file_path, component)
                    logger.debug("Wrote component '%s' hash %s", component_id, comp_hash)

                component_map[component_id] = comp_hash

            except (TypeError, ValueError) as e:
                logger.error("Failed to hash component '%s': %s", component_id, e, exc_info=True)
                continue
            except OSError as e:
                logger.error("Failed to write component '%s': %s", component_id, e, exc_info=True)
                continue

        if not component_map:
            raise ValueError("No valid components were processed")

        return component_map

    def write_version_index(self, version: Version, component_map: dict[str, str]) -> None:
        """Write a version manifest mapping component ids to their content hashes.

        Args:
            version: The semantic version being recorded.
            component_map: Dict of {component_id: hash}.

        Raises:
            ValueError: If component_map is empty.
        """
        if not component_map:
            raise ValueError("Component map cannot be empty")

        versions_dir = self.database_dir / "versions"
        versions_dir.mkdir(parents=True, exist_ok=True)

        version_file = versions_dir / f"{version}-index.json"
        version_data = {"version": str(version), "components": component_map}

        try:
            self._write_json(version_file, version_data)
            logger.info("Wrote collector version index for %s with %d components", version, len(component_map))
        except OSError as e:
            logger.error("Failed to write version index for %s: %s", version, e)
            raise

    def write_version_bundle(self, version: Version, components: list[dict[str, Any]]) -> str:
        """Write a consolidated per-version bundle of slim component entries.

        The frontend's list view loads every component for a version at once.
        Rather than fan out one request per component, it fetches this single
        content-addressed bundle. The per-component files in ``components/``
        remain for detail/deep-link pages.

        Entries are the slim ``make_index_component`` shape (the fields the list
        page reads, with stability pre-derived) — not full detail.

        Args:
            version: The semantic version the bundle is for.
            components: Slim component entries (``make_index_component`` shape).

        Returns:
            The 12-char content hash, for inclusion in versions-index.json.

        Raises:
            ValueError: If components is empty.
            OSError: If file writing fails.
        """
        if not components:
            raise ValueError("Bundle components cannot be empty")

        bundle_hash = content_hash(components)

        bundles_dir = self.database_dir / "bundles"
        bundles_dir.mkdir(parents=True, exist_ok=True)
        bundle_file = bundles_dir / f"{version}-{bundle_hash}.json"

        if bundle_file.exists():
            logger.debug("Collector bundle for %s hash %s already exists, skipping", version, bundle_hash)
            return bundle_hash

        try:
            self._write_json(bundle_file, components)
            logger.info("Wrote collector version bundle for %s with %d components", version, len(components))
        except OSError as e:
            logger.error("Failed to write collector version bundle for %s: %s", version, e)
            raise

        return bundle_hash

    def write_version_list(
        self,
        versions: list[Version],
        bundle_hashes: dict[Version, str] | None = None,
        version_distributions: dict[Version, list[str]] | None = None,
        distribution_latest: dict[str, str] | None = None,
        distribution_releases: dict[Version, dict[str, list[str]]] | None = None,
    ) -> None:
        """Write the top-level versions-index.json listing all available versions.

        Args:
            versions: Sorted list of versions, latest first.
            bundle_hashes: Optional map of version to its consolidated bundle
                hash. When present, each version entry carries a ``bundle_hash``
                the frontend uses to fetch the single per-version bundle. The
                field is omitted for versions without a hash so old clients and
                missing bundles degrade gracefully to the per-component fan-out.
            version_distributions: Optional map of version to the list of distributions
                it contains.
            distribution_latest: Optional map of distribution name to its latest
                release version string.

            distribution_releases: Optional map of version to the releases built from it by
                independently versioned distributions, newest first.

        Raises:
            ValueError: If versions list is empty.
        """
        if not versions:
            raise ValueError("Versions list cannot be empty")

        self.database_dir.mkdir(parents=True, exist_ok=True)

        version_list: list[dict[str, Any]] = []
        for v in versions:
            entry: dict[str, Any] = {"version": str(v), "is_latest": v == versions[0]}
            bundle_hash = (bundle_hashes or {}).get(v)
            if bundle_hash:
                entry["bundle_hash"] = bundle_hash
            if version_distributions and v in version_distributions:
                entry["distributions"] = version_distributions[v]
            if distribution_releases and v in distribution_releases:
                entry["distribution_releases"] = distribution_releases[v]
            version_list.append(entry)

        data: dict[str, Any] = {"versions": version_list}
        if distribution_latest:
            data["distributions"] = {dist: {"latest": ver} for dist, ver in sorted(distribution_latest.items())}

        versions_file = self.database_dir / "versions-index.json"

        try:
            self._write_json(versions_file, data)
            logger.info("Wrote collector versions-index with %d versions (latest: %s)", len(versions), versions[0])
        except OSError as e:
            logger.error("Failed to write versions-index: %s", e)
            raise

    def write_index(self, active_components: list[dict[str, Any]]) -> None:
        """Write the per-ecosystem index.json with taxonomy and lightweight component list.

        Derives the taxonomy (distributions, types) from what is actually present in the data.

        Args:
            active_components: Full canonical component dicts representing the active catalog
                (combining latest components from each distribution).
        """
        self.database_dir.mkdir(parents=True, exist_ok=True)

        distributions_seen: list[str] = []
        types_seen: list[str] = []
        for component in active_components:
            dist = component.get("distribution", "")
            ctype = component.get("type", "")
            if dist and dist not in distributions_seen:
                distributions_seen.append(dist)
            if ctype and ctype not in types_seen:
                types_seen.append(ctype)

        # Preserve a stable order: distributions sorted, types in canonical order
        distributions_sorted = sorted(distributions_seen)
        types_ordered = [t for t in COMPONENT_TYPES if t in types_seen]

        index_data: dict[str, Any] = {
            "ecosystem": "collector",
            "taxonomy": {
                "distributions": distributions_sorted,
                "types": types_ordered,
            },
            "components": [make_index_component(c) for c in active_components],
        }

        index_file = self.database_dir / "index.json"
        try:
            self._write_json(index_file, index_data)
            logger.info(
                "Wrote collector index with %d components (distributions: %s, types: %s)",
                len(active_components),
                distributions_sorted,
                types_ordered,
            )
        except OSError as e:
            logger.error("Failed to write index.json: %s", e)
            raise

    def write_deprecations_index(self, components: list[dict[str, Any]]) -> None:
        """Write deprecated component metadata with pointers to existing records.

        The full component data remains content-addressed under ``components/``.
        Each slim entry includes the existing component hash and its last/removal
        versions, so consumers can resolve details without duplicating metadata.
        """
        self.database_dir.mkdir(parents=True, exist_ok=True)
        output_file = self.database_dir / "deprecations-index.json"
        data = {"ecosystem": "collector", "components": components}

        try:
            self._write_json(output_file, data)
            logger.info("Wrote collector deprecations index with %d components", len(components))
        except OSError as e:
            logger.error("Failed to write deprecations-index.json: %s", e)
            raise

    def write_ecosystem_stats(self, stats: dict[str, Any]) -> None:
        """Write the collector ecosystem-stats.json summary file.

        Args:
            stats: Dict with "version_count" and "component_count".

        Raises:
            OSError: If file writing fails.
        """
        self.database_dir.mkdir(parents=True, exist_ok=True)

        output_file = self.database_dir / "ecosystem-stats.json"
        try:
            self._write_json(output_file, stats)
            logger.info("Wrote collector ecosystem stats: %s", stats)
        except OSError as e:
            logger.error("Failed to write ecosystem stats: %s", e)
            raise

    def get_stats(self) -> dict[str, Any]:
        return {"files_written": self.files_written, "total_bytes": self.total_bytes}

    def remove_orphans(self) -> int:
        """Delete content-addressed files no longer referenced by any version index.

        See :func:`explorer_db_builder.orphan_gc.remove_orphans`. Markdown is keyed
        by the component's ``name``, not its ``id``.
        """
        return orphan_gc.remove_orphans(
            self.database_dir,
            content_dir="components",
            index_sections=("components",),
            content_file=self._component_file,
            markdown_file=self._markdown_file,
        )

    def clean(self) -> None:
        """Remove the collector database directory and recreate it empty.

        The directory is builder-owned: everything under it goes, including files this
        tool did not write. Curated content the frontend fetches must live outside it
        (see the "Methodology" section of the explorer-db-builder README).
        """
        if self.database_dir.exists():
            logger.info("Cleaning collector database directory: %s", self.database_dir)
            shutil.rmtree(self.database_dir)
            logger.info("Collector database directory cleaned")
        self.database_dir.mkdir(parents=True, exist_ok=True)
