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
"""Content-addressed database writer for the JavaScript instrumentation ecosystem."""

import logging
from pathlib import Path
from typing import Any

from explorer_db_builder.content_hashing import content_hash
from explorer_db_builder.orphan_gc import read_json
from explorer_db_builder.package_index_database_writer import PackageIndexDatabaseWriter

logger = logging.getLogger(__name__)


class JavascriptDatabaseWriter(PackageIndexDatabaseWriter):
    """Writes JavaScript packages to ``ecosystem-explorer/public/data/javascript``.

    The default directory is declared here, not derived from the ecosystem name, so that
    tests/test_ecosystems.py can check ecosystems.py against what each writer really writes.
    """

    def __init__(self, database_dir: str = "ecosystem-explorer/public/data/javascript") -> None:
        super().__init__("javascript", database_dir)

    def _conformance_file(self, package_name: str, conformance_hash: str) -> Path:
        """Content-addressed path for package-level unversioned conformance metadata."""
        safe_name = self._sanitize_name(package_name)
        return self.database_dir / "conformance" / safe_name / f"{safe_name}-{conformance_hash}.json"

    def write_conformance(self, package_name: str, conformance: dict[str, Any]) -> str:
        """Write package-level conformance data to a content-addressed file.

        Stored under ``conformance/{package}/`` rather than ``packages/{package}/`` so
        content-addressed historical release files stay untouched.

        Returns:
            The 12-char content hash.
        """
        if not package_name:
            raise ValueError("Conformance record is missing a package name")

        conformance_hash = content_hash(conformance)
        file_path = self._conformance_file(package_name, conformance_hash)

        if file_path.exists():
            logger.debug("Conformance for '%s' hash %s already exists, skipping", package_name, conformance_hash)
            return conformance_hash

        file_path.parent.mkdir(parents=True, exist_ok=True)
        self._write_json(file_path, conformance)
        logger.debug("Wrote conformance for '%s' hash %s", package_name, conformance_hash)
        return conformance_hash

    def remove_orphans(self) -> int:
        """Delete unreferenced package and conformance files."""
        removed = super().remove_orphans()

        index = read_json(self.database_dir / "index.json")
        if index is None:
            return removed

        conformance_dir = self.database_dir / "conformance"
        if not conformance_dir.is_dir():
            return removed

        live: set[Path] = set()
        for package in index.get("packages") or []:
            conformance = package.get("conformance")
            if isinstance(conformance, dict) and conformance.get("hash"):
                live.add(self._conformance_file(package["name"], conformance["hash"]))

        conformance_removed = 0
        for path in conformance_dir.glob("*/*.json"):
            if path in live:
                continue
            try:
                path.unlink()
                conformance_removed += 1
            except OSError as e:
                logger.warning("Failed to remove orphaned conformance file %s: %s", path, e)

        for child in conformance_dir.iterdir():
            if child.is_dir() and not any(child.iterdir()):
                child.rmdir()

        if not any(conformance_dir.iterdir()):
            conformance_dir.rmdir()

        if conformance_removed:
            logger.info("Removed %d orphaned conformance file(s) from %s", conformance_removed, self.database_dir)

        return removed + conformance_removed
