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
"""Synchronization of Ruby gem metadata into the registry."""

import logging

from .gemspec_parser import parse_gemspec
from .inventory_manager import InventoryManager
from .repository_manager import GemRepository

logger = logging.getLogger(__name__)


class RubySync:
    """Records the latest release of every gem in the OpenTelemetry Ruby repositories."""

    def __init__(self, repositories: dict[str, GemRepository], inventory_manager: InventoryManager):
        """
        Args:
            repositories: Clones keyed by "owner/name"
            inventory_manager: Registry to write to
        """
        self.repositories = repositories
        self.inventory_manager = inventory_manager

    def sync(self) -> dict[str, list[str]]:
        """
        Record each gem's latest release unless it is already in the registry.

        One gem failing doesn't stop the others.

        Returns:
            Gems by outcome: new, skipped (already recorded), unreleased (no release tag), failed
        """
        summary: dict[str, list[str]] = {"new": [], "skipped": [], "unreleased": [], "failed": []}

        for slug, repository in self.repositories.items():
            gems = repository.list_gems()
            if not gems:
                raise RuntimeError(f"No gemspecs found in {slug}")
            for name in gems:
                try:
                    outcome, label = self._sync_gem(slug, repository, name)
                except Exception:
                    logger.exception("Failed to process %s", name)
                    outcome, label = "failed", name
                summary[outcome].append(label)

        logger.info("Sync complete: %s", ", ".join(f"{len(gems)} {outcome}" for outcome, gems in summary.items()))
        return summary

    def _sync_gem(self, slug: str, repository: GemRepository, name: str) -> tuple[str, str]:
        version = repository.latest_version(name)
        if version is None:
            logger.info("No release yet, not tracking: %s", name)
            return "unreleased", name

        label = f"{name}@{version}"
        if self.inventory_manager.version_exists(name, version):
            return "skipped", label

        source_path, gemspec = repository.read_gemspec(name, version)
        data = {
            **parse_gemspec(gemspec, name),
            "version": version,
            "repository": slug,
            "source_path": source_path,
        }
        self.inventory_manager.save(name, version, data)
        logger.info("Saved: %s", label)
        return "new", label
