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
"""Enriches instrumentation metadata with Semantic Convention compliance information."""

import json
import logging
import re
import subprocess
from dataclasses import dataclass
from typing import Any, Optional

logger = logging.getLogger(__name__)

RESOLVE_TIMEOUT_SECONDS = 120


class SemconvRegistryError(RuntimeError):
    """Raised when Weaver cannot provide a usable semantic conventions registry."""

    def __init__(self, version: str, reason: str):
        super().__init__(
            f"Could not resolve semantic conventions {version} with Weaver: {reason}\n"
            "Weaver must be on PATH to build the Java agent database. "
            "Pass --skip-semconv to build without semantic convention compliance data."
        )


@dataclass(frozen=True)
class SemconvRegistry:
    """The non-deprecated names defined by one semantic conventions version."""

    attributes: frozenset[str]
    metrics: dict[str, tuple[str, str]]
    """Metric name to (lowercase instrument, unit)."""
    events: frozenset[str]

    @classmethod
    def from_groups(cls, groups: list[dict[str, Any]]) -> "SemconvRegistry":
        attributes: set[str] = set()
        deprecated_attributes: set[str] = set()
        metrics: dict[str, tuple[str, str]] = {}
        events: set[str] = set()

        for group in groups:
            # Attributes carry their own deprecation, independent of the group that lists them.
            for attribute in group.get("attributes") or []:
                target = deprecated_attributes if attribute.get("deprecated") else attributes
                target.add(attribute["name"])

            if group.get("deprecated"):
                continue
            if group.get("type") == "metric":
                metrics[group["metric_name"]] = (group["instrument"].lower(), group["unit"])
            elif group.get("type") == "event":
                events.add(group["name"])

        return cls(frozenset(attributes - deprecated_attributes), metrics, frozenset(events))


class SemconvEnricher:
    """Marks telemetry that complies with the semantic conventions, as resolved by Weaver.

    Share one instance across a build: resolved registries are cached per semconv version.
    """

    DEFAULT_SEMCONV_VERSION = "1.44.0"

    def __init__(self, weaver_path: str = "weaver"):
        """Args:
        weaver_path: Path to the weaver executable.
        """
        self.weaver_path = weaver_path
        self._registries: dict[str, SemconvRegistry] = {}

    def enrich_inventory(self, inventory_data: dict[str, Any]) -> None:
        """Adds `semconv_compliance` to the compliant telemetry of an inventory, in place.

        Args:
            inventory_data: Transformed inventory data.

        Raises:
            SemconvRegistryError: If a registry cannot be resolved. The inventory is left untouched.
        """
        by_version: dict[str, list[dict[str, Any]]] = {}
        for key in ("libraries", "custom"):
            for inst in inventory_data.get(key) or []:
                if not inst.get("telemetry"):
                    continue
                schema_url = (inst.get("scope") or {}).get("schema_url")
                version = self._extract_version(schema_url) or self.DEFAULT_SEMCONV_VERSION
                by_version.setdefault(version, []).append(inst)

        # Resolve every version before annotating, so a failure never leaves partial annotations.
        registries = {version: self._get_registry(version) for version in by_version}

        for version, instrumentations in by_version.items():
            for inst in instrumentations:
                self._annotate_instrumentation(inst, registries[version], version)

    def _extract_version(self, schema_url: Optional[str]) -> Optional[str]:
        """Extracts the version from an OpenTelemetry schema URL."""
        if not schema_url:
            return None
        match = re.search(r"/schemas/(\d+\.\d+\.\d+)", schema_url)
        return match.group(1) if match else None

    def _get_registry(self, version: str) -> SemconvRegistry:
        if version not in self._registries:
            self._registries[version] = self._resolve_registry(version)
        return self._registries[version]

    def _resolve_registry(self, version: str) -> SemconvRegistry:
        logger.info(f"Resolving semantic conventions {version} with Weaver")
        cmd = [
            self.weaver_path,
            "registry",
            "resolve",
            "-r",
            f"https://github.com/open-telemetry/semantic-conventions@v{version}[model]",
            "-f",
            "json",
            "--skip-policies",
        ]
        try:
            result = subprocess.run(  # noqa: S603
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=RESOLVE_TIMEOUT_SECONDS,
            )
        except subprocess.TimeoutExpired as e:
            raise SemconvRegistryError(version, f"timed out after {RESOLVE_TIMEOUT_SECONDS} seconds") from e
        except OSError as e:
            raise SemconvRegistryError(version, f"could not run '{self.weaver_path}': {e}") from e

        if result.returncode != 0:
            raise SemconvRegistryError(version, f"exit code {result.returncode}: {result.stderr.strip()}")

        try:
            data = json.loads(result.stdout)
        except json.JSONDecodeError as e:
            raise SemconvRegistryError(version, f"output is not valid JSON: {e}") from e

        groups = data.get("groups") if isinstance(data, dict) else None
        if not groups:
            raise SemconvRegistryError(version, "output contains no groups")

        try:
            return SemconvRegistry.from_groups(groups)
        except (KeyError, TypeError, AttributeError) as e:
            raise SemconvRegistryError(version, f"output has an unexpected shape: {e!r}") from e

    def _annotate_instrumentation(self, inst: dict[str, Any], registry: SemconvRegistry, version: str) -> None:
        for entry in inst["telemetry"]:
            for metric in entry.get("metrics") or []:
                attributes_ok = self._annotate_attributes(metric, registry, version)
                signature = ((metric.get("instrument") or "").lower(), metric.get("unit"))
                if attributes_ok and registry.metrics.get(metric.get("name")) == signature:
                    self._mark_compliant(metric, version)

            for span in entry.get("spans") or []:
                # Spans have no name to look up, so one without attributes gives nothing to judge.
                if self._annotate_attributes(span, registry, version) and span.get("attributes"):
                    self._mark_compliant(span, version)

            for event in entry.get("events") or []:
                if self._annotate_attributes(event, registry, version) and event.get("name") in registry.events:
                    self._mark_compliant(event, version)

    def _annotate_attributes(self, item: dict[str, Any], registry: SemconvRegistry, version: str) -> bool:
        """Marks the compliant attributes of an item and returns whether all of them are."""
        all_compliant = True
        for attribute in item.get("attributes") or []:
            if attribute.get("name") in registry.attributes:
                self._mark_compliant(attribute, version)
            else:
                all_compliant = False
        return all_compliant

    @staticmethod
    def _mark_compliant(item: dict[str, Any], version: str) -> None:
        versions = item.setdefault("semconv_compliance", [])
        if version not in versions:
            versions.append(version)
