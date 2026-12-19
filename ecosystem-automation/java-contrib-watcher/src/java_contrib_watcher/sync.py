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
"""Synchronize the latest Java Contrib release into the ecosystem registry."""

import logging
from typing import Any

from semantic_version import Version

from .inventory_manager import InventoryManager
from .java_contrib_client import JavaContribClient

logger = logging.getLogger(__name__)


class ComponentSync:
    """Fetch, sort, and store component metadata for new releases."""

    def __init__(self, client: JavaContribClient, inventory_manager: InventoryManager):
        self.client = client
        self.inventory_manager = inventory_manager

    def sync(self) -> dict[str, Any]:
        """Process the latest release once, leaving releases without metadata untracked."""
        summary: dict[str, Any] = {"new_release": None, "skipped_no_metadata": None}
        tag = self.client.get_latest_release_tag()
        if tag is None:
            logger.info("No Java Contrib release found")
            return summary

        version = self._parse_version(tag)
        logger.info("Latest Java Contrib release: %s", tag)
        if self.inventory_manager.version_exists(version):
            logger.info("Release v%s is already tracked", version)
            return summary

        components = self.client.fetch_components(tag)
        if not components:
            logger.info("No component metadata found at %s; leaving the registry unchanged", tag)
            summary["skipped_no_metadata"] = str(version)
            return summary

        self.inventory_manager.save_components(version, components)
        summary["new_release"] = str(version)
        logger.info("Stored %d component(s) for v%s", len(components), version)
        return summary

    @staticmethod
    def _parse_version(tag: str) -> Version:
        """Parse a Java Contrib release tag into a semantic version."""
        version_text = tag.removeprefix("v")
        try:
            version = Version(version_text)
        except ValueError as e:
            raise ValueError(f"Latest Java Contrib release tag is not semantic versioning: {tag}") from e
        if version.prerelease:
            raise ValueError(f"Latest Java Contrib release tag must be stable: {tag}")
        return version
